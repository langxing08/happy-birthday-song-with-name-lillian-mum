// One question: is the free preview a real, self-contained WAV that matches
// the engine's classic lane — a RIFF/WAVE container the visitor's player can
// stream, ~20 s, a peak audibly present and under 0 dBFS — and does the lyric
// sheet greet the name ("dear <Name>")? measure-audio/measure-song cover the
// MP3 download and the play controls; this one reads the player's own audio
// source — the WAV the engine rendered for this name — byte by byte.
import { chromium } from "playwright";

const SITE = (process.env.SHIPSITE_URL || "http://127.0.0.1:4173").replace(/\/$/, "");
const NAME = "Genevieve";
const VOWELS = /[bcdfghjklmnpqrstvwxz]*[aeiouy]+/g;
const syl = (n) => {
  const f = n.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z\s'-]/g, " ").match(VOWELS);
  return Math.min(6, f && f.length ? f.length : Math.max(1, n.trim().replace(/\s+/g, "").length));
};
// The classic lane the engine renders: beat 0.5, 23 + syllables beats, tail
// min(6, max(1.2, 20 - duration)) — song-engine.ts's own math, ~20 s nominal.
const expect = (n) => {
  const d = (23 + syl(n)) * 0.5;
  return d + Math.min(6, Math.max(1.2, 20 - d));
};
const lines = [];
const m = (o) => lines.push("MEASURE " + JSON.stringify(o));

// The page's song <audio> carries the WAV as a blob: URL; fetch it in the page
// and bring the bytes home as base64.
const grabWav = (page) =>
  page.evaluate(async () => {
    const el = document.querySelector("#song-maker audio");
    const res = await fetch(el.currentSrc || el.src);
    const buf = new Uint8Array(await res.arrayBuffer());
    let bin = "";
    for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
    return btoa(bin);
  });

// Parse the RIFF container the way any player would: walk the chunks, read
// fmt, then scan the PCM data for the true peak.
const wav = (b) => {
  if (b.length < 44 || b.toString("ascii", 0, 4) !== "RIFF" || b.toString("ascii", 8, 12) !== "WAVE") return null;
  let off = 12, fmt = null, data = null;
  while (off + 8 <= b.length) {
    const id = b.toString("ascii", off, off + 4);
    const size = b.readUInt32LE(off + 4);
    if (id === "fmt ") fmt = { channels: b.readUInt16LE(off + 10), sampleRate: b.readUInt32LE(off + 12), bits: b.readUInt16LE(off + 22) };
    else if (id === "data") { data = { start: off + 8, size }; break; }
    off += 8 + size + (size % 2);
  }
  if (!fmt || !data || fmt.bits !== 16) return { fmt, data, peak: NaN, seconds: NaN };
  const frames = Math.floor(data.size / ((fmt.bits / 8) * fmt.channels));
  let peak = 0;
  for (let i = 0; i < data.size - 1; i += 2) {
    const v = Math.abs(b.readInt16LE(data.start + i)) / 32768;
    if (v > peak) peak = v;
  }
  return { fmt, data, peak, seconds: frames / fmt.sampleRate };
};

const browser = await chromium.launch();
let exit = 1;
try {
  const page = await browser.newPage();
  await page.goto(SITE + "/", { waitUntil: "load", timeout: 45000 });
  const root = page.locator("#song-maker");
  await root.locator('[data-tool-input="name"]').first().fill(NAME);
  await root.locator("button.ss-primary").first().click();
  await root.locator("[data-tool-output]").first().waitFor({ state: "visible", timeout: 30000 });
  const want = expect(NAME);
  await page.waitForFunction(
    (w) => {
      const el = document.querySelector("#song-maker audio");
      return el && Number.isFinite(el.duration) && Math.abs(el.duration - w) < 1;
    },
    want,
    { timeout: 30000 },
  );
  const info = wav(Buffer.from(await grabWav(page), "base64"));
  m({
    name: "wav container",
    ok: !!(info && info.fmt && info.data),
    value: info && info.fmt ? `${info.fmt.sampleRate} Hz ${info.fmt.bits}-bit ${info.fmt.channels}ch` : 0,
    unit: "fmt",
    detail: "RIFF/WAVE, chunk-walked",
  });
  m({
    name: "preview duration",
    ok: info && Math.abs(info.seconds - want) < 1,
    value: info ? +info.seconds.toFixed(2) : 0,
    unit: "s",
    detail: `classic lane want ${want.toFixed(2)} (~20 s nominal)`,
  });
  const dbfs = info && info.peak ? 20 * Math.log10(info.peak + 1e-9) : -Infinity;
  m({
    name: "preview peak",
    ok: !!info && info.peak > 0.05 && info.peak < 0.995,
    value: Number.isFinite(dbfs) ? +dbfs.toFixed(1) : 0,
    unit: "dBFS",
    detail: `amp ${info && Number.isFinite(info.peak) ? info.peak.toFixed(3) : "?"}, bounds 0.05..0.995 (audible, under 0)`,
  });
  const dear = (((await root.locator(".ss-lyric").nth(2).textContent()) ?? "")).trim();
  m({ name: "sheet greets the name", ok: dear.includes(`dear ${NAME}`), value: 1, unit: "bool", detail: JSON.stringify(dear).slice(0, 60) });
  const src = (await root.locator("audio").first().getAttribute("src")) ?? "";
  m({ name: "player src is the wav blob", ok: src.startsWith("blob:"), value: 1, unit: "bool", detail: src.slice(0, 24) });
  await browser.close();
  exit = lines.every((l) => JSON.parse(l.slice(8)).ok) ? 0 : 1;
} catch (e) {
  m({ name: "script", ok: false, value: 0, unit: "", detail: String(e).slice(0, 140) });
  try { await browser.close(); } catch {}
}
console.log(lines.join("\n"));
process.exit(exit);
