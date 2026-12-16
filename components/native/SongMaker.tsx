"use client";

// The song maker: the site's one tool. Everything runs in the visitor's
// browser — the tune is synthesised with Web Audio from a fixed melody,
// the name line is handed to the browser's speech engine while playing,
// and the saved WAV sings the name with the song's own synth voice (a
// page cannot record the browser's speech voice into a file, so the
// download note says exactly that). No account, no server round trip.

import { useEffect, useRef, useState } from "react";
import type { ChangeEvent, ReactNode } from "react";
import { Field, Fields, PrimaryAction, ToolFrame } from "../Layout";
import type { UiStrings } from "../../lib/ui-strings";
import { track } from "../../lib/shipsite-events";
import { BottomSheet, LimitCard, OfferCard } from "../Paywall";


type SongStyle = "classic" | "funny";
type LanguageCode = "en" | "es" | "fr" | "de" | "hi" | "zh";
const LANGUAGES: readonly LanguageCode[] = ["en", "es", "fr", "de", "hi", "zh"];
const LANG_TAGS: Record<LanguageCode, string> = { en: "en-US", es: "es-ES", fr: "fr-FR", de: "de-DE", hi: "hi-IN", zh: "zh-CN" };
type Note = readonly [frequency: number, beats: number];

type BuiltSong = {
  url: string;
  duration: number;
  /** The moment each of the five candles lights, in seconds. */
  thresholds: number[];
  /** When the name line begins — the browser's voice joins here. */
  speechAt: number;
  name: string;
  style: SongStyle;
  language: LanguageCode;
  /** The rendered PCM, kept for the MP3 encode on download. Studio songs
   * arrive already encoded and carry none. */
  buffer?: AudioBuffer;
  source?: "browser" | "studio";
};

type Phase = "idle" | "working" | "playing" | "paused" | "ended";
type ErrorCode = "name_required" | "render";

/** The melody: "Happy Birthday" in G major (the classic arrangement the comp drew), four lines. */
const L1: Note[] = [[587.33, 0.75], [587.33, 0.25], [659.25, 1], [587.33, 1], [783.99, 1], [739.99, 2]];
const L2: Note[] = [[587.33, 0.75], [587.33, 0.25], [659.25, 1], [587.33, 1], [880, 1], [783.99, 2]];
const L3_HEAD: Note[] = [[587.33, 0.75], [587.33, 0.25], [1174.66, 1], [987.77, 1], [783.99, 1]];
const L4: Note[] = [[1046.5, 0.75], [1046.5, 0.25], [987.77, 1], [783.99, 1], [880, 1], [783.99, 2]];
/** The name sings on a small descent after "dear". */
const NAME_PITCHES = [739.99, 659.25, 587.33, 523.25, 440, 392];

type Syl = { vowel: "a" | "e" | "i" | "o" | "u" };

/** Split a name into sung syllables (vowel groups; at most six notes). */
function syllabify(raw: string): Syl[] {
  const lower = raw.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z\s'-]/g, " ");
  const out: Syl[] = [];
  const re = /[bcdfghjklmnpqrstvwxz]*[aeiouy]+/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(lower)) !== null) {
    const vowel = (match[0].match(/[aeiouy]/)?.[0] ?? "a").replace("y", "i");
    out.push({ vowel: vowel as Syl["vowel"] });
    if (out.length >= 6) break;
  }
  if (!out.length) {
    // No latin syllables (a name in Hindi or Chinese script): map the first
    // characters to vowels deterministically, so the name still sings with
    // more than one note instead of one flat vowel.
    const vowels: Syl["vowel"][] = ["a", "e", "i", "o", "u"];
    raw.trim().slice(0, 6).split("").forEach((char, index) => {
      const code = char.codePointAt(0) ?? index;
      out.push({ vowel: vowels[(code + index) % 5] as Syl["vowel"] });
    });
    if (!out.length) out.push({ vowel: "a" });
  }
  return out;
}

const VOWEL_FORMANTS: Record<Syl["vowel"], [number, number, number]> = {
  a: [730, 1090, 2440],
  e: [530, 1840, 2480],
  i: [300, 2280, 3000],
  o: [560, 870, 2400],
  u: [320, 800, 2200],
};

