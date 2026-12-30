// The browser birthday-song engine: melody tables, formant name
// synthesis, and the WAV/MP3 encoders. Pure functions - no React, no
// fetches. The maker and the studio lane both consume it; every word a
// visitor reads stays in lib/ui-strings.ts.

export type SongStyle = "classic" | "funny" | "rock";
export type LanguageCode = "en" | "es" | "fr" | "de" | "hi" | "zh";
const LANGUAGES: readonly LanguageCode[] = ["en", "es", "fr", "de", "hi", "zh"];
const LANG_TAGS: Record<LanguageCode, string> = { en: "en-US", es: "es-ES", fr: "fr-FR", de: "de-DE", hi: "hi-IN", zh: "zh-CN" };
type Note = readonly [frequency: number, beats: number];

type BuiltSong = {
  url: string;
  duration: number;
  /** The full length the player shows: the sung part plus the ring-out. */
  totalDuration: number;
  /** The moment each of the five candles lights, in seconds. */
  thresholds: number[];
  /** The moment each lyric line begins, in seconds — the sheet's highlight
   * track (preview songs carry four lines, full songs twenty). */
  lineTimes?: number[];
  /** When the name line begins — the browser's voice joins here. */
  speechAt: number;
  name: string;
  style: SongStyle;
  language: LanguageCode;
  /** The rendered PCM, kept for the MP3 encode on download. Studio songs
   * arrive already encoded and carry none. */
  buffer?: AudioBuffer;
  source?: "browser" | "studio" | "vocal";
  /** The sung lines of a vocal song, in order — the sheet renders these
   * instead of the fixed template when present. */
  lyricLines?: string[];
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
    // A 90-second encode is a few seconds of work: yield between blocks so
    // the tab stays responsive and the visitor's other controls keep working.
    if ((offset / blockSize) % 64 === 0) await new Promise((resolve) => setTimeout(resolve, 0));
  }
  const tail = encoder.flush();
  if (tail.length) chunks.push(new Uint8Array(tail.buffer, tail.byteOffset, tail.byteLength));
  return new Blob(chunks as BlobPart[], { type: "audio/mpeg" });
}

/** Rock's power-chord body: the same note doubled an octave down, quieter —
 * the weight under the sawtooth lead. */
function scheduleOctaveDown(ctx: OfflineAudioContext, out: AudioNode, freq: number, t: number, dur: number) {
  const sub = ctx.createOscillator();
  sub.type = "square";
  sub.frequency.value = freq / 2;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0, t);
  gain.gain.linearRampToValueAtTime(0.1, t + 0.02);
  gain.gain.linearRampToValueAtTime(0.075, t + Math.min(0.09, dur * 0.4));
  gain.gain.setValueAtTime(0.075, t + Math.max(0.1, dur - 0.09));
  gain.gain.linearRampToValueAtTime(0.0001, t + dur + 0.02);
  sub.connect(gain);
  gain.connect(out);
  sub.start(t);
  sub.stop(t + dur + 0.05);
}

/** Rock's backbeat: a short band-passed noise hit on the off-beats (2 and 4),
 * the snare that makes the driving tempo read as rock rather than rush. */
function scheduleBackbeat(ctx: OfflineAudioContext, out: AudioNode, t: number) {
  const hit = ctx.createBufferSource();
  hit.buffer = makeNoise(ctx, 0.09);
  const tone = ctx.createBiquadFilter();
  tone.type = "bandpass";
  tone.frequency.value = 1900;
  tone.Q.value = 0.9;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.12, t);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
  hit.connect(tone);
  tone.connect(gain);
  gain.connect(out);
  hit.start(t);
}

