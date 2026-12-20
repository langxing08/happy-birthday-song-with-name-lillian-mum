"use client";

// The verse tool (relationship-song-maker): a short birthday song whose
// verse and salutation are written for the chosen relationship, with the
// name sung into the tune. Everything runs in the visitor's browser via
// components/native/song-engine.ts — no account, no server round trip.
// The verse text changes with the relationship; the saved files sing the
// tune with the song's own synth voice, which the download note says.

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { Field, Fields, PrimaryAction, ToolFrame } from "../Layout";
import { OfferCard } from "../Paywall";
import type { PaywallOffer } from "../Paywall";
import CandlePlayer from "./CandlePlayer";
import { downloadBlob, lyricText, ShareButton } from "./song-actions";
import { bufferToMp3, EXAMPLE_NAMES, LANG_TAGS, renderSong, songFileStem } from "./song-engine";
import type { BuiltSong } from "./song-engine";
import { formatMessage } from "../../lib/ui-strings";
import type { UiStrings } from "../../lib/ui-strings";
import { track } from "../../lib/shipsite-events";

type Who = "friend" | "family" | "child" | "colleague";
type Style = "classic" | "funny";
type LanguageCode = "en" | "es" | "fr" | "de" | "hi" | "zh";
type Phase = "idle" | "working" | "success" | "error";

type Props = {
  uiStrings: UiStrings;
  frameId?: string;
  initialName?: string;
  initialWho?: Who;
  initialStyle?: Style;
};

const WHOS: readonly Who[] = ["friend", "family", "child", "colleague"];

function verseFor(t: UiStrings, who: Who, style: Style, name: string): string[] {
  const key =
    who === "friend" ? (style === "funny" ? t.verseFriendFunny : t.verseFriendClassic)
    : who === "family" ? (style === "funny" ? t.verseFamilyFunny : t.verseFamilyClassic)
    : who === "child" ? (style === "funny" ? t.verseChildFunny : t.verseChildClassic)
    : (style === "funny" ? t.verseColleagueFunny : t.verseColleagueClassic);
  return formatMessage(key, { name }).split("\n");
}

function withName(line: string, name: string, key: string): ReactNode {
  if (!name || !line.includes(name)) return line;
  return line.split(name).map((part, index, all) => (
    <Fragment key={`${key}-${index}`}>
      {index > 0 ? <mark className="ss-name">{name}</mark> : null}
      {part}
      {index === all.length - 1 ? null : null}
    </Fragment>
  ));
}

const LANG_LABEL: Record<LanguageCode, (t: UiStrings) => string> = {
  en: (t) => t.langEn, es: (t) => t.langEs, fr: (t) => t.langFr,
  de: (t) => t.langDe, hi: (t) => t.langHi, zh: (t) => t.langZh,
};

