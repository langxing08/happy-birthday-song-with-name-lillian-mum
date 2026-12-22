"use client";

// The birthday-song maker — both tool-specs.json specs as one instrument.
// free-name-song (data-capability="free-name-song") is the primary path: the
// visitor types the name, picks who it is for and a style, and presses
// "Sing for {name}" — the song is composed and rendered in this browser
// (Web Audio melody + the engine's formant voice on the name line; nothing
// is sent anywhere), then plays with the candle-row progress, downloads as
// a real MP3 and shares. relationship-lyrics-song
// (data-capability="relationship-lyrics-song") is the second action: it
// reveals the verse the song carries — the words change with the chosen
// relationship and style — so the salutation can be checked before sharing.
// Every word a visitor reads comes from lib/ui-strings.ts through `t`.

import { useCallback, useEffect, useRef, useState } from "react";
import type { FormEvent, ReactNode, SyntheticEvent } from "react";
import { formatMessage } from "../../lib/ui-strings";
import type { UiStringKey, UiStrings } from "../../lib/ui-strings";
import CandlePlayer from "./CandlePlayer";
import { bufferToMp3, renderSong, songFileStem } from "./song-engine";
import { downloadBlob, lyricText, ShareButton } from "./song-actions";
import { OfferCard } from "../Paywall";

/** What the engine hands back (url, timeline, PCM buffer). */
type Song = Awaited<ReturnType<typeof renderSong>>;
type Phase = "idle" | "working" | "playing" | "paused" | "ended";

const RELATIONSHIPS = ["friend", "family", "colleague", "partner"] as const;
type Relationship = (typeof RELATIONSHIPS)[number];
const STYLES = ["classic", "funny"] as const;
type Style = (typeof STYLES)[number];

const WHO_LABEL: Record<Relationship, UiStringKey> = {
  friend: "whoFriend",
  family: "whoFamily",
  colleague: "whoColleague",
  partner: "whoPartner",
};

const VERSE_KEY: Record<Relationship, Record<Style, UiStringKey>> = {
  friend: { classic: "verseFriendClassic", funny: "verseFriendFunny" },
  family: { classic: "verseFamilyClassic", funny: "verseFamilyFunny" },
  colleague: { classic: "verseColleagueClassic", funny: "verseColleagueFunny" },
  partner: { classic: "versePartnerClassic", funny: "versePartnerFunny" },
};

/** Sample cards fill the tool with raw content-side tokens; they map onto
 * the spec's four relationships (the legacy mum/dad/child read as family). */
function normalizeWho(raw: unknown): Relationship | null {
  if (typeof raw !== "string") return null;
  const token = raw.trim().toLowerCase();
  if (token === "friend") return "friend";
  if (token === "colleague") return "colleague";
  if (token === "partner") return "partner";
  if (["family", "family member", "mum", "dad", "child", "grandma", "grandpa"].includes(token)) return "family";
  return null;
}

/** Split a verse line around the recipient's name so the sheet can mark it. */
function lineParts(line: string, name: string): [string, string | null, string] {
  if (!name) return [line, null, ""];
  const at = line.toLowerCase().indexOf(name.toLowerCase());
  if (at < 0) return [line, null, ""];
  return [line.slice(0, at), line.slice(at, at + name.length), line.slice(at + name.length)];
}

/** The pricing contract's entry offer: Custom Lyrics, $9.99 once. The card
 * kit validates the id/href pair and marks the funnel itself. */
const entryOffer = (t: UiStrings) => ({
  id: "custom-lyrics-intro",
  tierId: "custom-lyrics",
  button: t.offerButton,
  terms: t.offerTerms,
  href: "/api/pay/checkout?plan=custom-lyrics",
});

