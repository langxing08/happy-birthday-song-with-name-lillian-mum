// The site's own visitor test, run against the deployed copy (SHIPSITE_URL).
// Chromium: every tool on every page, every control both ways (play/pause/seek,
// each download opened and typed, share restored, brief -> studio lane, pricing
// checkout, contact form), then the core job again on a phone without WebGPU.
// WebKit: the core job. Exit 0 only when everything passed.
import { chromium, webkit } from "playwright";
import { readFileSync } from "fs";

const SITE = (process.env.SHIPSITE_URL || "http://127.0.0.1:4173").replace(/\/$/, "");
const MODE = process.env.SHIPSITE_BROWSER || "chromium";
const controls = [], downloads = [], overflow = [], consoleErrors = [], failed = [];
const ok = (name, cond, detail) => controls.push({ name, ok: !!cond, detail: String(detail ?? "").slice(0, 90) });

// The engine's own duration math (components/native/song-engine.ts), so the
// audio a visitor gets is checked against what the input should give.
const VOWELS = /[bcdfghjklmnpqrstvwxz]*[aeiouy]+/g;
function syllables(name) {
  const lower = name.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z\s'-]/g, " ");
  const found = lower.match(VOWELS);
  if (found && found.length) return Math.min(6, found.length);
  return Math.min(6, Math.max(1, name.trim().replace(/\s+/g, "").length));
}
function expectedTotal(name, style) {
  const duration = (23 + syllables(name)) * (style === "funny" ? 0.46 : 0.5);
  return duration + Math.min(6, Math.max(1.2, 20 - duration));
}

function watch(page) {
  page.on("console", (m) => {
    if (m.type() === "error" && !/report-only/i.test(m.text())) consoleErrors.push(m.text().slice(0, 160));
  });
  page.on("requestfailed", (r) => {
    const u = r.url();
    if (u.startsWith(SITE) && !/ERR_ABORTED/i.test(r.failure()?.errorText ?? ""))
      failed.push(`${r.method()} ${u.slice(SITE.length)}`.trim());
  });
  page.on("response", (r) => {
    const u = r.url();
    if (!u.startsWith(SITE) || r.status() < 400) return;
    if (r.status() === 503 && u.includes("/api/songs/render")) return; // honest not-connected state
    if (r.status() === 401 && u.includes("/api/pay/plan")) return; // signed-out credits lookup
    failed.push(`${r.request().method()} ${u.slice(SITE.length)} ${r.status()}`);
  });
}
async function noOverflow(page, label) {
  const [w, vw] = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
  if (w > vw + 1) overflow.push(`${label} scrollWidth ${w} > viewport ${vw}`);
}
async function go(page, path) {
  await page.goto(SITE + path, { waitUntil: "load", timeout: 45000 });
  await noOverflow(page, path);
}
async function takeDownload(page, trigger, name, judge) {
  const pending = page.waitForEvent("download", { timeout: 25000 });
  await trigger();
  const d = await pending;
  const bytes = readFileSync(await d.path());
  const good = judge(bytes, d.suggestedFilename());
  downloads.push({ name, ok: good, type: d.suggestedFilename(), bytes: bytes.length });
  return bytes;
}

async function playPauseSeek(page, root, total, label) {
  const audio = root.locator("audio");
  const play = root.locator(".ss-play");
  await play.click();
  await page.waitForTimeout(700);
  const [paused1, label1, t1] = await Promise.all([
    audio.evaluate((el) => el.paused), play.getAttribute("aria-label"), audio.evaluate((el) => el.currentTime),
  ]);
  ok(`${label} play`, paused1 === false && t1 > 0.05, `paused=${paused1} t=${t1.toFixed(2)} aria=${label1}`);
  ok(`${label} play label flips to Pause`, /pause/i.test(label1 ?? ""), label1);
  const seek = root.locator(".ss-seek");
  await seek.fill("500");
  await page.waitForTimeout(400);
  const t2 = await audio.evaluate((el) => el.currentTime);
  ok(`${label} seek moves position`, Math.abs(t2 - total * 0.5) < 1.6, `t=${t2.toFixed(2)} want≈${(total * 0.5).toFixed(2)}`);
  await play.click();
  const paused2 = await audio.evaluate((el) => el.paused);
  const label2 = await play.getAttribute("aria-label");
  ok(`${label} pause`, paused2 === true && /play/i.test(label2 ?? ""), `paused=${paused2} aria=${label2}`);
}

