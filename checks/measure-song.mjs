// Measures the real product: renders a song through the page's own tool,
// takes the MP3 a visitor downloads, decodes it and checks the loudness and
// the length against the engine's own math. Run by verify_live with
// SHIPSITE_URL set. Prints one MEASURE line per bound; exits 0 when all hold.
import { chromium } from "playwright";
import fs from "node:fs";

const BASE = process.env.SHIPSITE_URL || "http://localhost:4173";
const NAME = "Estebanita";

function syls(name) {
  const lower = name.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z\s'-]/g, " ");
  const groups = lower.match(/[bcdfghjklmnpqrstvwxz]*[aeiouy]+/g) || [];
  return Math.min(6, groups.length) || Math.min(6, name.trim().length) || 1;
}
function expectedTotal(name, style) {
  const beats = 23 + syls(name);
  const duration = beats * (style === "funny" ? 0.46 : 0.5);
  return duration + Math.min(6, Math.max(1.2, 20 - duration));
}

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.goto(`${BASE}/`, { waitUntil: "load" });
const tool = page.locator("#song-maker");
const input = tool.locator("input").first();
await input.fill(NAME);
await page.locator("#song-maker select").first().selectOption("funny");
await tool.locator(".ss-primary").click();
await tool.locator("[data-tool-output]").waitFor({ timeout: 30000 });

const dl = page.waitForEvent("download", { timeout: 30000 });
await tool.getByRole("button", { name: "Download audio" }).click();
const download = await dl;
const bytes = fs.readFileSync(await download.path());
if (!((bytes[0] === 0xff) || (bytes[0] === 0x49 && bytes[1] === 0x44)))
  { console.log(`MEASURE {"name":"mp3 header","ok":false,"value":${bytes[0]},"unit":"byte","detail":"not an MPEG frame"}`); process.exit(1); }

// Decode in the page (the browser's own decoder), measure peak and length.
const b64 = bytes.toString("base64");
const stats = await page.evaluate(async (b64) => {
  const bin = atob(b64);
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) arr[i] = bin.charCodeAt(i);
  const ctx = new AudioContext();
  const audio = await ctx.decodeAudioData(arr.buffer);
  let peak = 0;
  const ch = audio.getChannelData(0);
  for (let i = 0; i < ch.length; i += 1) { const a = Math.abs(ch[i]); if (a > peak) peak = a; }
  ctx.close();
  return { peak, duration: audio.duration };
}, b64);

const peakDb = 20 * Math.log10(stats.peak || 1e-9);
const expected = expectedTotal(NAME, "funny");
const durOk = Math.abs(stats.duration - expected) < 1.0;
const peakOk = peakDb <= -0.3 && peakDb >= -20;
console.log(`MEASURE {"name":"free song peak","ok":${peakOk},"value":${peakDb.toFixed(2)},"unit":"dBFS","detail":"bounds -20..-0.3 (no clipping, not silent)"}`);
console.log(`MEASURE {"name":"free song length","ok":${durOk},"value":${stats.duration.toFixed(2)},"unit":"s","detail":"engine total ${expected.toFixed(2)}s ±1.0"}`);
await browser.close();
process.exit(peakOk && durOk ? 0 : 1);