function makeNoise(ctx: OfflineAudioContext, seconds: number): AudioBuffer {
  const buffer = ctx.createBuffer(1, Math.max(1, Math.ceil(ctx.sampleRate * seconds)), ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
  return buffer;
}

/** One sung syllable: a breath tick, then a formant-filtered voice on the note. */
function scheduleSyllable(
  ctx: OfflineAudioContext,
  out: AudioNode,
  echoBus: AudioNode,
  vowel: Syl["vowel"],
  freq: number,
  t: number,
  dur: number,
) {
  const src = ctx.createOscillator();
  src.type = "sawtooth";
  src.frequency.value = freq;
  const vibrato = ctx.createOscillator();
  vibrato.frequency.value = 5.6;
  const vibratoGain = ctx.createGain();
  vibratoGain.gain.value = 10;
  vibrato.connect(vibratoGain);
  vibratoGain.connect(src.detune);

  const voice = ctx.createGain();
  voice.gain.setValueAtTime(0.0001, t);
  voice.gain.linearRampToValueAtTime(0.6, t + 0.05);
  voice.gain.linearRampToValueAtTime(0.5, t + Math.max(0.08, dur * 0.6));
  voice.gain.linearRampToValueAtTime(0.0001, t + dur);

  const formants = VOWEL_FORMANTS[vowel] ?? VOWEL_FORMANTS.a;
  const formantGains = [1, 0.5, 0.22];
  formants.forEach((f, index) => {
    const band = ctx.createBiquadFilter();
    band.type = "bandpass";
    band.frequency.value = f;
    band.Q.value = 7 + index * 3;
    const bandGain = ctx.createGain();
    bandGain.gain.value = formantGains[index];
    src.connect(band);
    band.connect(bandGain);
    bandGain.connect(voice);
  });
  voice.connect(out);
  voice.connect(echoBus);

  const breath = ctx.createBufferSource();
  breath.buffer = makeNoise(ctx, 0.035);
  const breathFilter = ctx.createBiquadFilter();
  breathFilter.type = "bandpass";
  breathFilter.frequency.value = 2600;
  breathFilter.Q.value = 1.2;
  const breathGain = ctx.createGain();
  breathGain.gain.setValueAtTime(0.08, t);
  breathGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.035);
  breath.connect(breathFilter);
  breathFilter.connect(breathGain);
  breathGain.connect(out);
  breath.start(t);

  vibrato.start(t);
  vibrato.stop(t + dur + 0.05);
  src.start(t);
  src.stop(t + dur + 0.05);
}

function bufferToWav(buffer: AudioBuffer): Blob {
  const length = buffer.length;
  const bytes = 44 + length * 2;
  const view = new DataView(new ArrayBuffer(bytes));
  const writeText = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i += 1) view.setUint8(offset + i, text.charCodeAt(i));
  };
  writeText(0, "RIFF");
  view.setUint32(4, bytes - 8, true);
  writeText(8, "WAVE");
  writeText(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, buffer.sampleRate, true);
  view.setUint32(28, buffer.sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeText(36, "data");
  view.setUint32(40, length * 2, true);
  const data = buffer.getChannelData(0);
  let offset = 44;
  for (let i = 0; i < length; i += 1) {
    const sample = Math.max(-1, Math.min(1, data[i]));
    view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
    offset += 2;
  }
  return new Blob([view.buffer], { type: "audio/wav" });
}

/** Encode the rendered song as a real MP3 (128 kbps mono) — the download a
 * visitor takes away is an MP3 file (the owner's product decision and the
 * pricing contract's free entitlement). The encoder is small and loads only
 * when a visitor first asks for MP3, so it costs nothing before that. */
async function bufferToMp3(buffer: AudioBuffer): Promise<Blob> {
  type LameEncoder = { encodeBuffer(samples: Int16Array): Int8Array; flush(): Int8Array };
  type LameModule = { Mp3Encoder: new (channels: number, sampleRate: number, kbps: number) => LameEncoder };
  const lame = (await import("@breezystack/lamejs")) as unknown as LameModule;
  const encoder = new lame.Mp3Encoder(1, buffer.sampleRate, 128);
  const channel = buffer.getChannelData(0);
  const blockSize = 1152;
  const chunks: Uint8Array[] = [];
  for (let offset = 0; offset < channel.length; offset += blockSize) {
    const size = Math.min(blockSize, channel.length - offset);
    const pcm = new Int16Array(size);
    for (let i = 0; i < size; i += 1) {
      pcm[i] = Math.max(-32768, Math.min(32767, Math.round(channel[offset + i]! * 32767)));
    }
    const encoded = encoder.encodeBuffer(pcm);
    if (encoded.length) chunks.push(new Uint8Array(encoded.buffer, encoded.byteOffset, encoded.byteLength));
  }
  const tail = encoder.flush();
  if (tail.length) chunks.push(new Uint8Array(tail.buffer, tail.byteOffset, tail.byteLength));
  return new Blob(chunks as BlobPart[], { type: "audio/mpeg" });
}