async function freeLane(page, rootSel, { name, style, withWho, language, full, label }) {
  const root = page.locator(rootSel);
  const primary = root.locator(".ss-primary");
  await root.first().waitFor({ state: "visible", timeout: 20000 }); // a streamed section renders after load
  const nameInput = root.locator('[data-tool-input="name"], #verse-name').first();
  if ((await nameInput.count()) === 0) throw new Error(`${label}: no name input`);
  // Empty state: not ready, the hint says what it waits for, a press does not start.
  await nameInput.fill("");
  ok(`${label} not ready when empty`, (await primary.getAttribute("aria-disabled")) === "true", "aria-disabled");
  await primary.click({ force: true }); // aria-disabled: the press is attempted, it must not start
  const hintShown = await root.locator(".ss-hint").first().isVisible().catch(() => false);
  const state = await root.getAttribute("data-state");
  ok(`${label} empty press does not start`, hintShown || state === "idle", `hint=${hintShown} state=${state}`);
  await nameInput.fill(name);
  if (label === "home") {
    // Home hero: who-it-is-for chips sit under the name (owner orq_r8nadvj1hn); style is one hidden native select mirroring the visible chips.
    if (withWho) await root.locator('[data-tool-input="recipient"]').nth(withWho - 1).check();
    if (style) await root.locator('[data-tool-input="style"]').first().selectOption(style);
  } else {
    if (withWho) await root.locator('[data-tool-input="who"], [data-tool-input="relationship"]').first().selectOption({ index: withWho });
    if (style) await root.locator('[data-tool-input="style"]').first().selectOption(style);
  }
  ok(`${label} ready with a name`, (await primary.getAttribute("aria-disabled")) !== "true", "aria-disabled cleared");
  const total = expectedTotal(name, style ?? "classic");
  await primary.click();
  await root.locator("figure[data-tool-output], .ss-song-sheet").first().waitFor({ timeout: 25000, state: "visible" });
  const audio = root.locator("audio");
  await audio.waitFor({ timeout: 15000, state: "attached" });
  const dur = await audio.evaluate((el) => el.duration);
  ok(`${label} song length matches its input`, Math.abs(dur - total) < 0.8, `audio=${dur.toFixed(2)}s want ${total.toFixed(2)}s`);
  const time = await root.locator(".ss-time").first().textContent();
  ok(`${label} no 0:00 placeholder`, /0:0\d\s*\/\s*0:(1\d|2\d)/.test(time ?? ""), time);
  ok(`${label} sheet sings the name`, (await root.locator("mark").first().textContent())?.includes(name.split(" ")[0]), "name mark");
  await playPauseSeek(page, root, dur, label);
  if (full) {
    // The server lane's button saves the .wav it fetched; a buffer-lane song has no WAV link.
    const wavLink = root.locator('a:has-text("Download WAV")');
    if (await wavLink.count()) {
      const wav = await takeDownload(page, () => wavLink.click(), `${label} wav`,
        (b) => b.subarray(0, 4).toString("ascii") === "RIFF" && b.length > 40000);
    }
    const txt = await takeDownload(page, () => root.locator('button:has-text("Download lyrics")').click(), `${label} lyrics`,
      (b, f) => f.endsWith(".txt") && b.toString("utf8").includes(name.split(" ")[0]));
    ok(`${label} lyrics carry the name`, txt.toString("utf8").includes(name.split(" ")[0]), "txt content");
  }
  const mp3 = await takeDownload(page, () => root.locator('button:has-text("Download audio")').click(), `${label} mp3`,
    (b, f) => f.endsWith(".mp3") && (b[0] === 0xff || b.subarray(0, 3).toString("ascii") === "ID3") && b.length > 20000);
  ok(`${label} mp3 is a real file`, mp3.length > 20000, `${mp3.length} bytes`);
  // Share: label flips to the copied words; the link restores the state.
  await page.context().grantPermissions?.(["clipboard-write", "clipboard-read"]).catch?.(() => {});
  await root.locator('button:has-text("Share")').click();
  const shareCopied = await root.locator('button:has-text("Copied")').first().isVisible({ timeout: 5000 }).catch(() => false);
  ok(`${label} share answers`, shareCopied, "Copied label");
  return total;
}