export function SongMaker({
  t,
  className,
  initialName = "Maria",
  initialStyle = "classic",
  initialWho = "friend",
  namePlaceholder,
}: {
  t: UiStrings;
  className?: string;
  /** Variant pages preset the instrument at their own sample (the funny
   * page opens at Sam / family / funny); defaults are the spec's first
   * acceptance sample. */
  initialName?: string;
  initialStyle?: Style;
  initialWho?: Relationship;
  /** A variant page can speak its own placeholder; the home uses the
   * shared ui-string. */
  namePlaceholder?: string;
}) {
  // Inputs open filled, so the first screen is ready to press.
  const [name, setName] = useState(initialName);
  const [who, setWho] = useState<Relationship>(initialWho);
  const [style, setStyle] = useState<Style>(initialStyle);
  const [song, setSong] = useState<Song | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [position, setPosition] = useState(0);
  const [verseOpen, setVerseOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mp3Busy, setMp3Busy] = useState(false);
  const [mp3Error, setMp3Error] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const songRef = useRef<Song | null>(null);
  const nameRef = useRef<HTMLInputElement | null>(null);
  const autoplayRef = useRef(false);

  const compose = useCallback(async (): Promise<boolean> => {
    const trimmed = name.trim();
    if (!trimmed) {
      // Not ready: the press answers by pointing at the empty input.
      nameRef.current?.focus();
      return false;
    }
    setError(null);
    setMp3Error(false);
    setPhase("working");
    try {
      const built = await renderSong(trimmed, style, "en");
      const previous = songRef.current;
      songRef.current = built;
      setSong(built);
      setPosition(0);
      setPhase("idle");
      autoplayRef.current = true;
      if (previous) URL.revokeObjectURL(previous.url);
      return true;
    } catch {
      setPhase("idle");
      setError("render_failed");
      return false;
    }
  }, [name, style]);

  // The render finishes a beat after the press; carry the play through it.
  useEffect(() => {
    const el = audioRef.current;
    if (!el || !song || !autoplayRef.current) return;
    autoplayRef.current = false;
    el.currentTime = 0;
    el.play()
      .then(() => setPhase("playing"))
      .catch(() => {
        /* autoplay refused after the async render: the flame-row play
           button is one press away, exactly where the eye already is */
      });
  }, [song]);

  useEffect(
    () => () => {
      if (songRef.current) URL.revokeObjectURL(songRef.current.url);
    },
    [],
  );

  // Sample cards ("Make one like this") back-fill name, style and who.
  useEffect(() => {
    const onFill = (event: Event) => {
      const detail = (event as CustomEvent<{ name?: unknown; style?: unknown; who?: unknown }>).detail ?? {};
      if (typeof detail.name === "string" && detail.name.trim()) setName(detail.name.trim().slice(0, 40));
      if (detail.style === "classic" || detail.style === "funny") setStyle(detail.style);
      const whoToken = normalizeWho(detail.who);
      if (whoToken) setWho(whoToken);
      setError(null);
    };
    window.addEventListener("songmaker-fill", onFill);
    return () => window.removeEventListener("songmaker-fill", onFill);
  }, []);

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (phase === "working") return;
    void compose();
  };

  const togglePlay = useCallback(() => {
    const el = audioRef.current;
    const built = songRef.current;
    if (!el || !built) return;
    if (el.paused) {
      if (el.currentTime >= built.totalDuration - 0.15) el.currentTime = 0;
      void el.play().catch(() => {});
    } else {
      el.pause();
    }
  }, []);

  const onSeek = useCallback((fraction: number) => {
    const el = audioRef.current;
    const built = songRef.current;
    if (!el || !built) return;
    const total = built.totalDuration;
    el.currentTime = Math.min(total - 0.01, Math.max(0, fraction * total));
    setPosition(el.currentTime);
  }, []);

  const onAudioTime = (event: SyntheticEvent<HTMLAudioElement>) => setPosition(event.currentTarget.currentTime);
  const onAudioPlay = () => setPhase("playing");
  const onAudioPause = () => setPhase((current) => (current === "ended" ? "ended" : "paused"));
  const onAudioEnded = () => setPhase("ended");

  const onDownloadMp3 = async () => {
    const built = songRef.current;
    if (!built?.buffer || mp3Busy) return;
    setMp3Busy(true);
    setMp3Error(false);
    try {
      const blob = await bufferToMp3(built.buffer);
      downloadBlob(blob, `${songFileStem(built.name)}-birthday-song.mp3`);
    } catch {
      setMp3Error(true);
    }
    setMp3Busy(false);
  };

  const trimmedName = name.trim();
  const verseLines = formatMessage(t[VERSE_KEY[who][style]], { name: trimmedName })
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

  const onDownloadLyrics = () => {
    const text = lyricText(t, verseLines, formatMessage(t.lyricsDedication, { name: trimmedName }));
    downloadBlob(
      new Blob([text], { type: "text/plain;charset=utf-8" }),
      `${songFileStem(trimmedName || "song")}-birthday-lyrics.txt`,
    );
  };

  const onCopyLyrics = async () => {
    try {
      await navigator.clipboard.writeText(verseLines.join("\n"));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      /* clipboard refused: the download button is the way to take the words */
    }
  };

  const openVerse = () => {
    setVerseOpen(true);
    if (!songRef.current) void compose();
  };

  const ready = trimmedName.length > 0;
  const working = phase === "working";
  const stateA = error ? "error" : working ? "working" : song ? "result" : "idle";
  const stateB = !verseOpen ? "idle" : error ? "error" : song ? "result" : working ? "working" : "idle";
  const fractions = song ? song.thresholds.map((at) => Math.min(1, at / song.totalDuration)) : undefined;

  const nameField = (
    <label className="ss-song-field">
      <span className="ss-field-label">{t.fieldName}</span>
      <input
        ref={nameRef}
        data-tool-input="name"
        className="ss-field-control ss-name-input"
        type="text"
        value={name}
        placeholder={namePlaceholder ?? t.namePlaceholder}
        maxLength={40}
        autoComplete="off"
        spellCheck={false}
        onChange={(event) => setName(event.target.value)}
      />
    </label>
  );

  const chipSet = (spec: "relationship" | "style", legend: string, children: ReactNode) => (
    <fieldset data-tool-input={spec} className="ss-chip-set">
      <legend className="ss-field-label">{legend}</legend>
      <div className="ss-chip-row">{children}</div>
    </fieldset>
  );

  return (
    <div id="song-maker" data-instrument="birthday-song" className={["ss-song-maker ss-tool", className].filter(Boolean).join(" ")}>
      <form noValidate onSubmit={onSubmit}>
        <div className="ss-song-fields">
          {nameField}
          {chipSet(
            "relationship",
            t.fieldWho,
            RELATIONSHIPS.map((value) => (
              <label key={value} className={who === value ? "ss-chip is-on" : "ss-chip"}>
                <input
                  type="radio"
                  className="ss-chip-input"
                  name="songmaker-who"
                  value={value}
                  checked={who === value}
                  onChange={() => setWho(value)}
                />
                <span>{formatMessage(t[WHO_LABEL[value]], {})}</span>
              </label>
            )),
          )}
          {chipSet(
            "style",
            t.fieldStyle,
            STYLES.map((value) => (
              <label key={value} className={style === value ? "ss-chip is-on" : "ss-chip"}>
                <input
                  type="radio"
                  className="ss-chip-input"
                  name="songmaker-style"
                  value={value}
                  checked={style === value}
                  onChange={() => setStyle(value)}
                />
                <span>{value === "classic" ? t.styleClassic : t.styleFunny}</span>
              </label>
            )),
          )}
        </div>

        {/* free-name-song — the spec's root: the primary action, and its
            result (the playable song, the MP3 download, the share link). */}
        <div
          className="capability-actions"
          data-capability="free-name-song"
          data-operation="tool-spec"
          data-state={stateA}
          {...(error ? { "data-task-reason": error } : {})}
        >
          <button
            type="submit"
            className={working ? "ss-primary is-busy" : ready ? "ss-primary" : "ss-primary is-not-ready"}
            data-jtbd-action=""
            aria-busy={working || undefined}
            aria-disabled={ready ? undefined : "true"}
          >
            {working ? t.workingLine : ready ? formatMessage(t.singForName, { name: trimmedName }) : t.singNotReady}
          </button>
          <p className="ss-micro">{t.singMicro}</p>

          <div className="ss-song-stage" data-tool-output="">
            {!song && !error ? <p className="ss-tool-hint">{t.resultHint}</p> : null}
            {error ? (
              <div className="ss-songmaker-error" role="alert">
                <p>{t.errorRender}</p>
                <button type="button" className="ss-secondary" onClick={() => void compose()}>
                  {t.retryButton}
                </button>
              </div>
            ) : null}
            {song && !error ? (
              <div className="ss-song-result">
                <p className="ss-song-announce">{formatMessage(t.resultTitle, { name: song.name })}</p>
                <audio
                  ref={audioRef}
                  src={song.url}
                  preload="auto"
                  hidden
                  onPlay={onAudioPlay}
                  onPause={onAudioPause}
                  onEnded={onAudioEnded}
                  onTimeUpdate={onAudioTime}
                />
                <CandlePlayer
                  uiStrings={t}
                  playing={phase === "playing"}
                  position={position}
                  duration={song.totalDuration}
                  fractions={fractions}
                  onToggle={togglePlay}
                  onSeek={onSeek}
                />
                <div className="ss-download-row">
                  <button
                    type="button"
                    className="ss-secondary"
                    onClick={() => void onDownloadMp3()}
                    aria-busy={mp3Busy || undefined}
                    disabled={mp3Busy}
                  >
                    {mp3Busy ? t.mp3Working : t.downloadMp3}
                  </button>
                  <ShareButton t={t} name={song.name} />
                </div>
                {mp3Error ? <p className="ss-mp3-error" role="alert">{t.mp3Error}</p> : null}
                <OfferCard
                  moment="result"
                  offer={entryOffer(t)}
                  title={t.offerTitle}
                  bullets={[t.offerBullet1, t.offerBullet2, t.offerBullet3]}
                  workaround={t.singMicro}
                />
              </div>
            ) : null}
          </div>
        </div>

        {/* relationship-lyrics-song — the second spec's root: its action
            reveals the verse (rendering the song first when none is loaded),
            and its result is the sheet the visitor checks and takes away. */}
        <div
          className="ss-verse-root"
          data-capability="relationship-lyrics-song"
          data-operation="tool-spec"
          data-state={stateB}
          {...(error && verseOpen ? { "data-task-reason": error } : {})}
        >
          <button
            type="button"
            className={ready ? "ss-secondary" : "ss-secondary is-not-ready"}
            data-jtbd-action=""
            aria-disabled={ready ? undefined : "true"}
            aria-expanded={verseOpen}
            aria-controls="verse-sheet"
            onClick={openVerse}
          >
            {ready ? t.lyricsAction : t.lyricsNotReady}
          </button>

          <div data-tool-output="">
            {!verseOpen ? <p className="ss-tool-hint">{t.verseCaption}</p> : null}
            {verseOpen ? (
              <div className="ss-lyric-sheet" id="verse-sheet">
                <p className="ss-sheet-heading">{t.verseTitle}</p>
                {verseLines.map((line, index) => {
                  const [before, mark, after] = lineParts(line, trimmedName);
                  return (
                    <p className="ss-sheet-line" key={index}>
                      {mark ? (
                        <>
                          {before}
                          <strong className="ss-name-mark">{mark}</strong>
                          {after}
                        </>
                      ) : (
                        line
                      )}
                    </p>
                  );
                })}
                <p className="ss-verse-caption">{t.verseCaption}</p>
                <div className="ss-download-row">
                  <button type="button" className="ss-secondary" onClick={onDownloadLyrics}>
                    {t.downloadLyrics}
                  </button>
                  <button type="button" className="ss-secondary" onClick={() => void onCopyLyrics()}>
                    {copied ? t.copied : t.copyLyrics}
                  </button>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </form>
    </div>
  );
}

export default SongMaker;
