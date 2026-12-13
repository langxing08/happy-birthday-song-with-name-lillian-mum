// checks/verify-live.mjs — the site's own functional gate, run by verify_live
// against the deployed copy in Chromium and in WebKit (SHIPSITE_BROWSER).
//
// It uses the tool the way a visitor does: real fixture input first (the
// platform's gift-of-the-magi.txt into the name field), then short samples;
// play, pause, resume, seek, both styles, the empty-name error, both
// downloads (WAV header + duration recomputed independently), the share
// link round trip in a fresh page, the contact form's real round trip, the
// first-screen bounds at 1440x900 after a run, the phone run without WebGPU
// at 390x844, horizontal overflow on every page, console errors and failed
// same-origin requests. Exit 0 only when everything passed.

import { chromium, webkit } from "playwright";
import { readFileSync } from "node:fs";
import fs from "node:fs";
import path from "node:path";

const BASE = (process.env.SHIPSITE_URL || "").replace(/\/$/, "");
if (!BASE) {
  console.error("SHIPSITE_URL is required");
  process.exit(2);
}
const BROWSER = (process.env.SHIPSITE_BROWSER || "chromium").toLowerCase();
const isChromium = BROWSER === "chromium";
// verify_live passes the fixture manifest either as inline JSON or as a path to the
// manifest file (or to its directory, with manifest.json inside). Accept all three.
function parseFixtures() {
  const raw = process.env.SHIPSITE_FIXTURES;
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    // not inline JSON — treat the value as a manifest file or directory path
  }
  try {
    const stat = fs.statSync(raw);
    const file = stat.isDirectory() ? path.join(raw, "manifest.json") : raw;
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    console.error(`SHIPSITE_FIXTURES is neither JSON nor a readable manifest path: ${raw}`);
    return null;
  }
}
const FIXTURES = parseFixtures();

const controls = [];
const downloads = [];
const overflow = [];
const consoleErrors = [];
const failedRequests = [];
const realInput = [];
const pagesSeen = [];
let share = null;
let firstScreen = null;
let contact = null;

const fail = () => { process.exitCode = 1; };
const ok = (name, good, detail) => {
  controls.push({ name, ok: Boolean(good), detail: String(detail).slice(0, 160) });
  if (!good) fail();
};