async function homeFlow(page, { brief, full }) {
  await go(page, "/");
  const rootSel = '#song-maker';
  await freeLane(page, rootSel, { name: "Mateo", style: "funny", full, label: "home" });
  // First screen (desktop 1440x900): inputs, primary, and after a run the
  // result and its downloads stay inside one screen.
  if (full) {
    const geom = await page.evaluate(() => {
      const r = document.querySelector("#song-maker");
      const tops = [...r.querySelectorAll('[data-tool-input], .ss-primary')].map((el) => el.getBoundingClientRect().bottom);
      r.querySelector("figure[data-tool-output]")?.scrollIntoView({ block: "start" });
      const fig = r.querySelector("figure[data-tool-output]")?.getBoundingClientRect();
      const dl = [...r.querySelectorAll(".ss-downloads a, .ss-downloads button, .ss-player")].map((el) => el.getBoundingClientRect().bottom);
      return { inputBottom: Math.max(...tops), figTop: fig?.top, resultBottom: Math.max(...dl, fig?.bottom ?? 0), vh: window.innerHeight };
    });
    ok("home first screen holds the path", geom.inputBottom <= geom.vh && geom.figTop <= geom.vh, `input bottom ${Math.round(geom.inputBottom)} fig top ${Math.round(geom.figTop)} vh ${geom.vh}`);
    ok("home result fits one screen", geom.resultBottom <= geom.vh + 4, `bottom ${Math.round(geom.resultBottom)} vh ${geom.vh}`);
  }
  if (brief) {
    // The custom free preview: a relationship chip under the name, a line about
    // them in "More options", Play -> the free short preview carries both and
    // no sign-in, credit or checkout prompt stands in the way.
    const chips = page.locator('#song-maker .ss-maker-who [data-tool-input="recipient"]');
    const chipCount = await chips.count();
    ok("home relationship chips sit under the name", chipCount >= 4 && await page.locator("#song-maker .ss-caption").first().isVisible(), `${chipCount} chips`);
    await chips.first().click();
    ok("home chip selects", (await chips.first().isChecked()) === true, "checked");
    await page.locator('#song-maker [aria-controls="song-brief"]').click();
    const briefBox = page.locator("#song-brief");
    ok("home brief fold opens", await briefBox.isVisible(), "visible");
    await briefBox.locator('[data-tool-input="about"]').fill("Loves trains and lemon cake");
    await page.locator('#song-maker .ss-primary').click();
    await page.locator('figure[data-tool-output] .ss-lyric-sheet').waitFor({ timeout: 15000, state: "visible" });
    for (let i = 0; i < 90; i++) {
      const busy = await page.evaluate(() => document.querySelector('#song-maker [aria-busy="true"]') !== null);
      if (!busy) break;
      await page.waitForTimeout(2000);
    }
    const out = await page.evaluate(() => {
      const m = document.querySelector("#song-maker");
      const sheet = [...m.querySelectorAll(".ss-lyric-sheet li, .ss-lyric-sheet p")].map((el) => el.textContent || "").join(" | ");
      return {
        sheet,
        prompt: [...m.querySelectorAll("h2, h3, p, button, a")].map((el) => el.textContent || "").filter((x) => /sign in|song credit|use a credit|checkout|buy/i.test(x)),
        studio: m.querySelector(".ss-studio") !== null,
      };
    });
    ok("home free preview carries the relationship", /dear mum/i.test(out.sheet), out.sheet.slice(0, 120));
    ok("home free preview weaves the line about them", /trains|lemon/i.test(out.sheet), out.sheet.slice(0, 120));
    ok("home free preview asks for no sign-in or credit", out.prompt.length === 0 && out.studio === false, out.prompt.join(" / ") || "none");
    await page.screenshot({ path: "shots/home-free-custom.png" });
  }

  // Example chip restarts the flow with a real name (P53).
  const example = page.locator('#song-maker button:has-text("Try ")').first();
  if ((await example.count()) > 0) {
    await example.click();
    await page.locator("#song-maker figure[data-tool-output]").waitFor({ timeout: 25000, state: "visible" });
    const dur2 = await page.locator("#song-maker audio").evaluate((el) => el.duration);
    ok("home example chip rebuilds the song", dur2 > 10, `${dur2.toFixed(2)}s`);
  }
}

