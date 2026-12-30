// The browser birthday-song engine: melody tables, formant name
// synthesis, the WAV/MP3 encoders, eight style treatments and the
// full-song arrangement. Pure functions - no React, no fetches. The maker
// and every song page consume it; every word a visitor reads stays in
// lib/ui-strings.ts.

export type SongStyle = "classic" | "funny" | "rock" | "pop" | "edm" | "lullaby" | "jazz" | "acoustic";
export const STYLES: readonly SongStyle[] = ["classic", "funny", "rock", "pop", "edm", "lullaby", "jazz", "acoustic"];
export function asStyle(raw: unknown): SongStyle {
  const value = String(raw ?? "");
  return (STYLES as readonly string[]).includes(value) ? (value as SongStyle) : "classic";
}

export type LanguageCode = "en" | "es" | "fr" | "de" | "hi" | "zh";
const LANGUAGES: readonly LanguageCode[] = ["en", "es", "fr", "de", "hi", "zh"];
const LANG_TAGS: Record<LanguageCode, string> = { en: "en-US", es: "es-ES", fr: "fr-FR", de: "de-DE", hi: "hi-IN", zh: "zh-CN" };
type Note = readonly [frequency: number, beats: number];

type BuiltSong = {
  url: string;
  duration: number;
  /** The full length the player shows: the sung part plus the ring-out. */
  totalDuration: number;
  /** When each of the five lines begins, in seconds. */
  thresholds: number[];
  /** When the name line begins — the voice joins here. */
  speechAt: number;
  name: string;
  style: SongStyle;
  language: LanguageCode;
  /** The rendered PCM, kept for the MP3 encode on download. */
  buffer?: AudioBuffer;
  source?: "browser";
  /** The sung lines of a full song, in order — the sheet renders these. */
  lyricLines?: string[];
};

type Phase = "idle" | "working" | "playing" | "paused" | "ended";
type ErrorCode = "name_required" | "render";

/** The melody: "Happy Birthday" in G major, four lines. */
const L1: Note[] = [[587.33, 0.75], [587.33, 0.25], [659.25, 1], [587.33, 1], [783.99, 1], [739.99, 2]];
const L2: Note[] = [[587.33, 0.75], [587.33, 0.25], [659.25, 1], [587.33, 1], [880, 1], [783.99, 2]];
const L3_HEAD: Note[] = [[587.33, 0.75], [587.33, 0.25], [1174.66, 1], [987.77, 1], [783.99, 1]];
const L4: Note[] = [[1046.5, 0.75], [1046.5, 0.25], [987.77, 1], [783.99, 1], [880, 1], [783.99, 2]];
/** The name sings on a small descent after "dear". */
const NAME_PITCHES = [739.99, 659.25, 587.33, 523.25, 440, 392];
/** A gentle descent the feeling line recites over. */
const FEELING_PITCHES = [523.25, 587.33, 659.25, 587.33, 523.25, 440, 392];

/** One style treatment: everything that makes the eight styles sound apart. */
type StylePreset = {
  beat: number;
  osc: OscillatorType;
  pitch: number;
  /** [detune cents, rate Hz] — the comedy wobble. */
  wobble?: [number, number];
  /** Waveshaper drive for the lead bus (0 = clean). */
  drive?: number;
  /** A bass layer under every note. */
  sub?: { osc: OscillatorType; gain: number; ratio: number };
  /** A soft kick on every Nth beat (undefined = none). */
  kickEvery?: number;
  hat?: boolean;
  /** Offbeat notes lean late by this fraction of a beat. */
  swing?: number;
  /** Pluck: how much faster a note decays (1 = sustained). */
  pluck?: number;
  echoTime: number;
  echoFeedback: number;
  /** The name's voice transposes with the style too. */
  voicePitch: number;
};

