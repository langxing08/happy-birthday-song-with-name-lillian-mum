"use client";

// The home tool: the birthday-song maker. The visitor types a name, picks
// who it sings to and a style, and the song is rendered right here in the
// browser — the free lane never touches a server, so there is nothing to
// sign in for and nothing to wait for. The paid lanes mount around it: the
// studio lane (full songs, bought credits) and the 10-second real-voice
// sample (/api/song/sample, 2 a day, sign-in). Every word comes from
// lib/ui-strings.ts.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Field, PrimaryAction, ToolFrame } from "../Layout";
import { OfferCard } from "../Paywall";
import { formatMessage, styleLabelFor } from "../../lib/ui-strings";
import type { UiStrings } from "../../lib/ui-strings";
import CandlePlayer from "./CandlePlayer";
import StudioLane from "./StudioLane";
import { downloadBlob, lyricText, ShareButton } from "./song-actions";
import { bufferToMp3, EXAMPLE_NAMES, renderSong, songFileStem } from "./song-engine";
import type { BuiltSong, SongStyle } from "./song-engine";
import { asRelationship, lyricSheet, relLabel, RELATIONSHIPS } from "./lyric-sheet";
import { useChunkBroken } from "./useChunkBroken";

// The eight styles the tool offers; each drives its own STYLE_CONFIG sound,
// and each chip's play mark auditions it with a 2-second render.
const STYLES: SongStyle[] = [
  "classic",
  "funny",
  "rock",
  "pop",
  "edm",
  "lullaby",
  "jazz",
  "acoustic",
];

type Props = {
  uiStrings: UiStrings;
  initialName?: string;
  initialStyle?: string;
};

type Phase = "idle" | "working" | "done" | "error";