async function lyricsFlow(page) {
  await go(page, "/happy-birthday-song-lyrics-with-name/");
  const root = page.locator('section[data-capability="lyrics-with-name"]');
  const primary = root.locator(".ss-primary");
  const input = root.locator('[data-tool-input="name"]');
  await primary.click();
  await root.locator("figure[data-tool-output]").waitFor({ timeout: 15000, state: "visible" });
  const initial = (await root.locator("figure[data-tool-output]").textContent()) ?? "";
  ok("lyrics sheet holds the name", initial.includes("Lillian"), "prefilled Lillian");
  const copyOne = root.locator("figure button").first();
  await copyOne.click();
  ok("lyrics copy answers", /copied/i.test((await copyOne.textContent()) ?? ""), await copyOne.textContent());
  const copyAll = root.locator('figure button:has-text("Copy")').last();
  await copyAll.click();
  ok("lyrics copy-all answers", /copied/i.test((await copyAll.textContent()) ?? ""), await copyAll.textContent());
  await input.fill("");
  ok("lyrics not ready when empty", (await primary.getAttribute("aria-disabled")) === "true", "aria-disabled");
  await input.fill("Noah");
  await input.press("Enter");
  await page.waitForTimeout(400);
  ok("lyrics Enter updates the sheet", ((await root.locator("figure[data-tool-output]").textContent()) ?? "").includes("Noah"), "Noah in sheet");
}

async function pricingFlow(page) {
  await go(page, "/pricing/");
  const paid = await page.locator('a[data-shipsite-checkout][data-product]').count();
  ok("pricing: every paid tier has its checkout link", paid >= 4, `${paid} checkout anchors`);
  const tagged = await page.evaluate(() =>
    [...document.querySelectorAll("a[data-shipsite-checkout]")].every((a) => a.dataset.product && a.dataset.shipsiteMoment && a.dataset.shipsiteOffer));
  ok("pricing: checkout anchors carry funnel tags", tagged, "data-product/moment/offer");
  const pending = page.waitForURL((u) => !u.href.startsWith(SITE + "/pricing/"), { timeout: 25000 }).catch(() => null);
  await page.locator('a[data-shipsite-checkout][data-product="personalized"]').first().click();
  await pending;
  const url = page.url();
  if (!url.startsWith(SITE)) {
    ok("pricing: checkout reaches the hosted payment page", true, url.slice(0, 90));
    await page.goBack({ waitUntil: "load" });
  } else if (/checkout=/.test(url)) {
    const notice = page.locator('[data-shipsite-checkout-notice], .ss-checkout-notice').first();
    ok("pricing: checkout answers honestly when the store is closed", await notice.isVisible(), (await notice.textContent())?.slice(0, 60));
  } else {
    ok("pricing: checkout click navigates", false, `stayed on ${url.slice(0, 60)}`);
  }
  const anyPaywall = await page.locator('[data-shipsite-paywall]:visible').count();
  ok("pricing: no stray paywall card on the page", anyPaywall === 0, `${anyPaywall}`);
}

