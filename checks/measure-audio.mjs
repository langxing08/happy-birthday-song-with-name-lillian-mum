// One question: does the song the visitor gets hold together — real MP3, the
// engine's own length for the name, no clipping, voice and melody within a few
// dB — for several real names on the deployed site? Drives the tool, downloads
// the MP3 the visitor gets and decodes it in the browser.
import { chromium } from "playwright";
import { readFileSync } from "fs";

const SITE = (process.env.SHIPSITE_URL || "http://127.0.0.1:4173").replace(/\/$/, "");
const VOWELS = /[bcdfghjklmnpqrstvwxz]*[aeiouy]+/g;
const syl = (n) => {
  const f = n.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z\s'-]/g, " ").match(VOWELS);
  return Math.min(6, f && f.length ? f.length : Math.max(1, n.trim().replace(/\s+/g, "").length));
};
// The free preview is the classic lane: beat 0.5, 23 + syllables beats, tail
// min(6, max(1.2, 20 - duration)) — the same math song-engine.ts renders.
const expect = (n) => {
  const d = (23 + syl(n)) * 0.5;
  return d + Math.min(6, Math.max(1.2, 20 - d));
};
const lines = [];
const m = (o) => lines.push("MEASURE " + JSON.stringify(o));
const NAMES = ["Lillian", "Mum", "Grandpa Joe", "Renée", "Xiuying", "Bo"];

const browser = await chromium.launch();
let exit = 1;
try {
  const page = await browser.newPage();
  await page.goto(SITE + "/", { waitUntil: "load", timeout: 45000 });
  const root = page.locator("#song-maker");
  const input = root.locator('[data-tool-input="name"]').first();
  for (const name of NAMES) {
    await input.fill("");
    await input.fill(name);
    await root.locator("button.ss-primary").first().click();
    await root.locator("[data-tool-output]").first().waitFor({ state: "visible", timeout: 30000 });
    const dur = await root.locator("audio").first().evaluate((el) => el.duration);
    const want = expect(name);
    m({ name: `duration ${name}`, ok: Math.abs(dur - want) < 1.2, value: +dur.toFixed(2), unit: "s", detail: `engine lane want ${want.toFixed(2)}` });
    await root.locator(".ss-play").click();
    await page.waitForTimeout(400);
    const playing = await root.locator("audio").first().evaluate((el) => !el.paused);
    await root.locator(".ss-play").click();
    await page.waitForTimeout(200);
    const paused = await root.locator("audio").first().evaluate((el) => el.paused);
    m({ name: `play/pause ${name}`, ok: playing && paused, value: playing && paused ? 1 : 0, unit: "bool", detail: "plays, then pauses" });
    const pending = page.waitForEvent("download", { timeout: 25000 });
    await root.locator('button:has-text("Download MP3")').click();
    const d = await pending;
    const bytes = readFileSync(await d.path());
    m({ name: `mp3 header ${name}`, ok: (bytes[0] === 0xff || bytes.subarray(0, 3).toString("ascii") === "ID3") && bytes.length > 20000, value: bytes.length, unit: "B", detail: d.suggestedFilename() });
    const info = await page.evaluate(async (data) => {
      const raw = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const buf = await ctx.decodeAudioData(raw.buffer);
      const ch = buf.getChannelData(0);
      let peak = 0;
      for (let i = 0; i < ch.length; i++) { const a = Math.abs(ch[i]); if (a > peak) peak = a; }
      const rms = (from, to) => {
        const a = Math.max(0, Math.floor(from * buf.sampleRate));
        const b = Math.min(ch.length, Math.floor(to * buf.sampleRate));
        let s = 0, n = 0;
        for (let i = a; i < b; i++) { s += ch[i] * ch[i]; n++; }
        return n ? Math.sqrt(s / n) : 0;
      };
      await ctx.close();
      return { duration: buf.duration, peak, melody: rms(0.3, 7.6), voice: rms(7.9, 11.9) };
    }, bytes.toString("base64"));
    m({ name: `decode ${name}`, ok: Math.abs(info.duration - want) < 1.5, value: +info.duration.toFixed(2), unit: "s", detail: "decoded MP3 length" });
    m({ name: `peak ${name}`, ok: info.peak > 0.05 && info.peak < 0.995, value: +info.peak.toFixed(3), unit: "amp", detail: "bounds 0.05..0.995 (audible, no clip)" });
    const balance = 20 * Math.log10((info.voice + 1e-6) / (info.melody + 1e-6));
    m({ name: `melody/name balance ${name}`, ok: balance > -3 && balance < 12, value: +balance.toFixed(1), unit: "dB", detail: "voice vs melody bounds -3..12" });
  }
  await browser.close();
  exit = lines.every((l) => JSON.parse(l.slice(8)).ok) ? 0 : 1;
} catch (e) {
  m({ name: "script", ok: false, value: 0, unit: "", detail: String(e).slice(0, 140) });
  try { await browser.close(); } catch {}
}
console.log(lines.join("\n"));
process.exit(exit);