/** Render the whole song offline and hand back its WAV and its timeline. */
async function renderSong(
  rawName: string,
  style: SongStyle,
  language: LanguageCode,
  salutation = "",
): Promise<BuiltSong> {
  if (typeof OfflineAudioContext === "undefined") throw new Error("no-webaudio");
  const name = rawName.trim().slice(0, 40);
  const beat = style === "classic" ? 0.5 : style === "rock" ? 0.42 : 0.46;
  // With a greeting picked, the dear line sings it ahead of the name ("Mum
  // Leo"), the way the full song sings it, so the sheet matches what is sung.
  const salSyls = salutation ? syllabify(salutation).slice(0, 2) : [];
  const syls = [...salSyls, ...syllabify(name)].slice(0, 6);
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
  // The free song is a ~20-second piece (the promise every page makes): the
  // sung part, then a soft bell chord that rings the song out to about
  // twenty seconds total.
  const tail = Math.min(6, Math.max(1.2, 20 - duration));
  const ctx = new OfflineAudioContext(1, Math.ceil(sampleRate * (duration + tail)), sampleRate);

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
  echo.delayTime.value = style === "funny" ? 0.17 : style === "rock" ? 0.12 : 0.27;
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
    osc.type = style === "funny" ? "square" : style === "rock" ? "sawtooth" : "triangle";
    const freq = note[0] * (style === "funny" ? 1.5 : 1);
    osc.frequency.value = freq;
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
    if (style === "rock") {
      scheduleOctaveDown(ctx, master, freq, t, dur);
      if (Math.round(times[index] / beat) % 2 === 1) scheduleBackbeat(ctx, master, t);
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

  // The ring-out: one soft bell pair on the tonic decaying across the tail.
  const chimeAt = duration + 0.15;
  [
    [783.99, 0.11],
    [1046.5, 0.06],
  ].forEach(([freq, gain], index) => {
    const bell = ctx.createOscillator();
    bell.type = "sine";
    bell.frequency.value = freq;
    const bellGain = ctx.createGain();
    const at = chimeAt + index * 0.06;
    bellGain.gain.setValueAtTime(gain, at);
    bellGain.gain.exponentialRampToValueAtTime(0.0001, duration + tail);
    bell.connect(bellGain);
    bellGain.connect(master);
    bell.start(at);
    bell.stop(duration + tail);
  });

  const buffer = await ctx.startRendering();
  const line3Start = times[line3At];
  return {
    url: URL.createObjectURL(bufferToWav(buffer)),
    duration,
    totalDuration: duration + tail,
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

// ---- The full song (the paid product) and the style audition ----

const beatsOf = (notes: Note[]) => notes.reduce((sum, note) => sum + note[1], 0);
const FUNNY_PITCH = 1.5;

/** The full ~90-second song — the paid product: five verses of the melody
 * (chorus, greeting verse, three wish verses) with every dear line sung by
 * the browser voice. The salutation word ("Mom") sings ahead of the name.
 * The lyric words stay with the caller (lib/ui-strings); the engine needs
 * only the name, the salutation and the sheet to keep the song's ledger. */
export async function renderFullSong(
  rawName: string,
  style: SongStyle,
  salutation: string,
  lyricLines: string[],
): Promise<BuiltSong> {
  if (typeof OfflineAudioContext === "undefined") throw new Error("no-webaudio");
  const name = rawName.trim().slice(0, 40);
  const beat = style === "funny" ? 0.58 : style === "rock" ? 0.5 : 0.62;
  const nameSyls = syllabify(name);
  const salSyls = salutation ? syllabify(salutation).slice(0, 2) : [];
  const voiceSyls = [...salSyls, ...nameSyls].slice(0, 6);
  const voiceNotes: Note[] = voiceSyls.map((_, index) => [
    NAME_PITCHES[Math.min(index, NAME_PITCHES.length - 1)],
    index === voiceSyls.length - 1 ? 2 : 1,
  ]);

  const INTRO: Note[] = [[392, 1], [523.25, 1], [659.25, 1], [783.99, 1]];
  const FILL: Note[] = [[587.33, 1], [783.99, 1]];

  const score: Note[] = [...INTRO];
  const marks: { at: number; line: number }[] = [];
  let cursor = beatsOf(INTRO);
  for (let verse = 0; verse < 5; verse += 1) {
    const l1 = cursor;
    const l2 = l1 + beatsOf(L1);
    const l3 = l2 + beatsOf(L2);
    const l4 = l3 + beatsOf(L3_HEAD) + beatsOf(voiceNotes);
    [l1, l2, l3, l4].forEach((at, line) => marks.push({ at, line: verse * 4 + line }));
    score.push(...L1, ...L2, ...L3_HEAD, ...voiceNotes, ...L4);
    cursor = l4 + beatsOf(L4);
    if (verse < 4) {
      score.push(...FILL);
      cursor += beatsOf(FILL);
    }
  }
  const duration = cursor * beat;
  const tail = 4;
  const sampleRate = 44100;
  const ctx = new OfflineAudioContext(1, Math.ceil(sampleRate * (duration + tail)), sampleRate);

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
  echo.delayTime.value = style === "funny" ? 0.17 : style === "rock" ? 0.12 : 0.27;
  const echoFeedback = ctx.createGain();
  echoFeedback.gain.value = 0.24;
  const echoOut = ctx.createGain();
  echoOut.gain.value = 0.13;
  echo.connect(echoFeedback);
  echoFeedback.connect(echo);
  echo.connect(echoOut);
  echoOut.connect(master);

  const sorted = [...marks].sort((a, b) => a.at - b.at);
  const lineTimes: number[] = new Array(20).fill(duration);
  let markIndex = 0;
  let t = 0;
  let beatCursor = 0;
  score.forEach((note) => {
    while (markIndex < sorted.length && sorted[markIndex].at <= beatCursor) {
      lineTimes[sorted[markIndex].line] = t;
      markIndex += 1;
    }
    const dur = note[1] * beat;
    const osc = ctx.createOscillator();
    osc.type = style === "funny" ? "square" : style === "rock" ? "sawtooth" : "triangle";
    const freq = note[0] * (style === "funny" ? FUNNY_PITCH : 1);
    osc.frequency.value = freq;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(0.2, t + 0.02);
    env.gain.linearRampToValueAtTime(0.15, t + Math.min(0.09, dur * 0.4));
    env.gain.setValueAtTime(0.15, t + Math.max(0.1, dur - 0.09));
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
    if (style === "rock") {
      scheduleOctaveDown(ctx, master, freq, t, dur);
      if (Math.round(beatCursor) % 2 === 1) scheduleBackbeat(ctx, master, t);
    }
    osc.start(t);
    osc.stop(t + dur + 0.05);
    t += dur;
    beatCursor += note[1];
  });

  for (let verse = 0; verse < 5; verse += 1) {
    let voiceAt = lineTimes[verse * 4 + 2] + beatsOf(L3_HEAD) * beat;
    voiceNotes.forEach((note, index) => {
      const dur = note[1] * beat;
      scheduleSyllable(ctx, master, echo, voiceSyls[index].vowel, note[0] * (style === "funny" ? FUNNY_PITCH : 1), voiceAt, dur);
      voiceAt += dur;
    });
  }

  // The ring-out: one soft bell pair on the tonic decaying across the tail.
  const chimeAt = duration + 0.15;
  [[783.99, 0.11], [1046.5, 0.06]].forEach(([freq, gain], index) => {
    const bell = ctx.createOscillator();
    bell.type = "sine";
    bell.frequency.value = freq;
    const bellGain = ctx.createGain();
    const at = chimeAt + index * 0.06;
    bellGain.gain.setValueAtTime(gain, at);
    bellGain.gain.exponentialRampToValueAtTime(0.0001, duration + tail);
    bell.connect(bellGain);
    bellGain.connect(master);
    bell.start(at);
    bell.stop(duration + tail);
  });

  const buffer = await ctx.startRendering();
  return {
    url: URL.createObjectURL(bufferToWav(buffer)),
    duration,
    totalDuration: duration + tail,
    thresholds: [0, 1, 2, 3, 4].map((verse) => lineTimes[verse * 4]),
    speechAt: lineTimes[2] + beatsOf(L3_HEAD) * beat,
    name: rawName.trim().slice(0, 40),
    style,
    language: "en",
    buffer,
    source: "browser",
    lyricLines,
    lineTimes: [...lineTimes, duration],
  };
}

/** The style audition: the tune's opening phrase in the picked style, no
 * voice — the two seconds that tell a visitor how Funny or Rock differs
 * from Classic. One render per style, cached for the session. */
const auditionCache = new Map<string, AudioBuffer>();

export async function renderAudition(style: SongStyle): Promise<AudioBuffer> {
  const cached = auditionCache.get(style);
  if (cached) return cached;
  if (typeof OfflineAudioContext === "undefined") throw new Error("no-webaudio");
  const beat = style === "rock" ? 0.44 : 0.5;
  const phrase: Note[] = L1.slice(0, 4);
  const duration = beatsOf(phrase) * beat;
  const sampleRate = 44100;
  const ctx = new OfflineAudioContext(1, Math.ceil(sampleRate * (duration + 0.5)), sampleRate);
  const master = ctx.createGain();
  master.gain.value = 0.7;
  master.connect(ctx.destination);
  let t = 0;
  phrase.forEach((note) => {
    const dur = note[1] * beat;
    const osc = ctx.createOscillator();
    osc.type = style === "funny" ? "square" : style === "rock" ? "sawtooth" : "triangle";
    const freq = note[0] * (style === "funny" ? FUNNY_PITCH : 1);
    osc.frequency.value = freq;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(0.18, t + 0.02);
    env.gain.linearRampToValueAtTime(0.0001, t + dur);
    osc.connect(env);
    env.connect(master);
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
    if (style === "rock") {
      scheduleOctaveDown(ctx, master, freq, t, dur);
      if (Math.round(t / beat) % 2 === 1) scheduleBackbeat(ctx, master, t);
    }
    osc.start(t);
    osc.stop(t + dur + 0.05);
    t += dur;
  });
  const buffer = await ctx.startRendering();
  auditionCache.set(style, buffer);
  return buffer;
}

const formatTime = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;

/** The sample the example control loads (P53): a real name from our own test
 * list — the song is rendered fresh in the browser, never a pre-recorded file. */
const EXAMPLE_NAME = "Mateo";
const EXAMPLE_NAMES = ["Mateo", "Emma", "Liam"];

const songFileStem = (name: string) => {
  const stem = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 30);
  return stem || "song";
};


// What the maker and the studio lane consume from the engine.
export { LANGUAGES, LANG_TAGS, EXAMPLE_NAME, EXAMPLE_NAMES, syllabify, renderSong, bufferToWav, bufferToMp3, formatTime, songFileStem };
export type { Phase, ErrorCode, BuiltSong };