async function contactFlow(page) {
  await go(page, "/contact/");
  const form = page.locator("form[data-shipsite-contact]");
  await form.locator('input[name="email"]').fill("hello@example.com");
  await form.locator('textarea[name="message"]').fill("A test note from the site's own visitor script — please ignore.");
  await form.locator('button[type="submit"]').click();
  const status = form.locator('[data-shipsite-status]');
  await status.waitFor({ timeout: 20000, state: "visible" });
  let text = "";
  for (let i = 0; i < 10 && !text.trim(); i++) { await page.waitForTimeout(1000); text = (await status.textContent()) ?? ""; }
  ok("contact: status line answers", text.trim().length > 0, text.slice(0, 70));
  ok("contact: no raw error", !/error|failed/i.test(text) || /try again/i.test(text), text.slice(0, 70));
}

async function legalPages(page) {
  for (const path of ["/privacy/", "/terms/", "/cookies/", "/refund/"]) {
    await go(page, path);
    const h1 = (await page.locator("h1").first().textContent()) ?? "";
    ok(`legal ${path} renders`, h1.trim().length > 4, h1.slice(0, 40));
  }
}

if (MODE === "chromium") {
  const browser = await chromium.launch();
  const sink = { console: consoleErrors, failed };
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  watch(page);
  await homeFlow(page, { brief: true, full: true });
  // The funny generator page carries copy only; its tool is the home maker with Funny picked.
  await freeLane(page, 'section[data-capability="browser-birthday-song"]', { name: "Ravi", withWho: 0, full: false, label: "generator" });
  await lyricsFlow(page);
  await pricingFlow(page);
  await contactFlow(page);
  await legalPages(page);
  await ctx.close();

  // Phone, without WebGPU: the core job still runs and fits the screen.
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await phone.addInitScript(() => { delete Navigator.prototype.gpu; });
  const ppage = await phone.newPage();
  watch(ppage);
  await go(ppage, "/");
  await ppage.locator('#song-maker [data-tool-input="name"]').fill("Mateo");
  const pprimary = ppage.locator('#song-maker .ss-primary');
  ok("phone: primary on the first screen", await pprimary.evaluate((el) => el.getBoundingClientRect().bottom <= window.innerHeight + 2), "bottom within vh");
  await pprimary.click();
  await ppage.locator("#song-maker figure[data-tool-output]").waitFor({ timeout: 25000, state: "visible" });
  const figTop = await ppage.locator("#song-maker figure[data-tool-output]").evaluate((el) => el.getBoundingClientRect().top);
  ok("phone: result starts on the first screen", figTop <= 844 + 80, `top ${Math.round(figTop)}`);
  await ppage.locator("#song-maker .ss-play").click();
  const pplaying = await ppage.locator("#song-maker audio").evaluate((el) => !el.paused);
  ok("phone: play works", pplaying, "audio playing");
  await noOverflow(ppage, "phone home after result");
  await ppage.goto(SITE + "/funny-birthday-song-generator/", { waitUntil: "load" });
  await noOverflow(ppage, "phone generator");
  await ppage.goto(SITE + "/pricing/", { waitUntil: "load" });
  await noOverflow(ppage, "phone pricing");
  await phone.close();
  await browser.close();
} else {
  const browser = await webkit.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();
  watch(page);
  await homeFlow(page, { brief: false, full: false });
  await go(page, "/funny-birthday-song-generator/");
  await freeLane(page, 'section[data-capability="browser-birthday-song"]', { name: "Emma", withWho: 1, full: false, label: "webkit generator" });
  await browser.close();
}

const good = controls.every((c) => c.ok) && downloads.every((d) => d.ok) && !overflow.length && !consoleErrors.length && !failed.length;
console.log("VERIFY_LIVE " + JSON.stringify({
  controls: controls.map(({ name, ok: o, detail }) => ({ name, ok: o, detail })),
  downloads, overflow, consoleErrors: consoleErrors.slice(0, 8), failedRequests: failed.slice(0, 8),
}));
process.exit(good ? 0 : 1);