export default function SongMaker({ uiStrings: t, initialName = "", initialStyle = "classic" }: Props) {
  const [name, setName] = useState(initialName);
  const [relationship, setRelationship] = useState("");
  const [style, setStyle] = useState<SongStyle>(
    (STYLES as string[]).includes(initialStyle) ? (initialStyle as SongStyle) : "classic",
  );
  const [detail, setDetail] = useState("");
  const [phase, setPhase] = useState<Phase>("idle");
  const [song, setSong] = useState<BuiltSong | null>(null);
  const [failed, setFailed] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [position, setPosition] = useState(0);
  const [startToken, setStartToken] = useState(0);
  const [studioOfferVisible, setStudioOfferVisible] = useState(false);
  const [mp3Busy, setMp3Busy] = useState(false);
  const [mp3Error, setMp3Error] = useState(false);
  const [stylePreview, setStylePreview] = useState<SongStyle | null>(null);
  const [sample, setSample] = useState<"idle" | "working" | "playing" | "auth" | "limit" | "error">("idle");
  const chunkBroken = useChunkBroken();
  const [pickedNone, setPickedNone] = useState(false);
  const [previewEnded, setPreviewEnded] = useState(false);
  const [signedIn, setSignedIn] = useState(false);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const nameInputRef = useRef<HTMLInputElement | null>(null);
  const styleAudioRef = useRef<HTMLAudioElement | null>(null);
  const sampleAudioRef = useRef<HTMLAudioElement | null>(null);

  const value = name.trim();
  const clean = useMemo(
    () => (value ? value.charAt(0).toUpperCase() + value.slice(1) : ""),
    [value],
  );
  const relSalutation = relationship ? relLabel(relationship, t) : "";

  // The words the sheet sings: the shared lyric sheet, so this tool and the
  // lyrics page always agree on what the song says.
  const lines = useMemo(
    () => (clean ? lyricSheet(clean, style, relationship, detail, t) : []),
    [clean, detail, relationship, style, t],
  );

  const withNameMark = useCallback(
    (line: string) => {
      const token =
        clean && line.includes(clean)
          ? clean
          : relSalutation && line.includes(relSalutation)
            ? relSalutation
            : "";
      if (!token) return line;
      const at = line.indexOf(token);
      return (
        <>
          {line.slice(0, at)}
          <mark className="ss-lyric-name">{token}</mark>
          {line.slice(at + token.length)}
        </>
      );
    },
    [clean, relSalutation],
  );

  // The one primary: renders the song in the browser. Not ready, a press
  // still answers by pointing at the name field.
  const go = useCallback(
    async (raw?: string, styleOverride?: SongStyle) => {
      const next = (raw ?? name).trim();
      if (!next) {
        // A blank press is a finished validation outcome: point at the name
        // field and answer with the hint, not a silent no-op.
        nameInputRef.current?.focus();
        setPhase("done");
        return;
      }
      setFailed(false);
      setMp3Error(false);
      setPhase("working");
      try {
        const built = await renderSong(next, styleOverride ?? style, "en");
        setSong(built);
        setPosition(0);
        setPhase("done");
      } catch {
        setSong(null);
        setFailed(true);
        setPhase("error");
      }
    },
    [name, style],
  );

  const goRef = useRef(go);
  useEffect(() => {
    goRef.current = go;
  }, [go]);
  const styleRef = useRef(style);
  useEffect(() => {
    styleRef.current = style;
  }, [style]);

  // When a song lands we load it and start it — the press was the play request.
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !song) return;
    audio.src = song.url;
    void audio.play().catch(() => setPlaying(false));
  }, [song]);

  // The say-hint and the unlock card follow the session: a signed-in
  // visitor's words are woven into the full-version lyrics server-side, a
  // signed-out visitor hears them in the free preview's detail line only.
  useEffect(() => {
    fetch("/api/auth/me", { credentials: "same-origin", headers: { accept: "application/json" } })
      .then((res) => res.json().catch(() => null))
      .then((data: { signedIn?: boolean } | null) => setSignedIn(Boolean(data?.signedIn)))
      .catch(() => setSignedIn(false));
  }, []);

  const onToggle = useCallback(() => {
    const audio = audioRef.current;
    if (!audio || !song) return;
    if (audio.paused) void audio.play().catch(() => undefined);
    else audio.pause();
  }, [song]);

  const onSeek = useCallback(
    (fraction: number) => {
      const audio = audioRef.current;
      if (!audio || !song || !(song.totalDuration > 0)) return;
      audio.currentTime = Math.min(Math.max(fraction, 0), 1) * song.totalDuration;
    },
    [song],
  );

  // Style audition: a short local render of that style with a sample name —
  // instant, and it never leaves the browser.
  const playStyle = useCallback(
    (pick: SongStyle) => {
      const audio = styleAudioRef.current;
      if (!audio) return;
      if (stylePreview === pick && !audio.paused) {
        audio.pause();
        return;
      }
      setStylePreview(pick);
      renderSong(EXAMPLE_NAMES[0] ?? "Mateo", pick, "en", { auditionSeconds: 2 })
        .then((built) => {
          audio.src = built.url;
          return audio.play();
        })
        .then(() => undefined)
        .catch(() => setStylePreview(null));
    },
    [stylePreview],
  );

  const tryAnotherStyle = useCallback(() => {
    const pick: SongStyle = style === "funny" ? "classic" : "funny";
    setStyle(pick);
    void goRef.current(undefined, pick);
  }, [style]);

  // The free MP3: encode what the browser just rendered.
  const downloadMp3 = useCallback(async () => {
    const current = song;
    if (!current || !current.buffer || mp3Busy) return;
    setMp3Busy(true);
    setMp3Error(false);
    try {
      const mp3 = await bufferToMp3(current.buffer);
      downloadBlob(mp3, `${songFileStem(value)}-birthday-song.mp3`);
    } catch {
      setMp3Error(true);
    } finally {
      setMp3Busy(false);
    }
  }, [mp3Busy, song, value]);

  const downloadLyrics = useCallback(() => {
    if (!clean || lines.length === 0) return;
    const dedication = formatMessage(t.lyricsDedication, { name: clean });
    downloadBlob(
      new Blob([lyricText(t, lines, dedication)], { type: "text/plain;charset=utf-8" }),
      `${songFileStem(value)}-lyrics.txt`,
    );
  }, [clean, lines, t, value]);

  // The 10-second real-voice sample: the cloud lane, 2 a day, sign-in.
  const runSample = useCallback(async () => {
    const audio = sampleAudioRef.current;
    if (!audio || sample === "working") return;
    if (sample === "playing") {
      audio.pause();
      return;
    }
    if (!clean) {
      nameInputRef.current?.focus();
      return;
    }
    setSample("working");
    try {
      const response = await fetch("/api/song/sample", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: clean,
          style,
          relationship,
          detail: detail.trim(),
          language: "en",
        }),
      });
      if (response.status === 401) {
        setSample("auth");
        return;
      }
      if (response.status === 429) {
        setSample("limit");
        return;
      }
      if (!response.ok) {
        setSample("error");
        return;
      }
      const data = (await response.json()) as { audio_url?: string };
      if (!data.audio_url) {
        setSample("error");
        return;
      }
      audio.src = data.audio_url;
      setSample("playing");
      await audio.play();
    } catch {
      setSample("error");
    }
  }, [clean, detail, relationship, sample, style]);

  // A sample card (P53) fills the form with its name and sings at once.
  useEffect(() => {
    const onFill = (event: Event) => {
      const fill = (event as CustomEvent<{ name?: string; style?: string; relationship?: string }>).detail;
      if (!fill || typeof fill.name !== "string") return;
      // A card that names no style keeps the visitor's own pick: a chip
      // never resets a style the visitor chose.
      const pick =
        typeof fill.style === "string" && (STYLES as string[]).includes(fill.style)
          ? (fill.style as SongStyle)
          : styleRef.current;
      if (typeof fill.style === "string") setStyle(pick);
      setName(fill.name);
      const rel = asRelationship(fill.relationship);
      if (rel) setRelationship(rel);
      void goRef.current(fill.name, pick);
    };
    window.addEventListener("songmaker-fill", onFill);
    return () => window.removeEventListener("songmaker-fill", onFill);
  }, []);

  // A shared link restores the name, style and who; a credit return starts
  // the studio lane.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("credit")) setStartToken((token) => token + 1);
    const shared = params.get("name");
    if (!shared) return;
    const styleParam = params.get("style") ?? "";
    const pick = (STYLES as string[]).includes(styleParam) ? (styleParam as SongStyle) : "classic";
    setName(shared);
    setStyle(pick);
    const who = asRelationship(params.get("who"));
    if (who) setRelationship(who);
    void goRef.current(shared, pick);
  }, []);

  const ready = value.length > 0;
  const rootState =
    phase === "idle" ? "idle" : phase === "working" ? "working" : phase === "error" ? "error" : "success";
  const showOffer = Boolean(song) && !studioOfferVisible;

  const offer = {
    id: "song-1-result",
    tierId: "song-1",
    button: t.offerButton,
    terms: t.offerTerms,
    href: "/api/pay/checkout?plan=song-1",
  };

  // The sheet's lines light as the song passes them, on the same scale the
  // player's candles use.
  const lineClass = (index: number) => {
    if (!song || !(song.totalDuration > 0)) return undefined;
    const share = 1 / Math.max(lines.length, 1);
    const progress = position / song.totalDuration;
    if (progress >= (index + 1) * share) return "is-sung";
    if (progress >= index * share) return "is-now";
    return undefined;
  };

  return (
    <section
      id="song-maker"
      className="ss-song-maker"
      data-capability="free-browser-birthday-song"
      data-operation="tool-spec"
      data-state={rootState}
    >
      <ToolFrame
        id="song-maker-tool"
        label={t.resultTitle}
        state={rootState}
        input={
          <div className="ss-song-form">
            {chunkBroken ? (
              <p className="ss-note" role="alert">
                {t.chunkBrokenNote}{" "}
                <button
                  type="button"
                  className="ss-quiet-link"
                  onClick={() => window.location.reload()}
                >
                  {t.chunkReload}
                </button>
              </p>
            ) : null}
            <Field label={t.fieldNameWho} htmlFor="song-name">
              <input
                ref={nameInputRef}
                id="song-name"
                className="ss-input"
                type="text"
                value={name}
                maxLength={40}
                placeholder={t.namePlaceholder}
                onChange={(event) => setName(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") void go();
                }}
                data-tool-input="name"
              />
            </Field>
            <section className="ss-form-section" aria-label={t.relSectionTitle}>
              <span className="ss-chips-label">{t.relSectionTitle}</span>
              <div className="ss-chips-row" role="radiogroup" aria-label={t.relSectionTitle} data-tool-input="relationship">
                {RELATIONSHIPS.map((rel) => {
                  const label = relLabel(rel, t);
                  const on = relationship === rel;
                  return (
                    <label key={rel} className={`ss-chip${on ? " is-on" : ""}`}>
                      <input
                        className="ss-radio"
                        type="radio"
                        name="song-relationship"
                        value={rel}
                        checked={on}
                        onChange={() => {
                          setRelationship(rel);
                          setPickedNone(false);
                        }}
                      />
                      <span>{label}</span>
                    </label>
                  );
                })}
                <label className="ss-chip">
                  <input
                    className="ss-radio"
                    type="radio"
                    name="song-relationship"
                    value=""
                    checked={relationship === "" && pickedNone}
                    onChange={() => {
                      setRelationship("");
                      setPickedNone(true);
                    }}
                  />
                  <span>{t.relNone}</span>
                </label>
              </div>
              <p className="ss-field-hint">{t.relSectionHint}</p>
            </section>
            <Field label={t.fieldSay} htmlFor="song-detail">
              <input
                id="song-detail"
                className="ss-input"
                type="text"
                value={detail}
                maxLength={140}
                placeholder={t.sayPlaceholder}
                onChange={(event) => setDetail(event.target.value)}
                data-tool-input="detail"
              />
            </Field>
            <p className="ss-field-hint">{signedIn ? t.sayHint : t.sayHintSignedOut}</p>
            <p className="ss-field-hint">{t.tipCard}</p>
            <div className="ss-style-group">
              <span className="ss-chips-label">{t.fieldStyle}</span>
              <div className="ss-style-row" role="radiogroup" aria-label={t.fieldStyle} data-tool-input="style">
                {STYLES.map((pick) => {
                  const label = styleLabelFor(t, pick);
                  const on = style === pick;
                  return (
                    <label key={pick} className={`ss-style-chip${on ? " is-on" : ""}`}>
                      <input
                        className="ss-radio"
                        type="radio"
                        name="song-style"
                        value={pick}
                        checked={on}
                        onChange={() => setStyle(pick)}
                        aria-label={label}
                      />
                      <span>{label}</span>
                      <button
                        type="button"
                        className="ss-mini-play"
                        data-playing={stylePreview === pick ? "" : undefined}
                        aria-label={formatMessage(t.stylePreviewAria, { style: label })}
                        onClick={() => playStyle(pick)}
                      >
                        <span aria-hidden="true">{stylePreview === pick ? "■" : "▶"}</span>
                      </button>
                    </label>
                  );
                })}
              </div>
            </div>
            <audio
              ref={styleAudioRef}
              preload="none"
              hidden={true}
              onEnded={() => setStylePreview(null)}
              onPause={() => setStylePreview(null)}
            />
            <PrimaryAction
              onClick={() => void go()}
              aria-busy={phase === "working"}
              data-tool-primary={true}
            >
              {phase === "working" ? t.working : t.singAction}
            </PrimaryAction>
            {!ready ? <p className="ss-hint">{t.singNotReady}</p> : null}
            <p className="ss-sing-micro">{t.singMicro}</p>
            {failed && phase === "error" ? (
              <p className="ss-note" role="alert">
                {t.singError}
              </p>
            ) : null}
          </div>
        }
        result={
          song ? (
            <figure className="ss-result" data-tool-output="result">
              <audio
                ref={audioRef}
                src={song.url}
                preload="auto"
                hidden={true}
                onPlay={() => setPlaying(true)}
                onPause={() => setPlaying(false)}
                onTimeUpdate={(event) => setPosition(event.currentTarget.currentTime)}
                onEnded={() => {
                  setPlaying(false);
                  setPreviewEnded(true);
                }}
              />
              <CandlePlayer
                uiStrings={t}
                playing={playing}
                position={position}
                duration={song.totalDuration}
                fractions={song.thresholds}
                onToggle={onToggle}
                onSeek={onSeek}
              />
              <ol className="ss-lyric-sheet">
                {lines.map((line, index) => (
                  <li key={`${index}-${line.slice(0, 12)}`} className={lineClass(index)}>
                    {withNameMark(line)}
                  </li>
                ))}
                <li className="ss-lyric-locked" title={t.lyricLocked}>
                  <span aria-hidden="true">🔒</span> {t.lyricLocked}
                </li>
              </ol>
              <div className="ss-result-actions">
                <button type="button" className="ss-secondary" onClick={tryAnotherStyle}>
                  {t.tryAnotherStyle}
                </button>
                <button
                  type="button"
                  className="ss-secondary"
                  onClick={() => void downloadMp3()}
                  aria-busy={mp3Busy}
                  data-tool-download="mp3"
                >
                  {mp3Busy ? t.mp3Working : t.downloadMp3}
                </button>
                <button type="button" className="ss-secondary" onClick={downloadLyrics} data-tool-download="txt">
                  {t.downloadLyrics}
                </button>
                <ShareButton t={t} name={clean} extra={{ capability: "free-browser-birthday-song", style, who: relationship }} />
              </div>
              {mp3Error ? (
                <p className="ss-note" role="alert">
                  {t.mp3Error}
                </p>
              ) : null}
              <div className="ss-sample-row" data-sample-state={sample}>
                <button
                  type="button"
                  className="ss-secondary ss-sample-button"
                  onClick={() => void runSample()}
                  aria-busy={sample === "working"}
                  data-tool-action="sample"
                >
                  {sample === "working" ? t.sampleWorking : sample === "playing" ? t.sampleStop : t.sampleButton}
                </button>
                <audio
                  ref={sampleAudioRef}
                  preload="none"
                  hidden={true}
                  onEnded={() => setSample("idle")}
                  onPause={() => setSample((current) => (current === "playing" ? "idle" : current))}
                />
                {sample === "auth" ? <p className="ss-note">{t.sampleAuth}</p> : null}
                {sample === "limit" ? <p className="ss-note">{t.sampleLimit}</p> : null}
                {sample === "error" ? (
                  <p className="ss-note" role="alert">
                    {t.sampleError}
                  </p>
                ) : null}
              </div>
              {previewEnded ? (
                <aside
                  className="ss-unlock-card"
                  data-unlock-state={signedIn ? "signed-in" : "signed-out"}
                  data-tool-output="unlock"
                >
                  <h3 className="ss-unlock-title">{t.unlockTitle}</h3>
                  <p className="ss-unlock-body">{t.unlockBody}</p>
                  {signedIn ? null : (
                    <a
                      className="ss-unlock-cta"
                      href="/api/auth/google/start?returnTo=%2F"
                      data-shipsite-google-login="true"
                    >
                      {t.unlockCta}
                    </a>
                  )}
                </aside>
              ) : null}
              {showOffer ? (
                <OfferCard
                  moment="result"
                  offer={offer}
                  title={t.offerTitle}
                  bullets={[t.offerBullet1, t.offerBullet2, t.offerBullet3]}
                />
              ) : null}
              <figcaption className="ss-file-note">{t.fileNote}</figcaption>
            </figure>
          ) : phase === "done" && !value ? (
            <p className="ss-note" data-tool-output="result" role="status">
              {t.singNotReady}
            </p>
          ) : (
            <p className="ss-note ss-result-empty" data-state="empty">
              {t.resultHint}
            </p>
          )
        }
      />
      <StudioLane
        uiStrings={t}
        name={clean}
        style={style}
        relationship={relationship}
        about={detail}
        startToken={startToken}
        onOfferVisible={setStudioOfferVisible}
      />
    </section>
  );
}