export const STYLE_PRESETS: Record<SongStyle, StylePreset> = {
  classic: { beat: 0.5, osc: "triangle", pitch: 1, sub: { osc: "triangle", gain: 0.11, ratio: 0.5 }, echoTime: 0.27, echoFeedback: 0.24, voicePitch: 1 },
  funny: { beat: 0.44, osc: "square", pitch: 1.5, wobble: [28, 8], sub: { osc: "square", gain: 0.08, ratio: 0.5 }, echoTime: 0.17, echoFeedback: 0.24, voicePitch: 1.5 },
  rock: { beat: 0.44, osc: "sawtooth", pitch: 1, drive: 42, sub: { osc: "square", gain: 0.17, ratio: 0.5 }, kickEvery: 1, hat: true, echoTime: 0.12, echoFeedback: 0.14, voicePitch: 1 },
  pop: { beat: 0.48, osc: "square", pitch: 1, pluck: 1.6, sub: { osc: "triangle", gain: 0.1, ratio: 0.5 }, kickEvery: 1, hat: true, echoTime: 0.18, echoFeedback: 0.16, voicePitch: 1 },
  edm: { beat: 0.45, osc: "sawtooth", pitch: 1, pluck: 1.2, sub: { osc: "sawtooth", gain: 0.16, ratio: 0.5 }, kickEvery: 1, hat: true, echoTime: 0.3, echoFeedback: 0.3, voicePitch: 1 },
  lullaby: { beat: 0.58, osc: "sine", pitch: 1, pluck: 2.2, sub: { osc: "sine", gain: 0.08, ratio: 0.5 }, echoTime: 0.35, echoFeedback: 0.2, voicePitch: 1 },
  jazz: { beat: 0.5, osc: "triangle", pitch: 1, swing: 0.14, sub: { osc: "sine", gain: 0.13, ratio: 0.5 }, hat: true, echoTime: 0.2, echoFeedback: 0.16, voicePitch: 1 },
  acoustic: { beat: 0.5, osc: "triangle", pitch: 1, pluck: 1.9, sub: { osc: "triangle", gain: 0.12, ratio: 0.5 }, echoTime: 0.22, echoFeedback: 0.18, voicePitch: 1 },
};

type Syl = { vowel: "a" | "e" | "i" | "o" | "u" };

