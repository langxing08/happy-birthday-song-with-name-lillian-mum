// checks/measure-audio.mjs — what the tool's WAV actually sounds like,
// measured from the deployed site's own output, not from the source.
//
// For several names and both presets it runs the tool, fetches the rendered
// WAV, and checks it as an audio engineer would: a real PCM16 mono 44.1 kHz
// header, a duration matching the song math recomputed here from the
// published melody, a peak below full scale with no clipped samples, and the
// sung name line sitting within a few dB of the melody around it.
//
// MEASURE {"name":..., "ok":..., "value":..., "unit":..., "detail":...}
// one line per measurement; exit 0 only when every one is within bounds.

import { chromium } from "playwright";

const BASE = (process.env.SHIPSITE_URL || "").replace(/\/$/, "");
if (!BASE) {
  console.error("SHIPSITE_URL is required");
  process.exit(2);
}

const CASES = [
  { name: "Lillian", style: "classic" },
  { name: "Mum", style: "classic" },
  { name: "Grandpa Joe", style: "classic" },
  { name: "Renée", style: "classic" },
  { name: "Lillian", style: "funny" },
];

const PLAYING = () =>
  document.querySelector("[data-tool-output]")?.getAttribute("data-state") === "playing";

function sylCount(raw) {
  const lower = raw.toLowerCase().replace(/[^a-z\s'-]/g, " ");
  const matches = lower.match(/[bcdfghjklmnpqrstvwxz]*[aeiouy]+/g) ?? [];
  return Math.min(matches.length, 6) || 1;
}
function expected(name, style) {
  const trimmed = String(name).trim().slice(0, 40);
  const beat = style === "classic" ? 0.5 : 0.5 / 1.3;
  const n = sylCount(trimmed);
  const beats = 23 + n;
  return { duration: beats * beat, fileSeconds: beats * beat + 1.5, speechAt: 12 * beat, nameSeconds: ((n - 1) + 2) * beat };
}

function rms(samples, from, to, rate) {
  const a = Math.max(0, Math.floor(from * rate));
  const b = Math.min(samples.length, Math.floor(to * rate));
  let sum = 0;
  let count = 0;
  for (let i = a; i < b; i += 1) {
    const v = samples[i] / 32768;
    sum += v * v;
    count += 1;
  }
  if (!count) return null;
  return Math.sqrt(sum / count);
}
const db = (x) => 20 * Math.log10(Math.max(x, 1e-9));

const results = [];
const lines = [];
const measure = (name, passed, value, unit, detail) => {
  lines.push({ name, ok: passed, value, unit, detail: String(detail).slice(0, 140) });
  if (!passed) process.exitCode = 1;
};

/** Same gate as the site's verify-live script: the page's JS must be live
 * (the kit's page_view fired) before a controlled input keeps a value. */
async function typeName(page, text) {
  const clipped = String(text).trim().slice(0, 40);
  for (let i = 0; i < 15; i++) {
    await page.locator("#song-name").fill(String(text));
    await page.waitForTimeout(250);
    const value = await page.locator("#song-name").inputValue();
    const ready = (await page.locator("[data-tool-primary]").getAttribute("aria-disabled")) === null;
    if (ready && value.length <= 40 && value.trim() === clipped) return;
  }
  throw new Error("the tool never accepted the name (page JS not live)");
}

async function main() {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  for (const testCase of CASES) {
    const exp = expected(testCase.name, testCase.style);
    await page.goto(BASE + "/", { waitUntil: "domcontentloaded" });
    await page.waitForRequest((req) => req.url().includes("/api/_site/events"), { timeout: 10000 }).catch(() => {});
    await typeName(page, testCase.name);
    await page.locator("#song-style").selectOption(testCase.style);
    await page.locator("[data-tool-primary]").click();
    await page.waitForFunction(PLAYING, null, { timeout: 30000 });
    const blobUrl = await page.evaluate(() => document.querySelector('a[href^="blob:"]')?.getAttribute("href") ?? null);
    if (!blobUrl) {
      measure(`${testCase.name}/${testCase.style} wav fetched`, false, 0, "bytes", "no blob link after run");
      continue;
    }
    const b64 = await page.evaluate(async (url) => {
      const buf = await (await fetch(url)).arrayBuffer();
      let binary = "";
      const bytes = new Uint8Array(buf);
      for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);
      return btoa(binary);
    }, blobUrl);
    const buf = Buffer.from(b64, "base64");
    const tag = `${testCase.name} · ${testCase.style}`;

    // header
    const riff = buf.subarray(0, 4).toString("ascii") === "RIFF" && buf.subarray(8, 12).toString("ascii") === "WAVE";
    const pcm = buf.readUInt16LE(20) === 1;
    const channels = buf.readUInt16LE(22);
    const rate = buf.readUInt32LE(24);
    const bits = buf.readUInt16LE(34);
    const headerOk = riff && pcm && channels === 1 && rate === 44100 && bits === 16;
    measure(`${tag} header`, headerOk, rate, "Hz", `PCM${bits} ${channels === 1 ? "mono" : channels + "ch"} ${bits === 16 && pcm ? "PCM" : "other"}`);

    // duration against the recomputed song math
    const samples = new Int16Array(buf.buffer.slice(44) ?? buf.subarray(44));
    const seconds = samples.length / 44100;
    const durationOk = Math.abs(seconds - exp.fileSeconds) < 0.35;
    measure(`${tag} duration`, durationOk, Number(seconds.toFixed(2)), "s", `expected ${exp.fileSeconds.toFixed(2)}s (song math recomputed)`);

    // peak and clipping
    let peak = 0;
    let clipped = 0;
    for (let i = 0; i < samples.length; i += 1) {
      const v = Math.abs(samples[i]);
      if (v > peak) peak = v;
      if (v >= 32700) clipped += 1;
    }
    const peakDb = db(peak / 32768);
    measure(`${tag} peak`, peakDb <= -0.3 && peakDb > -40, Number(peakDb.toFixed(2)), "dBFS", `bounds -40..-0.3, ${clipped} sample(s) at the rails`);
    measure(`${tag} no clipping`, clipped === 0, clipped, "samples", "none may touch full scale");

    // balance: the sung name line against the melody around it
    const melodyDb = db(rms(samples, 0.05, exp.speechAt - 0.05, 44100));
    const nameDb = db(rms(samples, exp.speechAt + 0.03, exp.speechAt + exp.nameSeconds - 0.03, 44100));
    const gap = Math.abs(melodyDb - nameDb);
    measure(`${tag} name/melody balance`, gap <= 7, Number(gap.toFixed(2)), "dB", `melody ${melodyDb.toFixed(1)} dBFS RMS, name ${nameDb.toFixed(1)} dBFS RMS`);
    results.push({ tag, seconds, peakDb, melodyDb, nameDb });
  }
  await browser.close();
  for (const line of lines) console.log("MEASURE " + JSON.stringify(line));
  if (process.exitCode) console.error("measure-audio: a measurement is outside its bounds");
}

main().catch((error) => {
  console.error(String(error));
  process.exit(1);
});