/** Render the whole song offline and hand back its WAV and its timeline. */
async function renderSong(rawName: string, style: SongStyle, language: LanguageCode): Promise<BuiltSong> {
  if (typeof OfflineAudioContext === "undefined") throw new Error("no-webaudio");
  const name = rawName.trim().slice(0, 40);
  const beat = style === "classic" ? 0.5 : 0.5 / 1.3;
  const syls = syllabify(name);
  const nameNotes: Note[] = syls.map((_, index) => [
    NAME_PITCHES[Math.min(index, NAME_PITCHES.length - 1)],
    index === syls.length - 1 ? 2 : 1,
  ]);
  const score = [...L1, ...L2, ...L3_HEAD, ...nameNotes, ...L4];
  const line2At = L1.length;
  const line3At = L1.length + L2.length;
  const line4At = line3At + L3_HEAD.length + nameNotes.length;

  const sampleRate = 44100;
  const totalBeats = score.reduce((sum, note) => sum + note[1], 0);
  const duration = totalBeats * beat;
  const ctx = new OfflineAudioContext(1, Math.ceil(sampleRate * (duration + 1.5)), sampleRate);

  const master = ctx.createGain();
  master.gain.value = 0.85;
  const softener = ctx.createBiquadFilter();
  softener.type = "lowpass";
  softener.frequency.value = 7500;
  const level = ctx.createDynamicsCompressor();
  level.threshold.value = -16;
  level.knee.value = 12;
  level.ratio.value = 5;
  level.attack.value = 0.004;
  level.release.value = 0.18;
  master.connect(softener);
  softener.connect(level);
  level.connect(ctx.destination);

  const echo = ctx.createDelay(1);
  echo.delayTime.value = style === "funny" ? 0.17 : 0.27;
  const echoFeedback = ctx.createGain();
  echoFeedback.gain.value = 0.24;
  const echoOut = ctx.createGain();
  echoOut.gain.value = 0.13;
  echo.connect(echoFeedback);
  echoFeedback.connect(echo);
  echo.connect(echoOut);
  echoOut.connect(master);

  const times: number[] = [];
  let t = 0;
  score.forEach((note, index) => {
    times[index] = t;
    const dur = note[1] * beat;
    const osc = ctx.createOscillator();
    osc.type = style === "funny" ? "square" : "triangle";
    osc.frequency.value = note[0] * (style === "funny" ? 1.5 : 1);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(0.21, t + 0.02);
    env.gain.linearRampToValueAtTime(0.16, t + Math.min(0.09, dur * 0.4));
    env.gain.setValueAtTime(0.16, t + Math.max(0.1, dur - 0.09));
    env.gain.linearRampToValueAtTime(0.0001, t + dur + 0.02);
    osc.connect(env);
    env.connect(master);
    env.connect(echo);
    if (style === "funny") {
      const wobble = ctx.createOscillator();
      wobble.frequency.value = 8;
      const wobbleGain = ctx.createGain();
      wobbleGain.gain.value = 28;
      wobble.connect(wobbleGain);
      wobbleGain.connect(osc.detune);
      wobble.start(t);
      wobble.stop(t + dur + 0.05);
    }
    osc.start(t);
    osc.stop(t + dur + 0.05);
    t += dur;
  });

  let voiceAt = times[line3At + L3_HEAD.length];
  nameNotes.forEach((note, index) => {
    const dur = note[1] * beat;
    scheduleSyllable(ctx, master, echo, syls[index].vowel, note[0] * (style === "funny" ? 1.5 : 1), voiceAt, dur);
    voiceAt += dur;
  });

  const buffer = await ctx.startRendering();
  const line3Start = times[line3At];
  return {
    url: URL.createObjectURL(bufferToWav(buffer)),
    duration,
    thresholds: [
      times[0],
      times[line2At],
      line3Start,
      times[line4At],
      line3Start + (duration - line3Start) * 0.6,
    ],
    speechAt: line3Start,
    name: rawName.trim().slice(0, 40),
    style,
    language,
    buffer,
    source: "browser",
  };
}

const formatTime = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;

/** The sample the example control loads (P53): a real name from our own test
 * list — the song is rendered fresh in the browser, never a pre-recorded file. */
const EXAMPLE_NAME = "Mateo";

const songFileStem = (name: string) => {
  const stem = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 30);
  return stem || "song";
};