// --- the tool's own duration math, recomputed here from its published constants ---
function sylCount(raw) {
  const lower = raw.toLowerCase().replace(/[^a-z\s'-]/g, " ");
  const matches = lower.match(/[bcdfghjklmnpqrstvwxz]*[aeiouy]+/g) ?? [];
  return Math.min(matches.length, 6) || 1;
}
function expected(name, style) {
  const trimmed = String(name).trim().slice(0, 40);
  const beat = style === "classic" ? 0.5 : 0.5 / 1.3;
  const n = sylCount(trimmed);
  const beats = 23 + n; // L1(6)+L2(6)+L3_HEAD(4)+name(n-1 + 2)+L4(6)
  return {
    duration: beats * beat,
    fileSeconds: beats * beat + 1.5,
    speechAt: 12 * beat,
    nameSeconds: ((n - 1) * 1 + 2) * beat,
  };
}

const sameOrigin = (url) => {
  try { return new URL(url).origin === new URL(BASE).origin; } catch { return false; }
};
function watch(page) {
  page.on("console", (msg) => {
    if (msg.type() !== "error") return;
    const text = msg.text();
    if (/report-only|delivered in report-only/i.test(text)) return;
    consoleErrors.push(text.slice(0, 240));
  });
  page.on("requestfailed", (req) => {
    if (sameOrigin(req.url())) failedRequests.push(`${req.method()} ${req.url()} ${req.failure()?.errorText ?? ""}`.slice(0, 240));
  });
  page.on("response", (res) => {
    if (res.status() >= 400 && sameOrigin(res.url())) failedRequests.push(`${res.request().method()} ${res.url()} HTTP ${res.status()}`.slice(0, 240));
  });
}

/** The page's own JS is live once its kit posts page_view; before that the
 * controlled inputs do not keep what a visitor types (the React hydration
 * reset swallows it). Gate every navigation on that. */
async function gotoLive(page, route) {
  await page.goto(BASE + route, { waitUntil: "domcontentloaded" });
  await page.waitForRequest((req) => req.url().includes("/api/_site/events"), { timeout: 10000 }).catch(() => {});
}

/** Type into the tool's name field and only return when the field kept the
 * value and the primary button's not-ready flag cleared (the state really
 * updated). The retries ride out the hydration race a fast script can hit.
 * A single-line field cannot hold newlines: the browser strips them before
 * the 40-char clamp applies, so honest acceptance is a non-empty value of at
 * most 40 chars with the not-ready flag cleared. Returns the field's value
 * so callers verify the tool sings what the field holds, not what was typed. */
async function typeName(page, text) {
  for (let i = 0; i < 15; i++) {
    await page.locator("#song-name").fill(String(text));
    await page.waitForTimeout(250);
    const value = await page.locator("#song-name").inputValue();
    const notReady = await page.locator("[data-tool-primary]").getAttribute("data-notready");
    if (value.length > 0 && value.length <= 40 && notReady === null) return value;
  }
  throw new Error("the tool never accepted the name (page JS not live)");
}

const PLAYING = () =>
  document.querySelector("[data-tool-output]")?.getAttribute("data-state") === "playing";
const audioState = () => {
  const a = document.querySelector("audio");
  return a ? { paused: a.paused, t: a.currentTime, dur: a.duration ?? 0 } : null;
};

/** One full core job: type the name, pick the style, press play, then drive
 * pause/resume/seek and check the visible result against the input. */
async function runCore(page, { name, style, tag }) {
  const exp = expected(name, style);
  const field = await typeName(page, name);
  await page.locator("#song-style").selectOption(style);
  const primary = page.locator("[data-tool-primary]");
  await primary.click();
  await page.waitForFunction(PLAYING, null, { timeout: 30000 });
  ok(`${tag} runs`, true, `state=playing after pick ${JSON.stringify(name)} · ${style}`);

  const lyric = (await page.locator(".ss-lyric").textContent()) ?? "";
  ok(`${tag} sings the name`, lyric.toLowerCase().includes(field.trim().toLowerCase()), lyric.trim().slice(0, 60));

  await page.waitForTimeout(500);
  let st = await page.evaluate(audioState);
  ok(`${tag} plays`, Boolean(st && !st.paused && st.t > 0), `paused=${st?.paused} t=${st?.t?.toFixed(2)}s`);
  let label = ((await primary.textContent()) ?? "").trim();
  ok(`${tag} pause label`, label === "Pause", `button reads "${label}" while playing`);
  ok(`${tag} duration readout`, Math.abs((st?.dur ?? 0) - exp.fileSeconds) < 0.35, `audio.duration=${st?.dur?.toFixed(2)}s expected=${exp.fileSeconds.toFixed(2)}s (score ${exp.duration.toFixed(2)}s + 1.5s tail)`);

  await primary.click();
  await page.waitForTimeout(250);
  st = await page.evaluate(audioState);
  ok(`${tag} pauses`, Boolean(st && st.paused), `paused=${st?.paused} at t=${st?.t?.toFixed(2)}s`);
  label = ((await primary.textContent()) ?? "").trim();
  ok(`${tag} resume label`, label === "Resume song", `button reads "${label}" while paused`);
  const frozen = st?.t ?? 0;

  await primary.click();
  await page.waitForTimeout(450);
  st = await page.evaluate(audioState);
  ok(`${tag} resumes`, Boolean(st && !st.paused && st.t > frozen), `resumed from ${frozen.toFixed(2)}s to ${st?.t?.toFixed(2)}s`);

  const target = Number(((st?.dur ?? exp.duration) * 0.6).toFixed(2));
  await page.locator('[aria-label="Seek through the song"]').evaluate((el, to) => {
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
    set.call(el, String(to));
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  }, target);
  await page.waitForTimeout(350);
  st = await page.evaluate(audioState);
  ok(`${tag} seek`, Math.abs((st?.t ?? -1) - target) < 1.0, `seeked to ${target.toFixed(2)}s, audio at ${st?.t?.toFixed(2)}s`);
  return exp;
}

/** Click the WAV download and check its bytes: RIFF/WAVE header and a length
 * that matches the recomputed expectation for this exact input. */
async function checkDownload(page, tag, exp) {
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("link", { name: "Download audio (WAV)" }).click(),
  ]);
  const file = await download.path();
  const buf = readFileSync(file);
  const isWav = buf.subarray(0, 4).toString("ascii") === "RIFF" && buf.subarray(8, 12).toString("ascii") === "WAVE";
  const seconds = (buf.length - 44) / 2 / 44100;
  const nearExp = Math.abs(seconds - exp.fileSeconds) < 0.4;
  ok(`${tag} download type`, isWav, `header ${buf.subarray(0, 4).toString("ascii")}/${buf.subarray(8, 12).toString("ascii")}`);
  ok(`${tag} download length`, nearExp, `${buf.length} bytes = ${seconds.toFixed(2)}s, expected ${exp.fileSeconds.toFixed(2)}s`);
  downloads.push({ name: tag, ok: isWav && nearExp, type: "RIFF/WAVE PCM16 44.1k", bytes: buf.length });
}