/** Split text into sung syllables (vowel groups; at most `max` notes). */
function syllabify(raw: string, max = 6): Syl[] {
  const lower = raw.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z\s'-]/g, " ");
  const out: Syl[] = [];
  const re = /[bcdfghjklmnpqrstvwxz]*[aeiouy]+/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(lower)) !== null) {
    const vowel = (match[0].match(/[aeiouy]/)?.[0] ?? "a").replace("y", "i");
    out.push({ vowel: vowel as Syl["vowel"] });
    if (out.length >= max) break;
  }
  if (!out.length) {
    // No latin syllables (a name in Hindi or Chinese script): map the first
    // characters to vowels deterministically, so the name still sings with
    // more than one note instead of one flat vowel.
    const vowels: Syl["vowel"][] = ["a", "e", "i", "o", "u"];
    raw.trim().slice(0, max).split("").forEach((char, index) => {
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

function makeDriveCurve(amount: number): Float32Array<ArrayBuffer> {
  const n = 1024;
  const curve = new Float32Array(n);
  const k = 1 + amount / 12;
  for (let i = 0; i < n; i += 1) {
    const x = (i * 2) / n - 1;
    curve[i] = Math.tanh(x * k) / Math.tanh(k);
  }
  return curve;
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
  wobble?: [number, number],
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
  if (wobble) {
    const [depth, rate] = wobble;
    const wobbleOsc = ctx.createOscillator();
    wobbleOsc.frequency.value = rate;
    const wobbleGain = ctx.createGain();
    wobbleGain.gain.value = depth;
    wobbleOsc.connect(wobbleGain);
    wobbleGain.connect(src.detune);
    wobbleOsc.start(t);
    wobbleOsc.stop(t + dur + 0.05);
  }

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

/** One instrumental note of the lead, with the style's wave, sub bass,
 * pluck decay, wobble and drive applied. */
function scheduleLeadNote(
  ctx: OfflineAudioContext,
  buses: { lead: AudioNode; echo: AudioNode },
  preset: StylePreset,
  freq: number,
  t: number,
  dur: number,
) {
  const osc = ctx.createOscillator();
  osc.type = preset.osc;
  osc.frequency.value = freq * preset.pitch;
  const env = ctx.createGain();
  const peak = 0.21;
  const pluck = preset.pluck ?? 1;
  env.gain.setValueAtTime(0, t);
  env.gain.linearRampToValueAtTime(peak, t + 0.02);
  env.gain.linearRampToValueAtTime(peak * 0.76, t + Math.min(0.09, dur * 0.4) * pluck);
  env.gain.setValueAtTime(peak * 0.76, t + Math.max(0.1, dur - 0.09 / pluck));
  env.gain.linearRampToValueAtTime(0.0001, t + dur + 0.02);
  osc.connect(env);
  if (preset.wobble) {
    const [depth, rate] = preset.wobble;
    const wobble = ctx.createOscillator();
    wobble.frequency.value = rate;
    const wobbleGain = ctx.createGain();
    wobbleGain.gain.value = depth;
    wobble.connect(wobbleGain);
    wobbleGain.connect(osc.detune);
    wobble.start(t);
    wobble.stop(t + dur + 0.05);
  }
  env.connect(buses.lead);
  env.connect(buses.echo);
  osc.start(t);
  osc.stop(t + dur + 0.05);

  if (preset.sub) {
    const sub = ctx.createOscillator();
    sub.type = preset.sub.osc;
    sub.frequency.value = freq * preset.sub.ratio;
    const subEnv = ctx.createGain();
    subEnv.gain.setValueAtTime(0, t);
    subEnv.gain.linearRampToValueAtTime(preset.sub.gain, t + 0.02);
    subEnv.gain.setValueAtTime(preset.sub.gain, t + Math.max(0.08, dur - 0.06));
    subEnv.gain.linearRampToValueAtTime(0.0001, t + dur + 0.03);
    sub.connect(subEnv);
    subEnv.connect(buses.lead);
    sub.start(t);
    sub.stop(t + dur + 0.05);
  }
}

function scheduleKick(ctx: OfflineAudioContext, out: AudioNode, t: number) {
  const kick = ctx.createOscillator();
  kick.type = "sine";
  kick.frequency.setValueAtTime(150, t);
  kick.frequency.exponentialRampToValueAtTime(46, t + 0.12);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.5, t);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
  kick.connect(gain);
  gain.connect(out);
  kick.start(t);
  kick.stop(t + 0.18);
}

function scheduleHat(ctx: OfflineAudioContext, out: AudioNode, noise: AudioBuffer, t: number) {
  const hat = ctx.createBufferSource();
  hat.buffer = noise;
  const filter = ctx.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.value = 7000;
  filter.Q.value = 1;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.05, t);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
  hat.connect(filter);
  filter.connect(gain);
  gain.connect(out);
  hat.start(t);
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

/** Encode the rendered song as a real MP3 (128 kbps mono). The encoder is
 * small and loads only when a visitor first asks for MP3. */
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

type ScoreEntry = { note: Note; syl?: Syl };

/** Build the shared stage: master, softener, compressor, echo, drive bus. */
function buildStage(ctx: OfflineAudioContext, preset: StylePreset) {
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
  echo.delayTime.value = preset.echoTime;
  const echoFeedback = ctx.createGain();
  echoFeedback.gain.value = preset.echoFeedback;
  const echoOut = ctx.createGain();
  echoOut.gain.value = 0.13;
  echo.connect(echoFeedback);
  echoFeedback.connect(echo);
  echo.connect(echoOut);
  echoOut.connect(master);

  const lead = ctx.createGain();
  lead.gain.value = 1;
  if (preset.drive) {
    const shaper = ctx.createWaveShaper();
    shaper.curve = makeDriveCurve(preset.drive);
    lead.connect(shaper);
    shaper.connect(master);
  } else {
    lead.connect(master);
  }
  return { master, echo, lead };
}

/** Schedule a score: instrumental notes on the lead, syllables as the voice. */
function scheduleScore(ctx: OfflineAudioContext, stage: ReturnType<typeof buildStage>, preset: StylePreset, score: ScoreEntry[]) {
  const noise = preset.hat ? makeNoise(ctx, 0.03) : undefined;
  const times: number[] = [];
  let t = 0;
  score.forEach((entry, index) => {
    times[index] = t;
    const at = index % 2 === 1 && preset.swing ? t + preset.swing * preset.beat : t;
    const dur = entry.note[1] * preset.beat;
    if (entry.syl) {
      scheduleSyllable(ctx, stage.master, stage.echo, entry.syl.vowel, entry.note[0] * preset.voicePitch, at, dur, preset.wobble);
    } else {
      scheduleLeadNote(ctx, { lead: stage.lead, echo: stage.echo }, preset, entry.note[0], at, dur);
    }
    if (preset.kickEvery && index % preset.kickEvery === 0) scheduleKick(ctx, stage.master, at);
    if (noise && index % 2 === 1) scheduleHat(ctx, stage.master, noise, at + dur * 0.5);
    t += dur;
  });
  return { times, end: t };
}

function ringOut(ctx: OfflineAudioContext, master: AudioNode, from: number, until: number) {
  [
    [783.99, 0.11],
    [1046.5, 0.06],
  ].forEach(([freq, gain], index) => {
    const bell = ctx.createOscillator();
    bell.type = "sine";
    bell.frequency.value = freq;
    const bellGain = ctx.createGain();
    const at = from + 0.15 + index * 0.06;
    bellGain.gain.setValueAtTime(gain, at);
    bellGain.gain.exponentialRampToValueAtTime(0.0001, until);
    bell.connect(bellGain);
    bellGain.connect(master);
    bell.start(at);
    bell.stop(until);
  });
}

/** Render the free 20-second preview: the tune in the chosen style with the
 * typed name sung on the dear line. Name-only — relationship and feeling
 * belong to the full song. */
async function renderSong(rawName: string, style: SongStyle, language: LanguageCode): Promise<BuiltSong> {
  if (typeof OfflineAudioContext === "undefined") throw new Error("no-webaudio");
  const name = rawName.trim().slice(0, 40);
  const preset = STYLE_PRESETS[style];
  const syls = syllabify(name);
  const nameNotes: Note[] = syls.map((_, index) => [
    NAME_PITCHES[Math.min(index, NAME_PITCHES.length - 1)],
    index === syls.length - 1 ? 2 : 1,
  ]);
  const nameSyls = syls;
  const score: ScoreEntry[] = [
    ...L1.map((note) => ({ note })),
    ...L2.map((note) => ({ note })),
    ...L3_HEAD.map((note) => ({ note })),
    ...nameNotes.map((note, index) => ({ note, syl: nameSyls[index] })),
    ...L4.map((note) => ({ note })),
  ];

  const sampleRate = 44100;
  const beatSum = score.reduce((sum, entry) => sum + entry.note[1], 0);
  const duration = beatSum * preset.beat;
  // The free song is a ~20-second piece (the promise every page makes): the
  // sung part, then a soft bell chord that rings the song out to about
  // twenty seconds total.
  const tail = Math.min(6, Math.max(1.2, 20 - duration));
  const real = new OfflineAudioContext(1, Math.ceil(sampleRate * (duration + tail)), sampleRate);
  const stage = buildStage(real, preset);
  const played = scheduleScore(real, stage, preset, score);
  ringOut(real, stage.master, played.end, duration + tail);

  const buffer = await real.startRendering();
  const line3Start = times_of(score, preset, L1.length + L2.length);
  const line4At = L1.length + L2.length + L3_HEAD.length + nameNotes.length;
  return {
    url: URL.createObjectURL(bufferToWav(buffer)),
    duration,
    totalDuration: duration + tail,
    thresholds: [
      times_of(score, preset, 0),
      times_of(score, preset, L1.length),
      line3Start,
      times_of(score, preset, line4At),
      line3Start + (duration - line3Start) * 0.6,
    ],
    speechAt: line3Start,
    name,
    style,
    language,
    buffer,
    source: "browser",
  };
}

/** The time a score index begins (shared by the timeline readouts). */
function times_of(score: ScoreEntry[], preset: StylePreset, index: number): number {
  let t = 0;
  for (let i = 0; i < index && i < score.length; i += 1) t += score[i]!.note[1] * preset.beat;
  return t;
}

/** A 2-second listen of one style: the tune's first phrase with that
 * style's treatment — what the style cards play on hover or press. */
async function renderAudition(style: SongStyle): Promise<{ url: string; duration: number }> {
  if (typeof OfflineAudioContext === "undefined") throw new Error("no-webaudio");
  const preset = STYLE_PRESETS[style];
  const score: ScoreEntry[] = L1.slice(0, 4).map((note) => ({ note }));
  const beatSum = score.reduce((sum, entry) => sum + entry.note[1], 0);
  const duration = beatSum * preset.beat + 0.45;
  const sampleRate = 44100;
  const ctx = new OfflineAudioContext(1, Math.ceil(sampleRate * duration), sampleRate);
  const stage = buildStage(ctx, preset);
  scheduleScore(ctx, stage, preset, score);
  const buffer = await ctx.startRendering();
  return { url: URL.createObjectURL(bufferToWav(buffer)), duration };
}

export type FullSongOptions = {
  name: string;
  style: SongStyle;
  /** The salutation word the dear line sings ("colleague", "partner"). */
  salutation?: string;
  /** Two lyric lines the relationship brings (sung on the verse melody). */
  couplet?: [string, string];
  /** The visitor's own line, recited over a gentle descent. */
  feeling?: string;
  language: LanguageCode;
};

/** Render the full song: the preview's tune plus the salutation sung with
 * the relationship word, the relationship's own couplet and the feeling
 * line — the composed sheet, as audio. This is what a paid tier renders. */
async function renderFullSong(options: FullSongOptions): Promise<BuiltSong> {
  if (typeof OfflineAudioContext === "undefined") throw new Error("no-webaudio");
  const name = options.name.trim().slice(0, 40);
  const preset = STYLE_PRESETS[options.style];
  const score: ScoreEntry[] = [];
  const push = (notes: Note[], syls?: Syl[]) => {
    notes.forEach((note, index) => score.push({ note, syl: syls?.[index] }));
  };
  push(L1);
  push(L2);
  const salutSyls = options.salutation ? syllabify(options.salutation, 5) : undefined;
  push(L3_HEAD, salutSyls);
  const nameSyls = syllabify(name);
  const nameNotes: Note[] = nameSyls.map((_, index) => [
    NAME_PITCHES[Math.min(index, NAME_PITCHES.length - 1)],
    index === nameSyls.length - 1 ? 2 : 1,
  ]);
  push(nameNotes, nameSyls);
  push(L4);
  if (options.couplet) {
    push(L1, syllabify(options.couplet[0], 6));
    push(L2, syllabify(options.couplet[1], 6));
  }
  if (options.feeling) {
    const syls = syllabify(options.feeling, 14);
    const notes: Note[] = syls.map((_, index) => [
      FEELING_PITCHES[index % FEELING_PITCHES.length],
      index === syls.length - 1 ? 2 : 1,
    ]);
    push(notes, syls);
  } else {
    push(L4);
  }

  const sampleRate = 44100;
  const beatSum = score.reduce((sum, entry) => sum + entry.note[1], 0);
  const duration = beatSum * preset.beat;
  const tail = 2.5;
  const ctx = new OfflineAudioContext(1, Math.ceil(sampleRate * (duration + tail)), sampleRate);
  const stage = buildStage(ctx, preset);
  const played = scheduleScore(ctx, stage, preset, score);
  ringOut(ctx, stage.master, played.end, duration + tail);
  const buffer = await ctx.startRendering();
  const line3Start = times_of(score, preset, L1.length + L2.length);
  return {
    url: URL.createObjectURL(bufferToWav(buffer)),
    duration,
    totalDuration: duration + tail,
    thresholds: [
      times_of(score, preset, 0),
      times_of(score, preset, L1.length),
      line3Start,
      times_of(score, preset, L1.length + L2.length + L3_HEAD.length),
      line3Start + (duration - line3Start) * 0.6,
    ],
    speechAt: line3Start,
    name,
    style: options.style,
    language: options.language,
    buffer,
    source: "browser",
  };
}

const formatTime = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;

const songFileStem = (name: string) => {
  const stem = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 30);
  return stem || "song";
};

// What the maker and the song pages consume from the engine.
export { LANGUAGES, LANG_TAGS, syllabify, renderSong, renderAudition, renderFullSong, bufferToMp3, bufferToWav, formatTime, songFileStem };
export type { Phase, ErrorCode, BuiltSong, StylePreset };