export default function RelationshipMaker({ uiStrings: t, frameId = "verse-maker", initialName = "Ray", initialWho = "family", initialStyle = "classic" }: Props) {
  const [name, setName] = useState(initialName);
  const [who, setWho] = useState<Who>(initialWho);
  const [style, setStyle] = useState<Style>(initialStyle);
  const [language, setLanguage] = useState<LanguageCode>("en");
  const [song, setSong] = useState<BuiltSong | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [position, setPosition] = useState(0);
  const [mp3Busy, setMp3Busy] = useState(false);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const prevUrlRef = useRef<string | null>(null);
  const mp3Ref = useRef<Blob | null>(null);
  const speechTimer = useRef<number | null>(null);
  const builtWithRef = useRef<string | null>(null);
  const lastNameRef = useRef(initialName);
  const verseRef = useRef<string[]>([]);

  const clean = name.trim();
  const ready = clean.length > 0;
  const verse = useMemo(() => verseFor(t, who, style, clean || lastNameRef.current), [t, who, style, clean]);
  const salutation = formatMessage(t.salutation, { name: clean || "you" });

  useEffect(() => { if (clean) lastNameRef.current = clean; }, [clean]);
  useEffect(() => { verseRef.current = verse.filter((line) => line.trim().length > 0); }, [verse]);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const sharedName = params.get("name");
    if (sharedName) setName(sharedName.slice(0, 60));
    const sharedWho = params.get("who");
    if (sharedWho && (WHOS as readonly string[]).includes(sharedWho)) setWho(sharedWho as Who);
    if (params.get("style") === "funny") setStyle("funny");
  }, []);
  useEffect(() => () => {
    if (prevUrlRef.current) URL.revokeObjectURL(prevUrlRef.current);
    if (speechTimer.current) window.clearTimeout(speechTimer.current);
    try { window.speechSynthesis?.cancel(); } catch { /* no speech engine */ }
  }, []);

  const cancelSpeech = useCallback(() => {
    if (speechTimer.current) { window.clearTimeout(speechTimer.current); speechTimer.current = null; }
    try { window.speechSynthesis?.cancel(); } catch { /* no speech engine */ }
  }, []);

  const scheduleSpeech = useCallback((atSeconds: number) => {
    if (!("speechSynthesis" in window)) return;
    const audio = audioRef.current;
    if (!audio) return;
    const speak = () => {
      const text = verseRef.current.join(", ");
      if (!text) return;
      try {
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = LANG_TAGS[language];
        utterance.rate = 0.92;
        window.speechSynthesis.speak(utterance);
      } catch { /* the synth track alone still sings the name */ }
    };
    if (speechTimer.current) window.clearTimeout(speechTimer.current);
    const delay = (atSeconds - audio.currentTime) * 1000;
    if (delay <= 150) speak();
    else speechTimer.current = window.setTimeout(speak, delay);
  }, [language]);

  const build = useCallback(async (songName: string, songWho: Who, songStyle: Style, songLanguage: LanguageCode) => {
    cancelSpeech();
    setPlaying(false);
    setPosition(0);
    setPhase("working");
    setError(null);
    try {
      const built = await renderSong(songName, songStyle, songLanguage);
      if (prevUrlRef.current) URL.revokeObjectURL(prevUrlRef.current);
      prevUrlRef.current = built.url;
      mp3Ref.current = null;
      builtWithRef.current = `${songWho}|${songStyle}|${songLanguage}`;
      setSong(built);
      setPhase("success");
    } catch {
      setPhase("error");
      setError("render");
    }
  }, [cancelSpeech]);

  // A setting changed after a song exists: the result follows it.
  useEffect(() => {
    if (!song || phase === "working") return;
    const wanted = `${who}|${style}|${language}`;
    if (builtWithRef.current === wanted) return;
    const id = window.setTimeout(() => { void build(lastNameRef.current, who, style, language); }, 700);
    return () => window.clearTimeout(id);
  }, [who, style, language, song, phase, build]);

  const sing = () => {
    if (!ready) {
      setError("name_required");
      inputRef.current?.focus();
      return;
    }
    void build(clean, who, style, language);
  };

  const ensureMp3 = useCallback(async () => {
    if (!song?.buffer) return;
    if (mp3Ref.current) {
      downloadBlob(mp3Ref.current, `${songFileStem(clean || "birthday")}-birthday-song.mp3`);
      return;
    }
    setMp3Busy(true);
    try {
      const blob = await bufferToMp3(song.buffer);
      mp3Ref.current = blob;
      track("export", { format: "mp3", capability: "relationship-song-maker" });
      downloadBlob(blob, `${songFileStem(clean || "birthday")}-birthday-song.mp3`);
    } catch {
      // The WAV download still works; nothing to tell the visitor beyond that.
    } finally {
      setMp3Busy(false);
    }
  }, [song, clean]);

  const toggle = useCallback(() => {
    const audio = audioRef.current;
    if (!audio || !song) return;
    if (playing) { audio.pause(); cancelSpeech(); return; }
    void audio.play().catch(() => setPlaying(false));
  }, [playing, song, cancelSpeech]);

  const seek = useCallback((fraction: number) => {
    const audio = audioRef.current;
    if (!audio || !song) return;
    audio.currentTime = fraction * song.duration;
    setPosition(audio.currentTime);
    cancelSpeech();
    if (playing) scheduleSpeech(song.speechAt);
  }, [song, playing, cancelSpeech, scheduleSpeech]);

  const saveLyrics = () => {
    const chorus = [t.lyricLine1, t.lyricLine2, t.lyricLine3, t.lyricLine4].map((line) => formatMessage(line, { name: clean || lastNameRef.current }));
    const text = lyricText(t, [salutation, "", ...verse, "", ...chorus]);
    downloadBlob(new Blob([text], { type: "text/plain;charset=utf-8" }), `${songFileStem(clean || "birthday")}-lyrics.txt`);
    track("export", { format: "lyrics", capability: "relationship-song-maker" });
  };

  const offer = useMemo<PaywallOffer>(() => ({
    id: "personalized",
    tierId: "personalized",
    button: t.offerButton,
    terms: t.offerTerms,
    href: "/api/pay/checkout?plan=personalized",
  }), [t]);

  const rootState = phase === "working" ? "working" : phase === "error" ? "error" : song ? "success" : "idle";

  return (
    <section className="ss-tool-root" data-capability="relationship-song-maker" data-operation="tool-spec" data-state={rootState}>
      <ToolFrame
        id={frameId}
        label={t.resultTitle}
        state={rootState === "success" ? "result" : rootState}
        input={
          <>
            <Fields columns={3}>
              <Field label={t.fieldName} htmlFor="verse-name">
                <input
                  id="verse-name"
                  ref={inputRef}
                  className="ss-field-input"
                  data-tool-input="name"
                  value={name}
                  placeholder={t.namePlaceholder}
                  maxLength={60}
                  onChange={(event) => setName(event.target.value)}
                  onKeyDown={(event) => { if (event.key === "Enter") sing(); }}
                />
              </Field>
              <Field label={t.fieldWho} htmlFor="verse-who">
                <select
                  id="verse-who"
                  className="ss-field-select"
                  data-tool-input="relationship"
                  value={who}
                  onChange={(event) => setWho(event.target.value as Who)}
                >
                  {WHOS.map((option) => (
                    <option key={option} value={option}>
                      {option === "friend" ? t.whoFriend : option === "family" ? t.whoFamily : option === "child" ? t.whoChild : t.whoColleague}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label={t.fieldStyle} htmlFor="verse-style">
                <select
                  id="verse-style"
                  className="ss-field-select"
                  data-tool-input="style"
                  value={style}
                  onChange={(event) => setStyle(event.target.value as Style)}
                >
                  <option value="classic">{t.styleClassic}</option>
                  <option value="funny">{t.styleFunny}</option>
                </select>
              </Field>
            </Fields>
            <div className="ss-examples" role="group" aria-label={t.exampleButton.replace("{name}", "")}>
              {EXAMPLE_NAMES.slice(0, 3).map((example) => (
                <button key={example} type="button" className="ss-example" onClick={() => { setName(example); void build(example, who, style, language); }}>
                  {formatMessage(t.exampleButton, { name: example })}
                </button>
              ))}
            </div>
            <div className="capability-actions">
              <PrimaryAction aria-disabled={!ready} hint={t.singNotReady} onClick={sing}>
                {ready ? formatMessage(t.singForName, { name: clean }) : t.singNotReady}
              </PrimaryAction>
              {phase === "error" && error === "render" ? <p className="ss-error" role="alert">{t.errorRender}</p> : null}
            </div>
          </>
        }
        result={
          phase === "working" ? (
            <p className="ss-working" role="status" aria-live="polite">{t.workingLine}</p>
          ) : song ? (
            <div className="ss-result">
              <article className="ss-song-sheet" data-tool-output="" data-state="ready">
                <h3 className="ss-sheet-title">{t.resultTitle}</h3>
                <p className="ss-sheet-dedication">{withName(salutation, clean, "sal")}</p>
                <div className="ss-sheet-lines">
                  {verse.map((line, index) => (
                    <p key={`${index}-${line}`} className="ss-sheet-line">{withName(line, clean, `v${index}`)}</p>
                  ))}
                </div>
                <p className="ss-sheet-note">{t.verseCaption}</p>
              </article>
              <CandlePlayer
                uiStrings={t}
                playing={playing}
                position={position}
                duration={song.duration}
                fractions={song.thresholds.map((threshold) => (song.duration > 0 ? threshold / song.duration : 0))}
                onToggle={toggle}
                onSeek={seek}
              />
              <audio
                key={song.url}
                ref={audioRef}
                src={song.url}
                preload="auto"
                className="ss-audio"
                onPlay={() => { setPlaying(true); scheduleSpeech(song.speechAt); }}
                onPause={() => setPlaying(false)}
                onEnded={() => { setPlaying(false); setPosition(song.duration); cancelSpeech(); }}
                onTimeUpdate={(event) => setPosition(event.currentTarget.currentTime)}
              />
              <div className="ss-downloads">
                <a
                  className="ss-secondary"
                  href={song.url}
                  download={`${songFileStem(clean || "birthday")}-birthday-song.wav`}
                  onClick={() => track("export", { format: "wav", capability: "relationship-song-maker" })}
                >
                  {t.downloadWav}
                </a>
                <button type="button" className="ss-secondary" aria-busy={mp3Busy} data-tool-download="mp3" onClick={() => void ensureMp3()}>
                  {mp3Busy ? t.mp3Working : t.downloadMp3}
                </button>
                <button type="button" className="ss-secondary" data-tool-download="txt" onClick={saveLyrics}>{t.downloadLyrics}</button>
                <ShareButton t={t} name={clean} extra={{ who, style, capability: "relationship-song-maker" }} />
              </div>
              <OfferCard moment="result" offer={offer} title={t.offerTitle} bullets={[t.offerBullet1, t.offerBullet2, t.offerBullet3]} />
              <p className="ss-pack-line">{t.offerPack}</p>
            </div>
          ) : null
        }
        options={
          <Field label={t.fieldLanguage} htmlFor="verse-language">
            <select
              id="verse-language"
              className="ss-field-select"
              data-tool-input="language"
              value={language}
              onChange={(event) => setLanguage(event.target.value as LanguageCode)}
            >
              {(Object.keys(LANG_LABEL) as LanguageCode[]).map((code) => (
                <option key={code} value={code}>{LANG_LABEL[code](t)}</option>
              ))}
            </select>
          </Field>
        }
        optionsLabel={t.moreOptions}
      />
    </section>
  );
}