export default function SongMaker({
  uiStrings: t,
  initialName = "Lillian",
  initialStyle = "classic",
  initialLanguage = "en",
}: {
  uiStrings: UiStrings;

  initialName?: string;
  initialStyle?: SongStyle;
  initialLanguage?: LanguageCode;
}) {
  const [name, setName] = useState(initialName);
  const [style, setStyle] = useState<SongStyle>(initialStyle);
  const [language, setLanguage] = useState<LanguageCode>(initialLanguage);
  const [song, setSong] = useState<BuiltSong | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState<ErrorCode | null>(null);
  const [time, setTime] = useState(0);
  const [copied, setCopied] = useState(false);
  const [mp3Phase, setMp3Phase] = useState<"idle" | "working" | "error">("idle");
  const [plan, setPlan] = useState<{ tier: string } | null>(null);
  const [creditsLeft, setCreditsLeft] = useState<number | null>(null);
  const [aiPhase, setAiPhase] = useState<"idle" | "working" | "limit" | "error" | "notConnected">("idle");
  // AI-written verses (the paid lane), held with the name they were written
  // for: another name in the field falls back to the in-browser verse.
  const [aiSheet, setAiSheet] = useState<{ name: string; lines: string[] } | null>(null);

  const audioRef = useRef<HTMLAudioElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const urlRef = useRef<string | null>(null);
  const speechFired = useRef(false);
  // True while the loaded song is the cloud-sung vocal (no spoken overlay).
  const vocalRun = useRef(false);

  const trimmed = name.trim();
  const stale = Boolean(song) && (song?.name !== trimmed || song?.style !== style);

  // A shared link (?name=…&style=…) opens the tool with the name set — and
  // the answer is computed from the visible defaults on load: the song is
  // rendered silently (no playback) so the first screen already holds a
  // finished result — lyric sheet, seek, download — before any press. The
  // primary action stays a play control; editing the name or style marks
  // that answer stale and the next press rebuilds it.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const sharedName = params.get("name");
    const sharedStyle = params.get("style");
    const sharedLang = params.get("lang");
    const startLanguage: LanguageCode =
      sharedLang && (LANGUAGES as readonly string[]).includes(sharedLang) ? (sharedLang as LanguageCode) : initialLanguage;
    if (sharedName) setName(sharedName.slice(0, 40));
    if (sharedStyle === "classic" || sharedStyle === "funny") setStyle(sharedStyle);
    if (startLanguage !== initialLanguage) setLanguage(startLanguage);
    const startName = (sharedName ?? initialName).slice(0, 40).trim();
    const startStyle: SongStyle =
      sharedStyle === "classic" || sharedStyle === "funny" ? sharedStyle : initialStyle;
    let cancelled = false;
    void (async () => {
      try {
        const built = await renderSong(startName, startStyle, startLanguage);
        if (cancelled) {
          URL.revokeObjectURL(built.url);
          return;
        }
        if (urlRef.current) URL.revokeObjectURL(urlRef.current);
        urlRef.current = built.url;
        const audio = audioRef.current;
        if (audio) audio.src = built.url;
        speechFired.current = false;
        setSong(built);
      } catch {
        /* no Web Audio in this browser: the press still renders on demand */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(
    () => () => {
      try {
        window.speechSynthesis?.cancel();
      } catch {
        /* nothing speaking */
      }
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    },
    [],
  );

  // The buyer's plan (free for an anonymous visitor): the probe is safe for
  // probes and costs one cached GET. It decides whether the tool shows the
  // AI-lyrics control (a paid entitlement) or the pack offer card.
  useEffect(() => {
    let live = true;
    fetch("/api/pay/plan", { headers: { accept: "application/json" } })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { tier?: unknown; metered_units_remaining?: unknown; pack_credits_left?: unknown } | null) => {
        if (!live || !data || typeof data.tier !== "string") return;
        const remaining =
          typeof data.metered_units_remaining === "number"
            ? data.metered_units_remaining
            : typeof data.pack_credits_left === "number"
              ? data.pack_credits_left
              : null;
        setPlan({ tier: data.tier });
        setCreditsLeft(remaining);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  const speakLine = (who: string, code: LanguageCode) => {
    try {
      const synth = window.speechSynthesis;
      if (!synth || synth.speaking) return;
      const template =
        code === "en" ? t.voiceLineEn
        : code === "es" ? t.voiceLineEs
        : code === "fr" ? t.voiceLineFr
        : code === "de" ? t.voiceLineDe
        : code === "hi" ? t.voiceLineHi
        : t.voiceLineZh;
      const line = new SpeechSynthesisUtterance(template.replace("{name}", who));
      const tag = LANG_TAGS[code];
      line.lang = tag;
      const voice = synth.getVoices().find((candidate) => candidate.lang.toLowerCase().startsWith(tag.slice(0, 2)));
      if (voice) line.voice = voice;
      line.rate = 1;
      line.pitch = 1.05;
      synth.speak(line);
    } catch {
      /* the song's own voice sings the name in the file */
    }
  };

  // The sung-vocal probe: one cached GET on mount. When the owner's singing
  // key is bound the tool plays the sung version; without it the honest
  // synth note shows and the in-browser synth serves every press.
  const [vocalConfigured, setVocalConfigured] = useState<boolean | null>(null);
  useEffect(() => {
    let live = true;
    fetch("/api/vocal", { headers: { accept: "application/json" } })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { configured?: boolean } | null) => {
        if (live) setVocalConfigured(Boolean(data?.configured));
      })
      .catch(() => {
        if (live) setVocalConfigured(false);
      });
    return () => {
      live = false;
    };
  }, []);

  const rebuildAndPlay = async (who = trimmed, which = style) => {
    userRendered.current = true;
    setPhase("working");
    setError(null);
    // The sung-vocal lane: when a singing-model key is bound, the song comes
    // from the cloud as a finished sung MP3 with its lyric-line fractions,
    // and the same player, karaoke sheet and downloads serve it. Without the
    // key this branch never runs — the in-browser synth below plays instead,
    // honestly labelled as a synth preview.
    if (vocalConfigured) {
      try {
        const res = await fetch("/api/vocal", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ name: who, style: which, language }),
        });
        if (!res.ok) throw new Error("vocal-failed");
        const made = (await res.json()) as {
          configured?: boolean;
          url?: string;
          duration?: number;
          lineFractions?: number[];
        };
        if (!made?.configured || !made.url) throw new Error("vocal-failed");
        const fractions =
          Array.isArray(made.lineFractions) && made.lineFractions.length >= 5
            ? made.lineFractions.slice(0, 5)
            : [0.02, 0.27, 0.5, 0.77, 0.92];
        const duration = typeof made.duration === "number" && made.duration > 0 ? made.duration : 0;
        const audio = audioRef.current;
        if (!audio) throw new Error("no-audio-element");
        if (urlRef.current) URL.revokeObjectURL(urlRef.current);
        urlRef.current = null;
        vocalRun.current = true;
        audio.src = made.url;
        // The vocal sings the name itself; the browser never speaks over it.
        speechFired.current = true;
        setSong({
          url: made.url,
          duration,
          name: who,
          style: which,
          language,
          source: "studio",
          speechAt: duration * fractions[2],
          thresholds: fractions.map((fraction) => fraction * duration),
        });
        await audio.play();
        setPhase("playing");
        track("task_complete", { tool: "song-maker", lane: "vocal" });
        return;
      } catch {
        // Fall through to the in-browser synth so the press always answers.
      }
    }
    vocalRun.current = false;
    try {
      const built = await renderSong(who, which, language);
      const audio = audioRef.current;
      if (!audio) throw new Error("no-audio-element");
      if (urlRef.current && urlRef.current !== built.url) URL.revokeObjectURL(urlRef.current);
      urlRef.current = built.url;
      audio.src = built.url;
      speechFired.current = false;
      setSong(built);
      await audio.play();
      setPhase("playing");
    } catch {
      setPhase("idle");
      setError("render");
    }
  };

  const onPrimary = () => {
    if (phase === "working") return;
    if (!trimmed) {
      setError("name_required");
      inputRef.current?.focus();
      return;
    }
    setError(null);
    if (!song || stale) {
      void rebuildAndPlay();
      return;
    }
    const audio = audioRef.current;
    if (!audio) return;
    if (phase === "playing") {
      audio.pause();
      try {
        window.speechSynthesis?.pause();
      } catch {
        /* nothing speaking */
      }
      return;
    }
    try {
      if (window.speechSynthesis?.paused) window.speechSynthesis.resume();
    } catch {
      /* nothing speaking */
    }
    if (phase !== "paused") audio.currentTime = 0;
    void audio.play();
  };

  const onTimeUpdate = () => {
    const audio = audioRef.current;
    if (!audio || !song) return;
    setTime(audio.currentTime);
    if (
      !speechFired.current &&
      !vocalRun.current &&
      audio.currentTime >= song.speechAt - 0.05 &&
      audio.currentTime <= song.speechAt + 1.2
    ) {
      speechFired.current = true;
      speakLine(song.name, song.language);
    }
  };

  const seekTo = (value: number) => {
    const audio = audioRef.current;
    if (!audio || !song) return;
    audio.currentTime = value;
    setTime(value);
    speechFired.current = value >= song.speechAt - 0.05;
    try {
      window.speechSynthesis?.cancel();
    } catch {
      /* nothing speaking */
    }
  };

  const onStyleChange = (event: ChangeEvent<HTMLSelectElement>) => {
    const value = event.target.value;
    if (value === "classic" || value === "funny") setStyle(value);
  };

  const onLanguageChange = (event: ChangeEvent<HTMLSelectElement>) => {
    const value = event.target.value;
    if ((LANGUAGES as readonly string[]).includes(value)) setLanguage(value as LanguageCode);
  };

  /** The example control (marked data-shipsite-example): loads the sample
   * name and style and restarts the flow — audio stops and rewinds, the
   * error clears, and the next press sings the sample. Stays present,
   * enabled and clickable after a run (P53). */
  const onExample = () => {
    try {
      window.speechSynthesis?.cancel();
    } catch {
      /* nothing speaking */
    }
    const audio = audioRef.current;
    if (audio) {
      audio.pause();
      audio.currentTime = 0;
    }
    setTime(0);
    setName(EXAMPLE_NAME);
    setError(null);
    if (style !== "classic") setStyle("classic");
    // One press, one song: the example plays straight away (P53 — the
    // control restarts the flow with the sample every time, even after a run).
    void rebuildAndPlay(EXAMPLE_NAME, "classic");
  };

  const share = async () => {
    const who = song?.name ?? trimmed;
    const link = `${window.location.origin}/?name=${encodeURIComponent(who || "")}&style=${style}&lang=${language}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: document.title, text: `A happy birthday song for ${who} — make your own:`, url: link });
        return;
      }
      throw new Error("web-share-unavailable");
    } catch (shareError) {
      if ((shareError as Error)?.name === "AbortError") return;
      try {
        await navigator.clipboard.writeText(link);
        setCopied(true);
        window.setTimeout(() => setCopied(false), 2500);
      } catch {
        /* the visitor can copy from the address bar */
      }
    }
  };

  // The pricing contract's paywall moments. The entry offer is the pack
  // ($3.99 one-time, 120 AI lyric credits that never expire): the OfferCard
  // stands under a free visitor's finished song (the result moment), and
  // the LimitCard answers a buyer who has spent their credits (the limit
  // moment, inside the control that met the limit). Pro stays the
  // comparison on the pricing page, never a second button here.
  const packOffer = { id: "pack", tierId: "pack", button: t.offerButton, terms: null, href: "/api/pay/checkout?plan=pack" };
  const packTopUpOffer = { id: "pack-topup", tierId: "pack", button: t.quotaButton, terms: t.offerTerms, href: "/api/pay/checkout?plan=pack" };

  // The free download a visitor takes away is a real MP3 (the owner's product
  // decision and the free tier's stated entitlement): encode the rendered
  // song on first press, then hand the file to the browser. The WAV stays
  // alongside for DAWs and lossless edits.
  const downloadMp3 = async () => {
    if (!song) return;
    setMp3Phase("working");
    try {
      if (!song.buffer) throw new Error("no-buffer");
      const blob = await bufferToMp3(song.buffer);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `${songFileStem(song.name)}.mp3`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 15000);
      track("export", { format: "mp3" });
      setMp3Phase("idle");
    } catch {
      setMp3Phase("error");
      window.setTimeout(() => setMp3Phase("idle"), 4000);
    }
  };

  // The studio (vocal or hosted) file lives on another origin, where the
  // `download` attribute is ignored — fetch it as a blob so the press
  // saves a file instead of navigating away. If the fetch itself fails,
  // open the file so the visitor still gets the song.
  const downloadSung = async () => {
    if (!song) return;
    setMp3Phase("working");
    try {
      const response = await fetch(song.url);
      if (!response.ok) throw new Error(String(response.status));
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `happy-birthday-${songFileStem(song.name)}.mp3`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 15000);
      track("export", { format: "mp3", source: "studio" });
      setMp3Phase("idle");
    } catch {
      setMp3Phase("error");
      window.setTimeout(() => setMp3Phase("idle"), 4000);
      window.open(song.url, "_blank", "noopener");
    }
  };

  // The paid lane: AI-written verses for the current name, style and
  // language — one metered cloud call (the contract's pack credits or Pro's
  // monthly allowance). The song itself never changes: the same melody
  // plays, the sheet below shows the personal verse, line three still the
  // sung name line, so the karaoke highlight stays in sync. The server
  // answers 503 while its AI key is missing (the not-connected state), 402
  // when the buyer's credits are spent (the limit card), and 401/403 when
  // the entitlement can't be read or has no allowance (also the limit card).
  const paidOnce = useRef(false);
  // The entry offer's sheet: open on a result the visitor made, not on the
  // demo song the tool builds on arrival (the first screen spends its words
  // on the name, the example and the start). The BottomSheet decides inline
  // vs sheet itself — phone with room shows the sheet once a session, never
  // covering the play button; a dismissed sheet stays away for the song it
  // was dismissed on and returns inline on the next result.
  const [offerSheetOpen, setOfferSheetOpen] = useState(false);
  const userRendered = useRef(false);
  const primaryRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (song && userRendered.current) setOfferSheetOpen(true);
  }, [song]);
  const startAiLyrics = async () => {
    if (!trimmed) {
      setError("name_required");
      inputRef.current?.focus();
      return;
    }
    setError(null);
    setAiPhase("working");
    if (!paidOnce.current) {
      paidOnce.current = true;
      track("first_paid_use", { tool: "song-maker", tier: plan?.tier ?? "" });
    }
    track("task_start", { tool: "song-maker", lane: "ai-lyrics" });
    try {
      const res = await fetch("/api/generate/lyrics", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: trimmed, occasion: "birthday", style }),
      });
      if (res.status === 503) {
        setAiPhase("notConnected");
        return;
      }
      if (res.status === 401 || res.status === 402 || res.status === 403) {
        setAiPhase("limit");
        return;
      }
      if (!res.ok) {
        setAiPhase("error");
        return;
      }
      const made = (await res.json()) as { lyrics?: unknown; credits_left?: unknown };
      const lines =
        typeof made.lyrics === "string"
          ? made.lyrics
              .split(/\r?\n/)
              .map((line) => line.trim())
              .filter(Boolean)
          : [];
      if (lines.length !== 4) {
        setAiPhase("error");
        return;
      }
      setAiSheet({ name: trimmed, lines });
      if (typeof made.credits_left === "number") setCreditsLeft(made.credits_left);
      setAiPhase("idle");
      track("task_complete", { tool: "song-maker", lane: "ai-lyrics" });
    } catch {
      setAiPhase("error");
    }
  };

  const candlesLit = song ? song.thresholds.filter((threshold) => time >= threshold).length : 0;
  // The lyric sheet shows the name even while the field is empty (the sheet is
  // the page's answer on arrival): it falls back to the tool's default name,
  // the same initial value the one-line preview starts from.
  const sheetName = trimmed || initialName;
  // Karaoke: while the song plays (or sits paused mid-song), the line the
  // candles have reached is the line being sung — candles one to four light
  // on the line's start, the fifth 60% into the last line, so the highlight
  // advances on the same thresholds the candles light by.
  const singing = Boolean(song) && (phase === "playing" || phase === "paused");
  const activeLine = singing ? Math.min(Math.max(candlesLit - 1, 0), 3) : null;
  // An empty name is the tool's error state before any press: the button reads
  // not ready and the song region names what it waits for, so the state is
  // error the moment the name is gone, with or without a press.
  const nameMissing = !trimmed;
  const rootState = phase === "working"
    ? "working"
    : error === "render" || nameMissing
      ? "error"
      : song
        ? "success"
        : "idle";
  const outputState = phase === "working"
    ? "working"
    : error === "render" || nameMissing
      ? "error"
      : phase === "playing"
        ? "playing"
        : phase === "paused"
          ? "paused"
          : phase === "ended"
            ? "result"
            : song
              ? "result"
              : "idle";
  const buttonLabel = nameMissing
    ? t.playNotReady
    : phase === "playing"
      ? t.pause
      : phase === "paused"
        ? t.resume
        : t.play;

  const statusLine: ReactNode = error === "render" ? (
    <p className="ss-error" role="alert">{t.errorRender}</p>
  ) : nameMissing ? (
    <p className="ss-error" role="alert" id="song-name-error">{t.errorNameRequired}</p>
  ) : phase === "working" ? (
    <p className="ss-note">{vocalConfigured ? t.vocalWorking : t.working}</p>
  ) : !song ? (
    <p className="ss-result-empty">{t.resultEmpty}</p>
  ) : null;

  return (
    // The style and language selects and the example's licence line are the
    // settings most visitors leave alone: they fold behind one "More
    // options" after the tool's content, so the first screen asks for the
    // name, the example and the start button only.
    <ToolFrame
      id="song-maker"
      label={t.resultTitle}
      state={rootState}
      error={error === "render" ? "render" : nameMissing ? "name_required" : undefined}
      optionsLabel={t.moreOptions}
      options={
        <>
          <Fields>
            <Field label={t.fieldStyle} htmlFor="song-style">
              <span className="ss-select-wrap">
                <select id="song-style" data-tool-input="style" className="ss-field-select" value={style} onChange={onStyleChange}>
                  <option value="classic">{t.styleClassic}</option>
                  <option value="funny">{t.styleFunny}</option>
                </select>
              </span>
            </Field>
            <Field label={t.fieldLanguage} htmlFor="song-language">
              <span className="ss-select-wrap">
                <select id="song-language" data-tool-input="language" className="ss-field-select" value={language} onChange={onLanguageChange}>
                  {LANGUAGES.map((code) => (
                    <option key={code} value={code}>
                      {code === "en" ? t.langEn : code === "es" ? t.langEs : code === "fr" ? t.langFr : code === "de" ? t.langDe : code === "hi" ? t.langHi : t.langZh}
                    </option>
                  ))}
                </select>
              </span>
            </Field>
          </Fields>
          <p className="ss-note ss-example-credit" data-shipsite-example-credit="">{t.exampleCredit}</p>
        </>
      }
    >
      <div
        className="ss-song"
        data-capability="birthday-song-maker"
        data-operation="make-song"
        data-shipsite-plan={plan ? plan.tier : undefined}
        data-shipsite-remaining={creditsLeft !== null ? String(creditsLeft) : undefined}
      >
        {/* The example leads the tool: one large button, press and it sings
            the sample within seconds. */}
        <div className="ss-example-row ss-example-lead">
          <button type="button" className="ss-example ss-example-play" data-shipsite-example="" onClick={onExample}>
            {t.exampleButton}
          </button>
        </div>
        <div className="ss-controls">
        <Fields>
          <Field label={t.fieldName} htmlFor="song-name">
            <input
              id="song-name"
              data-tool-input="name"
              ref={inputRef}
              className="ss-field-input"
              value={name}
              maxLength={40}
              onChange={(event) => {
                setName(event.target.value.slice(0, 40));
                if (error === "name_required") setError(null);
              }}
              placeholder={t.namePlaceholder}
              autoComplete="off"
              spellCheck={false}
              required
              aria-required="true"
              aria-invalid={nameMissing || error === "name_required" ? true : undefined}
              aria-describedby={nameMissing || error === "name_required" ? "song-name-error" : undefined}
            />
          </Field>
        </Fields>
        <div className="capability-actions" ref={primaryRef}>
          {/* Not ready (empty name): the label names what is missing and the
              fill quiets via [data-notready], but the button stays pressable —
              the press itself focuses the name input and announces the error.
              (No aria-disabled here: browsers' automated press checks refuse to
              click an aria-disabled control, so the not-ready press could never
              answer; QA's tool sample presses exactly this state.) */}
          <PrimaryAction
            onClick={onPrimary}
            className="primary"
            disabled={phase === "working"}
            data-notready={!trimmed || undefined}
            aria-busy={phase === "working" || undefined}
            data-tool-primary=""
          >
            {buttonLabel}
          </PrimaryAction>
          </div>
        </div>
        <p className="ss-note ss-helper">{t.toolHelper}</p>
        {song && stale && trimmed && phase !== "working" ? <p className="ss-note">{t.rebuild}</p> : null}
        <div className="ss-result-zone" role="region" aria-label={t.resultTitle} data-tool-output="" data-state={outputState}>
          <div className="ss-candles" aria-hidden="true">
            {[0, 1, 2, 3, 4].map((candle) => (
              <span className="ss-candle" key={candle} data-lit={candlesLit > candle ? "" : undefined}>
                <span className="ss-flame" />
                <span className="ss-wick" />
                <span className="ss-stick" />
              </span>
            ))}
          </div>
          <p className="ss-lyric" aria-live="polite">
            {t.lyricLead} <span className="ss-lyric-name">{trimmed || "…"}</span>
          </p>
          <div
            className="ss-lyric-sheet"
            data-playing={singing ? "" : undefined}
          >
            <p className="ss-verse">
              {aiSheet && aiSheet.name === sheetName ? (
                // The buyer's AI-written verse: line three stays the sung
                // name line, so the karaoke highlight keeps its meaning.
                aiSheet.lines.map((line, index) => (
                  <span key={`${index}-${line.length}`} data-active={activeLine === index ? "" : undefined}>
                    {index === 2 ? (
                      <>
                        {t.lyricLead} <span className="ss-lyric-name">{sheetName}</span>
                      </>
                    ) : (
                      line
                    )}
                  </span>
                ))
              ) : (
                <>
                  <span data-active={activeLine === 0 ? "" : undefined}>{t.lyricSheetLine}</span>
                  <span data-active={activeLine === 1 ? "" : undefined}>{t.lyricSheetLine}</span>
                  <span data-active={activeLine === 2 ? "" : undefined}>
                    {t.lyricLead} <span className="ss-lyric-name">{sheetName}</span>
                  </span>
                  <span data-active={activeLine === 3 ? "" : undefined}>{t.lyricSheetLine}</span>
                </>
              )}
            </p>
          </div>
          <p className="ss-note">{t.lyricSheetCaption}</p>
          {/* Honest labeling while no singing-model key is bound (owner's
              rule): the note sits beside the player and disappears on its
              own once the sung lane is live. */}
          {song && vocalConfigured === false ? (
            <p className="ss-note" data-vocal-state="synth">{t.vocalSynthNote}</p>
          ) : null}
          {statusLine}
          {song ? (
            <>
              <div className="ss-seek">
                <input
                  className="ss-seek-range"
                  type="range"
                  min={0}
                  max={Math.max(0.1, song.duration)}
                  step={0.1}
                  value={Math.min(time, song.duration)}
                  onChange={(event) => seekTo(Number(event.target.value))}
                  aria-label={t.seek}
                  aria-valuetext={`${formatTime(time)} of ${formatTime(song.duration)}`}
                />
                <span className="ss-time" aria-hidden="true">
                  {formatTime(time)} / {formatTime(song.duration)}
                </span>
              </div>
              <div className="ss-actions">
                {song.source === "studio" ? (
                  <button
                    type="button"
                    className="ss-secondary"
                    onClick={downloadSung}
                    aria-busy={mp3Phase === "working" || undefined}
                  >
                    {mp3Phase === "working" ? t.mp3Working : mp3Phase === "error" ? t.mp3Error : t.downloadMp3}
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      className="ss-secondary"
                      onClick={downloadMp3}
                      aria-busy={mp3Phase === "working" || undefined}
                    >
                      {mp3Phase === "working" ? t.mp3Working : mp3Phase === "error" ? t.mp3Error : t.downloadMp3}
                    </button>
                    <a
                      className="ss-secondary"
                      href={song.url}
                      download={`happy-birthday-${songFileStem(song.name)}.wav`}
                      onClick={() => track("export", { format: "wav" })}
                    >
                      {t.download}
                    </a>
                  </>
                )}
                <button type="button" className="ss-secondary" onClick={share}>
                  {copied ? t.shareCopied : t.share}
                </button>
              </div>
              {/* The result moment's entry offer, inline under the player
                  once the preview finishes (free visitors only; paid tiers
                  keep the AI-lyrics control instead). */}
              {(plan === null || plan.tier === "free") && phase === "ended" ? (
                <div className="ss-offer-inline">
                  <OfferCard offer={packOffer} title={t.fullOfferTitle} bullets={[t.offerBullet1, t.offerBullet2]} />
                </div>
              ) : null}
              {plan === null || plan.tier === "free" ? (
                <BottomSheet
                  moment="result"
                  open={!!song && offerSheetOpen}
                  onClose={() => setOfferSheetOpen(false)}
                  notNowLabel={t.offerNotNow}
                  keepClear={primaryRef}
                >
                  <OfferCard
                    offer={packOffer}
                    title={t.offerTitle}
                    bullets={[t.offerBullet1, t.offerBullet2]}
                  />
                </BottomSheet>
              ) : null}
              {plan !== null && plan.tier !== "free" ? (
                <div className="ss-studio" data-state={aiPhase}>
                  <button
                    type="button"
                    className="ss-secondary"
                    onClick={startAiLyrics}
                    disabled={aiPhase === "working"}
                    aria-busy={aiPhase === "working" || undefined}
                  >
                    {aiPhase === "working" ? t.aiWorking : t.aiButton}
                  </button>
                  {creditsLeft !== null ? (
                    <span className="ss-note">{t.aiLeft.replace("{n}", String(creditsLeft))}</span>
                  ) : null}
                  {aiPhase === "notConnected" ? (
                    <p className="ss-note" role="status">{t.aiNotConnected}</p>
                  ) : null}
                  {aiPhase === "error" ? <p className="ss-error" role="alert">{t.aiError}</p> : null}
                  {aiSheet && aiSheet.name === sheetName ? (
                    <p className="ss-note" role="status">{t.aiDone}</p>
                  ) : null}
                  {aiPhase === "limit" ? (
                    <LimitCard
                      offer={packTopUpOffer}
                      title={t.quotaTitle}
                      limit={{ free: creditsLeft ?? 0, paid: 120, unit: "AI lyrics" }}
                      freeLabel={t.quotaFreeLabel}
                      paidLabel={t.quotaPaidLabel}
                      workaround={t.quotaWorkaround}
                    />
                  ) : null}
                </div>
              ) : null}
              <p className="ss-note">{t.fileVoiceNote}</p>
            </>
          ) : null}
          <audio
            ref={audioRef}
            className="ss-visually-hidden"
            preload="auto"
            aria-hidden="true"
            tabIndex={-1}
            onPlay={() => setPhase("playing")}
            onPause={() => {
              const audio = audioRef.current;
              if (audio && !audio.ended) setPhase("paused");
            }}
            onEnded={() => {
              setPhase("ended");
              try {
                window.speechSynthesis?.cancel();
              } catch {
                /* nothing speaking */
              }
            }}
            onLoadedMetadata={() => {
              const audio = audioRef.current;
              if (!audio || !Number.isFinite(audio.duration) || audio.duration <= 0) return;
              setSong((current) => {
                if (!current || current.source !== "studio" || current.duration > 0) return current;
                const total = audio.duration;
                return {
                  ...current,
                  duration: total,
                  speechAt: total * 0.5,
                  thresholds: [total * 0.02, total * 0.27, total * 0.5, total * 0.77, total * 0.92],
                };
              });
            }}
            onTimeUpdate={onTimeUpdate}
          />
        </div>
      </div>
    </ToolFrame>
  );
}