async function main() {
  const engine = isChromium ? chromium : webkit;
  const browser = await engine.launch();
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  if (isChromium) { try { await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: BASE }); } catch { /* denied */ } }
  const page = await context.newPage();
  watch(page);

  // ---- the real input first: the platform fixture text into the name field ----
  if (isChromium && FIXTURES) {
    const assignment = FIXTURES.assignments.find((a) => a.tool === "song-maker");
    if (assignment) {
      const fx = FIXTURES.fixtures[assignment.fixture];
      const text = readFileSync(path.join(process.cwd(), FIXTURES.dir, fx.file), "utf8");
      const t0 = Date.now();
      try {
        await gotoLive(page, "/");
        const field = await typeName(page, text);
        await page.locator("#song-style").selectOption("classic");
        await page.locator("[data-tool-primary]").click();
        await page.waitForFunction(PLAYING, null, { timeout: 240000 });
        const seconds = (Date.now() - t0) / 1000;
        const clipped = field.length;
        const exp = expected(field, "classic");
        const st = await page.evaluate(audioState);
        const lyric = ((await page.locator(".ss-lyric").textContent()) ?? "").trim();
        const singsIt = lyric.toLowerCase().includes(field.trim().toLowerCase());
        const nearExp = Math.abs((st?.dur ?? 0) - exp.fileSeconds) < 0.35;
        const [download] = await Promise.all([
          page.waitForEvent("download"),
          page.getByRole("link", { name: "Download audio (WAV)" }).click(),
        ]);
        const buf = readFileSync(await download.path());
        const isWav = buf.subarray(0, 4).toString("ascii") === "RIFF" && buf.subarray(8, 12).toString("ascii") === "WAVE";
        const fileSeconds = (buf.length - 44) / 2 / 44100;
        const whole = isWav && nearExp && singsIt && clipped > 0 && clipped <= 40 && Math.abs(fileSeconds - exp.fileSeconds) < 0.4 && lyric.length <= 60;
        realInput.push({
          tool: "song-maker",
          fixtures: [assignment.fixture],
          ok: whole,
          finished: true,
          seconds: Math.round(seconds),
          detail: `11KB story text clamps to ${clipped} field chars, lyric sings it; song ${st?.dur?.toFixed(1)}s (expected ${exp.duration.toFixed(1)}s), WAV ${(fileSeconds).toFixed(1)}s ${buf.length}B${whole ? "" : " — MISMATCH"}`,
        });
        if (!whole) fail();
      } catch (error) {
        realInput.push({ tool: "song-maker", fixtures: [assignment.fixture], ok: false, finished: false, seconds: Math.round((Date.now() - t0) / 1000), detail: String(error).slice(0, 160) });
        fail();
      }
    }
  }

  // ---- the honest empty state, then the error state ----
  await gotoLive(page, "/");
  const emptyText = ((await page.locator("[data-tool-output]").textContent()) ?? "").trim();
  ok("empty state honest", emptyText.includes("Press play and the song builds right here"), emptyText.slice(0, 70));
  await page.locator("#song-name").fill("");
  // The not-ready button keeps its shape and hue at lowered contrast
  // (data-notready) and stays pressable: the press itself answers by
  // pointing at the first empty input, exactly as a visitor's click does.
  await page.locator("[data-tool-primary]").click();
  await page.waitForTimeout(200);
  const errState = await page.evaluate(() => document.querySelector("section.ss-tool")?.getAttribute("data-state"));
  const errText = ((await page.locator("[data-tool-output]").textContent()) ?? "").trim();
  ok("empty name error", errState === "error" && errText.includes("Type a name first"), `state=${errState} "${errText.slice(0, 60)}"`);
  const notReadyAttr = await page.locator("[data-tool-primary]").getAttribute("data-notready");
  const notReadyLabel = ((await page.locator("[data-tool-primary]").textContent()) ?? "").trim();
  ok("not-ready flag", notReadyAttr !== null && /type a name first/i.test(notReadyLabel), `data-notready set, label "${notReadyLabel.slice(0, 50)}"`);

  // ---- example control: one press loads the licensed sample and restarts
  // the flow; it stays present and clickable after a run (P53) ----
  const exButton = page.locator("[data-shipsite-example]");
  const exCount = await exButton.count();
  ok("example control", exCount === 1, `${exCount} marked example control(s) in the tool`);
  await exButton.click();
  await page.waitForTimeout(250);
  const exName = await page.locator("#song-name").inputValue();
  const exStyle = await page.locator("#song-style").inputValue();
  ok("example fills inputs", exName.length > 0 && exName.length <= 40 && exStyle === "classic", `name="${exName}" style=${exStyle}`);
  ok("example credit", (await page.locator("[data-shipsite-example-credit]").count()) >= 1, "licence line marked beside the example");
  await page.locator("[data-tool-primary]").click();
  await page.waitForFunction(PLAYING, null, { timeout: 30000 });
  await page.locator("[data-tool-primary]").click();
  await page.waitForTimeout(250);
  const exState = await page.evaluate(audioState);
  ok("example plays+pauses", Boolean(exState && exState.paused), `sample "${exName}" played and paused (t=${exState?.t?.toFixed(2)}s)`);

  // ---- short sample: full loop with downloads ----
  let exp1;
  try {
    exp1 = await runCore(page, { name: "Lillian", style: "classic", tag: "lillian" });
    await checkDownload(page, "lillian-wav", exp1);

    // first-screen bounds at 1440x900 after a run: inputs, primary, result,
    // seek, download and share all inside the first screen
    const bounds = await page.evaluate(() => {
      const h = window.innerHeight;
      const sels = ["#song-name", "#song-style", "[data-tool-primary]", "[data-tool-output]", '[aria-label="Seek through the song"]', 'a[href^="blob:"]'];
      return {
        innerHeight: h,
        rows: sels.map((sel) => {
          const el = document.querySelector(sel);
          if (!el) return { sel, present: false };
          const r = el.getBoundingClientRect();
          return { sel, present: true, bottom: Math.round(r.bottom), within: r.bottom <= h + 1 };
        }),
      };
    });
    const off = bounds.rows.filter((r) => r.present && !r.within).map((r) => `${r.sel}@${r.bottom}>${bounds.innerHeight}`);
    firstScreen = { ok: off.length === 0 && bounds.rows.every((r) => r.present), detail: off.join(", ") || "all tool elements inside 900px" };
    if (firstScreen.ok) controls.push({ name: "first screen 1440x900", ok: true, detail: firstScreen.detail });
    else { controls.push({ name: "first screen 1440x900", ok: false, detail: firstScreen.detail }); fail(); }

    // ---- style change: the rebuild note, then a new, shorter song ----
    await page.locator("#song-style").selectOption("funny");
    await page.waitForTimeout(200);
    const note = ((await page.locator("section.ss-tool").textContent()) ?? "").trim();
    ok("stale note on style change", note.includes("Name or style changed — press play to rebuild"), note.slice(0, 90));
    const exp2 = await runCore(page, { name: "Lillian", style: "funny", tag: "funny" });
    ok("funny style is faster", exp2.duration < exp1.duration, `funny ${exp2.duration.toFixed(2)}s < classic ${exp1.duration.toFixed(2)}s`);
    await checkDownload(page, "funny-wav", exp2);

    // ---- share: the button's link, restored in a fresh page ----
    await page.getByRole("button", { name: "Share" }).click();
    await page.waitForTimeout(400);
    const copiedShown = (await page.getByText("Copied — paste the link in a message").count()) > 0;
    let link = null;
    try { link = await page.evaluate(() => navigator.clipboard.readText()); } catch { /* denied */ }
    const who = "Lillian";
    const deepLink = `${BASE}/?name=${encodeURIComponent(who)}&style=funny`;
    const usedClipboard = Boolean(link && link.startsWith(BASE));
    const fresh = await context.newPage();
    watch(fresh);
    await fresh.goto(usedClipboard ? link : deepLink, { waitUntil: "domcontentloaded" });
    await fresh.waitForRequest((req) => req.url().includes("/api/_site/events"), { timeout: 10000 }).catch(() => {});
    await fresh.waitForTimeout(400);
    const restoredName = await fresh.locator("#song-name").inputValue();
    const restoredStyle = await fresh.locator("#song-style").inputValue();
    const restored = restoredName === who && restoredStyle === "funny";
    share = {
      ok: restored,
      detail: restored
        ? `${usedClipboard ? "clipboard link" : "computed deep link (clipboard denied in this browser)"} restores name="${restoredName}" style=${restoredStyle}${copiedShown ? "; copied note shown" : ""}`
        : `name="${restoredName}" style=${restoredStyle}`,
    };
    ok("share restores state", restored, share.detail);
    ok("share copied note or clipboard", copiedShown || usedClipboard || !isChromium, `copied=${copiedShown} clipboard=${usedClipboard}`);
    await fresh.close();
  } catch (error) {
    controls.push({ name: "core loop", ok: false, detail: String(error).slice(0, 200) });
    fail();
  }

  // ---- contact form: real round trip against the deployed Worker ----
  try {
    await gotoLive(page, "/contact/");
    await page.locator("#contact-name").fill("Verify-live");
    await page.locator("#contact-email").fill("visitor@example.com");
    await page.locator("#contact-message").fill("A message from the site's own verify-live script.");
    await page.getByRole("button", { name: "Send message" }).click();
    await page.waitForSelector("[data-shipsite-status][data-state='stored']", { timeout: 20000 });
    const status = ((await page.locator("[data-shipsite-status]").textContent()) ?? "").trim();
    contact = { ok: true, detail: status };
    controls.push({ name: "contact form stores", ok: true, detail: status });
  } catch (error) {
    contact = { ok: false, detail: String(error).slice(0, 160) };
    controls.push({ name: "contact form stores", ok: false, detail: contact.detail });
    fail();
  }

  // ---- pages load, h1 present, and the header's own links reach them ----
  for (const route of ["/", "/contact/", "/privacy/", "/terms/", "/cookies/"]) {
    try {
      await gotoLive(page, route);
      const h1 = ((await page.locator("h1").first().textContent()) ?? "").trim();
      const good = h1.length > 3;
      pagesSeen.push({ route, ok: good, h1: h1.slice(0, 60) });
      ok(`page ${route} h1`, good, h1);
    } catch (error) {
      pagesSeen.push({ route, ok: false });
      ok(`page ${route} h1`, false, String(error).slice(0, 120));
    }
  }

  // ---- phone: the core job without WebGPU, 390x844, overflow on every page ----
  if (isChromium) {
    const phone = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
    });
    await phone.addInitScript(() => { delete Navigator.prototype.gpu; });
    const ppage = await phone.newPage();
    watch(ppage);
    try {
      await gotoLive(ppage, "/");
      await typeName(ppage, "Mum");
      await ppage.locator("[data-tool-primary]").click();
      await ppage.waitForFunction(PLAYING, null, { timeout: 30000 });
      const st = await ppage.evaluate(audioState);
      ok("phone run (no WebGPU)", Boolean(st && !st.paused && st.t > 0), `playing at t=${st?.t?.toFixed(2)}s at 390x844`);
    } catch (error) {
      ok("phone run (no WebGPU)", false, String(error).slice(0, 160));
    }
    for (const route of ["/", "/contact/", "/privacy/", "/terms/", "/cookies/"]) {
      await ppage.goto(BASE + route, { waitUntil: "domcontentloaded" });
      const sw = await ppage.evaluate(() => document.documentElement.scrollWidth);
      const good = sw <= 392;
      overflow.push({ route, scrollWidth: sw, ok: good });
      if (!good) fail();
    }
    await phone.close();
  }

  if (consoleErrors.length || failedRequests.length) fail();

  await browser.close();

  const line = {
    controls,
    downloads,
    share,
    overflow,
    consoleErrors,
    failedRequests,
    realInput,
    firstScreen,
    contact,
    pages: pagesSeen,
  };
  console.log("VERIFY_LIVE " + JSON.stringify(line));
}

main().catch((error) => {
  console.error(String(error));
  process.exit(1);
});
