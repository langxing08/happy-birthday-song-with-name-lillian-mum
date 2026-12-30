// One deep case on the deployed site: pick the Funny style, generate, download
// the MP3 and measure that one song end to end. The contract point it proves:
// the free preview still renders the classic lane (beat 0.5) — the chip's note
// says the style sings in the full version — so the length must match the
// classic math even with Funny picked.
import { chromium } from "playwright";
import { readFileSync } from "fs";

const SITE = (process.env.SHIPSITE_URL || "http://127.0.0.1:4173").replace(/\/$/, "");
const NAME = "Estebanita";
const VOWELS = /[bcdfghjklmnpqrstvwxz]*[aeiouy]+/g;
const syl = (n) => {
  const f = n.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z\s'-]/g, " ").match(VOWELS);
  return Math.min(6, f && f.length ? f.length : Math.max(1, n.trim().replace(/\s+/g, "").length));
};
const expect = (n) => {
  const d = (23 + syl(n)) * 0.5;
  return d + Math.min(6, Math.max(1.2, 20 - d));
};
const lines = [];
const m = (o) => lines.push("MEASURE " + JSON.stringify(o));

const browser = await chromium.launch();
let exit = 1;
try {
  const page = await browser.newPage();
  await page.goto(SITE + "/", { waitUntil: "load", timeout: 45000 });
  const root = page.locator("#song-maker");
  await root.locator('[data-tool-input="style"] input[value="funny"]').first().check({ force: true });
  m({ name: "funny note shows", ok: await root.locator("text=full version").first().isVisible().catch(() => false), value: 1, unit: "bool", detail: "style sings in the full version" });
  const input = root.locator('[data-tool-input="name"]').first();
  await input.fill(NAME);
  await root.locator("button.ss-primary").first().click();
  await root.locator("[data-tool-output]").first().waitFor({ state: "visible", timeout: 30000 });
  const dur = await root.locator("audio").first().evaluate((el) => el.duration);
  const want = expect(NAME);
  m({ name: "classic preview despite funny chip", ok: Math.abs(dur - want) < 1.2, value: +dur.toFixed(2), unit: "s", detail: `classic lane want ${want.toFixed(2)}` });
  const time = ((await root.locator(".ss-time").first().textContent()) ?? "").trim();
  const totalSec = Number(time.split("/")[1]?.trim().split(":").reduce((acc, part) => acc * 60 + Number(part), 0) ?? 0);
  m({ name: "player time format", ok: /^\d+:\d{2}\s*\/\s*\d+:\d{2}$/.test(time) && Math.abs(totalSec - want) < 1.2, value: time, unit: "text", detail: `total vs engine ${want.toFixed(1)}s` });
  m({ name: "sheet sings the name", ok: (((await root.locator(".ss-lyric-name").first().textContent()) ?? "")).includes(NAME.slice(0, 4)), value: 1, unit: "bool", detail: "dear line" });
  const pending = page.waitForEvent("download", { timeout: 25000 });
  await root.locator('button:has-text("Download MP3")').click();
  const d = await pending;
  const bytes = readFileSync(await d.path());
  m({ name: "mp3 header", ok: (bytes[0] === 0xff || bytes.subarray(0, 3).toString("ascii") === "ID3") && bytes.length > 20000, value: bytes.length, unit: "B", detail: d.suggestedFilename() });
  const info = await page.evaluate(async (data) => {
    const raw = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const buf = await ctx.decodeAudioData(raw.buffer);
    const ch = buf.getChannelData(0);
    let peak = 0;
    for (let i = 0; i < ch.length; i++) { const a = Math.abs(ch[i]); if (a > peak) peak = a; }
    await ctx.close();
    return { duration: buf.duration, peak };
  }, bytes.toString("base64"));
  m({ name: "decode length", ok: Math.abs(info.duration - want) < 1.5, value: +info.duration.toFixed(2), unit: "s", detail: "decoded MP3" });
  m({ name: "peak", ok: info.peak > 0.05 && info.peak < 0.995, value: +info.peak.toFixed(3), unit: "amp", detail: "bounds 0.05..0.995" });
  await browser.close();
  exit = lines.every((l) => JSON.parse(l.slice(8)).ok) ? 0 : 1;
} catch (e) {
  m({ name: "script", ok: false, value: 0, unit: "", detail: String(e).slice(0, 140) });
  try { await browser.close(); } catch {}
}
console.log(lines.join("\n"));
process.exit(exit);
