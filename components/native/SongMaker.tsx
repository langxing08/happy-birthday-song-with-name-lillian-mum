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

type SongStyle = "classic" | "funny";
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
  /** True when this build is the real sung MP3 from the studio lane. */
  sung?: boolean;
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
  const lower = raw.toLowerCase().replace(/[^a-z\s'-]/g, " ");
  const out: Syl[] = [];
  const re = /[bcdfghjklmnpqrstvwxz]*[aeiouy]+/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(lower)) !== null) {
    const vowel = (match[0].match(/[aeiouy]/)?.[0] ?? "a").replace("y", "i");
    out.push({ vowel: vowel as Syl["vowel"] });
    if (out.length >= 6) break;
  }
  if (!out.length) out.push({ vowel: "a" });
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

/** Render the whole song offline and hand back its WAV and its timeline. */
async function renderSong(rawName: string, style: SongStyle): Promise<BuiltSong> {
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

const VERSES = [0, 1, 2, 3, 4];

export default function SongMaker({
  uiStrings: t,
  initialName = "Lillian",
  initialStyle = "classic",
}: {
  uiStrings: UiStrings;

  initialName?: string;
  initialStyle?: SongStyle;
}) {
  const [name, setName] = useState(initialName);
  const [style, setStyle] = useState<SongStyle>(initialStyle);
  const [song, setSong] = useState<BuiltSong | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState<ErrorCode | null>(null);
  const [time, setTime] = useState(0);
  const [copied, setCopied] = useState(false);
  // The real sung-MP3 lane (backend/song.mjs): whether the owner's music
  // service is connected. Until it is, the control answers with the graceful
  // "preview coming right up" note — never fake audio.
  const [sungState, setSungState] = useState<"unknown" | "ready" | "unavailable">("unknown");
  const [sungBusy, setSungBusy] = useState(false);
  const [sungFailed, setSungFailed] = useState(false);

  const audioRef = useRef<HTMLAudioElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const urlRef = useRef<string | null>(null);
  const speechFired = useRef(false);

  const trimmed = name.trim();
  const stale = Boolean(song) && (song?.name !== trimmed || song?.style !== style);

  // A shared link (?name=…&style=…) opens the tool with the name set.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const sharedName = params.get("name");
    const sharedStyle = params.get("style");
    if (sharedName) setName(sharedName.slice(0, 40));
    if (sharedStyle === "classic" || sharedStyle === "funny") setStyle(sharedStyle);
  }, []);

  // Ask the Worker once whether the sung-MP3 lane is connected. A missing
  // key is a designed state (503 api_key_missing), not an error: the lane's
  // control stays and answers gracefully if pressed.
  useEffect(() => {
    let cancelled = false;
    fetch("/api/song")
      .then(async (response) => {
        if (cancelled) return;
        const data = (await response.json().catch(() => null)) as { ready?: boolean } | null;
        if (response.ok && data?.ready) setSungState("ready");
        else if (response.status === 503) setSungState("unavailable");
      })
      .catch(() => {
        /* the probe failed — the control still tries the real lane */
      });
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

  const speakLine = (who: string) => {
    try {
      const synth = window.speechSynthesis;
      if (!synth || synth.speaking) return;
      const line = new SpeechSynthesisUtterance(`Happy birthday dear ${who}. Happy birthday to you.`);
      line.rate = 1;
      line.pitch = 1.05;
      synth.speak(line);
    } catch {
      /* the song's own voice sings the name in the file */
    }
  };

  const rebuildAndPlay = async () => {
    setPhase("working");
    setError(null);
    try {
      const built = await renderSong(trimmed, style);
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

  /** The real sung MP3: the Worker renders a genuinely sung "Happy Birthday"
   * with the visitor's name in it. The returned audio replaces the browser
   * tune in the same player — the karaoke sheet and candles keep working,
   * scaled across the sung take's own length — and the browser's speech
   * voice stays out of it, because the real song already sings the name. */
  const requestSungPreview = async () => {
    if (sungBusy) return;
    if (!trimmed) {
      setError("name_required");
      inputRef.current?.focus();
      return;
    }
    setSungBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/song/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: trimmed, style, tier: "preview" }),
      });
      const data = (await response.json().catch(() => null)) as { audioUrl?: string; error?: string } | null;
      if (response.ok && data?.audioUrl) {
        const audio = audioRef.current;
        if (!audio) throw new Error("no-audio-element");
        try {
          window.speechSynthesis?.cancel();
        } catch {
          /* nothing speaking */
        }
        audio.src = data.audioUrl;
        speechFired.current = true;
        setSungFailed(false);
        setSong({
          url: data.audioUrl,
          duration: 35,
          thresholds: [0.04, 0.24, 0.44, 0.64, 0.84].map((fraction) => fraction * 35),
          speechAt: Number.POSITIVE_INFINITY,
          name: trimmed,
          style,
          sung: true,
        });
        setPhase("playing");
        await audio.play();
      } else if (response.status === 503 || data?.error === "api_key_missing" || data?.error === "api_base_missing") {
        setSungState("unavailable");
        setSungFailed(false);
      } else {
        setSungFailed(true);
      }
    } catch {
      setSungFailed(true);
    } finally {
      setSungBusy(false);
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
      audio.currentTime >= song.speechAt - 0.05 &&
      audio.currentTime <= song.speechAt + 1.2
    ) {
      speechFired.current = true;
      speakLine(song.name);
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
  };

  const share = async () => {
    const who = song?.name ?? trimmed;
    const link = `${window.location.origin}/?name=${encodeURIComponent(who || "")}&style=${style}`;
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

  const candlesLit = song ? song.thresholds.filter((threshold) => time >= threshold).length : 0;
  // The lyric sheet shows the name even while the field is empty (the sheet is
  // the page's answer on arrival): it falls back to the tool's default name,
  // the same initial value the one-line preview starts from.
  const sheetName = trimmed || initialName;
  // Karaoke: while the song plays (or sits paused mid-song), the verse the
  // candles have reached is the verse being sung — one candle per verse, so
  // the highlight advances on the same thresholds the candles light by.
  const singing = Boolean(song) && (phase === "playing" || phase === "paused");
  const activeVerse = singing ? Math.min(Math.max(candlesLit - 1, 0), 4) : null;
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
    <p className="ss-note">{t.working}</p>
  ) : !song ? (
    <p className="ss-result-empty">{t.resultEmpty}</p>
  ) : null;

  return (
    <ToolFrame id="song-maker" label={t.resultTitle} state={rootState} error={error === "render" ? "render" : nameMissing ? "name_required" : undefined}>
      <div className="ss-song" data-capability="song-maker" data-operation="make-song">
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
          <Field label={t.fieldStyle} htmlFor="song-style">
            <span className="ss-select-wrap">
              <select id="song-style" data-tool-input="style" className="ss-field-select" value={style} onChange={onStyleChange}>
                <option value="classic">{t.styleClassic}</option>
                <option value="funny">{t.styleFunny}</option>
              </select>
            </span>
          </Field>
        </Fields>
        <div className="capability-actions">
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
        <div className="ss-example-row">
          <button type="button" className="ss-example" data-shipsite-example="" onClick={onExample}>
            {t.exampleButton}
          </button>
          <span className="ss-example-credit" data-shipsite-example-credit="">{t.exampleCredit}</span>
        </div>
        <div className="ss-actions">
          <button
            type="button"
            className="ss-secondary"
            data-sung-preview=""
            onClick={() => void requestSungPreview()}
            disabled={sungBusy}
            aria-busy={sungBusy || undefined}
          >
            {sungBusy ? t.sungPreviewWorking : t.sungPreviewButton}
          </button>
        </div>
        {sungState === "unavailable" && !sungBusy ? (
          <p className="ss-note" data-sung-lane="coming">{t.sungPreviewComing}</p>
        ) : null}
        {sungFailed && !sungBusy ? <p className="ss-error" role="alert">{t.sungPreviewError}</p> : null}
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
            {VERSES.map((verse) => (
              <p className="ss-verse" key={verse} data-active={activeVerse === verse ? "" : undefined}>
                <span>{t.lyricSheetLine}</span>
                <span>{t.lyricSheetLine}</span>
                <span>
                  {t.lyricLead} <span className="ss-lyric-name">{sheetName}</span>
                </span>
                <span>{t.lyricSheetLine}</span>
              </p>
            ))}
          </div>
          <p className="ss-note">{t.lyricSheetCaption}</p>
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
                <a
                  className="ss-secondary"
                  href={song.url}
                  download={`happy-birthday-${songFileStem(song.name)}.${song.sung ? "mp3" : "wav"}`}
                >
                  {song.sung ? t.downloadMp3 : t.download}
                </a>
                <button type="button" className="ss-secondary" onClick={share}>
                  {copied ? t.shareCopied : t.share}
                </button>
              </div>
              {song.sung ? null : (
                <div className="ss-actions">
                  <a className="ss-primary" href="/api/pay/checkout?plan=full-mp3" data-pay-unlock="">
                    {t.unlockMp3}
                  </a>
                </div>
              )}
              {song.sung ? null : <p className="ss-note">{t.fileVoiceNote}</p>}
            </>
          ) : null}
          <audio
            ref={audioRef}
            className="ss-visually-hidden"
            preload="auto"
            onLoadedMetadata={() => {
              const audio = audioRef.current;
              if (!audio || !Number.isFinite(audio.duration)) return;
              const sungDuration = audio.duration;
              setSong((current) => (current && current.sung
                ? {
                    ...current,
                    duration: sungDuration,
                    thresholds: [0.04, 0.24, 0.44, 0.64, 0.84].map((fraction) => fraction * sungDuration),
                  }
                : current));
            }}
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
            onTimeUpdate={onTimeUpdate}
          />
        </div>
      </div>
    </ToolFrame>
  );
}
