"use client";

// The home tool: the browser birthday-song maker. The visitor types a
// name, picks a style, and the song renders offline in their browser
// (song-engine.ts) — nothing uploads, and the song is ready in a couple
// of seconds, name sung at the "dear" line. The brief fold ("who it is
// for + one line about them") is the paid path: pressing sing with the
// brief filled also fires the studio lane (StudioLane.tsx), which
// renders the full sung song on the caller's song credit. The free path
// never blocks: legal input always sings, and paid answers appear in the
// lane below the result, not on the button.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Field, Fields, PrimaryAction, ToolFrame } from "../Layout";
import { OfferCard } from "../Paywall";
import { formatMessage } from "../../lib/ui-strings";
import type { UiStrings } from "../../lib/ui-strings";
import CandlePlayer from "./CandlePlayer";
import StudioLane from "./StudioLane";
import { downloadBlob, lyricText, ShareButton } from "./song-actions";
import { bufferToMp3, EXAMPLE_NAMES, renderSong, songFileStem } from "./song-engine";
import type { BuiltSong, ErrorCode, Phase, SongStyle } from "./song-engine";

// The pricing contract's entry offer: one full personalized song at
// $3.99, straight to its checkout. The pack is the offer's comparison
// line, never a second card at this moment.
const ENTRY_OFFER = { id: "personalized-intro", tierId: "personalized", href: "/api/pay/checkout?plan=personalized" };

export default function SongMaker({
  uiStrings: t,
  initialName = "",
  initialStyle = "classic",
}: {
  uiStrings: UiStrings;
  initialName?: string;
  initialStyle?: SongStyle;
}) {
  const [name, setName] = useState(initialName);
  const [style, setStyle] = useState<SongStyle>(initialStyle === "funny" ? "funny" : "classic");
  const [phase, setPhase] = useState<Phase | "error">("idle");
  const [song, setSong] = useState<BuiltSong | null>(null);
  const [error, setError] = useState<ErrorCode | null>(null);
  const [playing, setPlaying] = useState(false);
  const [position, setPosition] = useState(0);
  const [briefOpen, setBriefOpen] = useState(false);
  const [relationship, setRelationship] = useState("");
  const [about, setAbout] = useState("");
  const [startToken, setStartToken] = useState(0);
  const [studioOfferVisible, setStudioOfferVisible] = useState(false);
  const [showResultOffer, setShowResultOffer] = useState(false);
  const [mp3Busy, setMp3Busy] = useState(false);
  const [mp3Error, setMp3Error] = useState(false);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const nameInputRef = useRef<HTMLInputElement | null>(null);

  // A shared link carries the name and style: /?name=Sam&style=funny
  // restores the song the sender heard.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const sharedName = params.get("name");
    if (sharedName) setName(sharedName.trim().slice(0, 40));
    const sharedStyle = params.get("style");
    if (sharedStyle === "funny" || sharedStyle === "classic") setStyle(sharedStyle);
  }, []);

  const clean = name.trim();
  const ready = clean.length > 0;
  const briefActive = relationship !== "" || about.trim() !== "";

  const go = useCallback(
    (raw?: string) => {
      const value = (raw ?? name).trim();
      if (!value) {
        nameInputRef.current?.focus();
        return;
      }
      if (phase === "working") return;
      setError(null);
      setMp3Error(false);
      setShowResultOffer(false);
      setPhase("working");
      renderSong(value, style, "en")
        .then((built) => {
          setSong(built);
          setPhase("playing");
          setPlaying(true);
          const active = relationship !== "" || about.trim() !== "";
          if (active) setStartToken((token) => token + 1);
          else setShowResultOffer(true);
        })
        .catch(() => {
          setPhase("error");
          setError("render");
        });
    },
    [about, name, phase, relationship, style],
  );

  // P53: the example stays enabled after a run and restarts the flow
  // with the sample name.
  const loadExample = useCallback(() => {
    const current = name.trim();
    const index = EXAMPLE_NAMES.indexOf(current);
    const pick = EXAMPLE_NAMES[(index + 1) % EXAMPLE_NAMES.length] ?? EXAMPLE_NAMES[0]!;
    setName(pick);
    go(pick);
  }, [go, name]);

  const onToggle = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) {
      audio.play().catch(() => undefined);
    } else {
      audio.pause();
    }
  }, []);

  const onSeek = useCallback((fraction: number) => {
    const audio = audioRef.current;
    if (audio && Number.isFinite(audio.duration) && audio.duration > 0) {
      audio.currentTime = fraction * audio.duration;
    }
  }, []);

  const downloadMp3 = useCallback(async () => {
    const current = song;
    if (!current?.buffer || mp3Busy) return;
    setMp3Busy(true);
    setMp3Error(false);
    try {
      const mp3 = await bufferToMp3(current.buffer);
      downloadBlob(mp3, `${songFileStem(current.name)}-birthday-song.mp3`);
    } catch {
      setMp3Error(true);
    }
    setMp3Busy(false);
  }, [mp3Busy, song]);

  const downloadLyrics = useCallback(() => {
    if (!clean) return;
    const text = lyricText(t, lines);
    const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
    downloadBlob(blob, `${songFileStem(clean)}-lyrics.txt`);
  }, [clean, t]);

  const lines = useMemo(
    () => [
      formatMessage(t.lyricLine1, { name: clean }),
      formatMessage(t.lyricLine2, { name: clean }),
      formatMessage(t.lyricLine3, { name: clean }),
      formatMessage(t.lyricLine4, { name: clean }),
    ],
    [clean, t],
  );

  const withNameMark = useCallback(
    (line: string) => {
      const at = line.indexOf(clean);
      if (at < 0) return line;
      return (
        <>
          {line.slice(0, at)}
          <mark className="ss-lyric-name">{clean}</mark>
          {line.slice(at + clean.length)}
        </>
      );
    },
    [clean],
  );

  const rootState =
    phase === "idle" ? "idle" : phase === "error" ? "error" : phase === "working" ? "working" : "result";
  const offer = {
    id: ENTRY_OFFER.id,
    tierId: ENTRY_OFFER.tierId,
    button: t.offerButton,
    terms: t.offerTerms,
    href: ENTRY_OFFER.href,
  };

  return (
    <section
      className="ss-song"
      id="song-maker"
      data-capability="browser-birthday-song"
      data-operation="tool-spec"
      data-state={rootState}
    >
      <ToolFrame
        id="birthday-song"
        label={t.resultTitle}
        state={rootState}
        input={
          <>
            <Fields columns={2}>
              <Field label={t.fieldName} htmlFor="song-name">
                <input
                  ref={nameInputRef}
                  id="song-name"
                  className="ss-field-input"
                  data-tool-input="name"
                  maxLength={40}
                  autoComplete="off"
                  placeholder={t.namePlaceholder}
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      go();
                    }
                  }}
                />
                <p className="ss-prompt">{t.promptLine}</p>
              </Field>
              <Field label={t.fieldStyle} htmlFor="song-style">
                <span className="ss-select-wrap">
                  <select
                    id="song-style"
                    className="ss-field-select"
                    data-tool-input="style"
                    value={style}
                    onChange={(event) => setStyle(event.target.value === "funny" ? "funny" : "classic")}
                  >
                    <option value="classic">{t.styleClassic}</option>
                    <option value="funny">{t.styleFunny}</option>
                  </select>
                </span>
              </Field>
            </Fields>
            <div className="capability-actions">
              <PrimaryAction
                aria-disabled={!ready || phase === "working"}
                hint={ready ? undefined : t.singNotReady}
                aria-busy={phase === "working" || undefined}
                onClick={() => go()}
              >
                {phase === "working" ? t.working : ready ? t.singAction : t.singNotReady}
              </PrimaryAction>
              <button type="button" className="ss-chip" onClick={loadExample} title={t.exampleCredit}>
                {t.exampleButton}
              </button>
            </div>
            <div className="ss-tool-more">
              <button
                type="button"
                className="ss-quiet-link"
                aria-expanded={briefOpen}
                aria-controls="song-brief"
                onClick={() => setBriefOpen((open) => !open)}
              >
                {t.briefFold}
              </button>
              {briefOpen ? (
                <div className="ss-brief" id="song-brief">
                  <p className="ss-note">{t.briefFoldHint}</p>
                  <Fields columns={2}>
                    <Field label={t.fieldRelationship} htmlFor="song-relationship">
                      <span className="ss-select-wrap">
                        <select
                          id="song-relationship"
                          className="ss-field-select"
                          data-tool-input="relationship"
                          value={relationship}
                          onChange={(event) => setRelationship(event.target.value)}
                        >
                          <option value="">{t.relPick}</option>
                          <option value={t.relMum}>{t.relMum}</option>
                          <option value={t.relDad}>{t.relDad}</option>
                          <option value={t.relGrandma}>{t.relGrandma}</option>
                          <option value={t.relGrandpa}>{t.relGrandpa}</option>
                          <option value={t.relFriend}>{t.relFriend}</option>
                          <option value={t.relFamily}>{t.relFamily}</option>
                          <option value={t.relChild}>{t.relChild}</option>
                          <option value={t.relColleague}>{t.relColleague}</option>
                        </select>
                      </span>
                    </Field>
                    <Field label={t.fieldAbout} htmlFor="song-about">
                      <textarea
                        id="song-about"
                        className="ss-field-input"
                        data-tool-input="about"
                        maxLength={140}
                        rows={2}
                        placeholder={t.aboutPlaceholder}
                        value={about}
                        onChange={(event) => setAbout(event.target.value.slice(0, 140))}
                      />
                      <p className="ss-prompt">{formatMessage(t.aboutChars, { n: 140 - about.length })}</p>
                    </Field>
                  </Fields>
                </div>
              ) : null}
            </div>
            {error === "render" ? <p className="ss-error">{t.errorRender}</p> : null}
          </>
        }
        result={
          song ? (
            <figure className="ss-result" data-tool-output="">
              <audio
                ref={audioRef}
                src={song.url}
                preload="metadata"
                onPlay={() => setPlaying(true)}
                onPause={() => setPlaying(false)}
                onEnded={() => setPlaying(false)}
                onTimeUpdate={(event) => setPosition(event.currentTarget.currentTime)}
              />
              <CandlePlayer
                uiStrings={t}
                playing={playing}
                position={position}
                duration={song.totalDuration}
                fractions={song.thresholds.map((second) => second / song.totalDuration)}
                onToggle={onToggle}
                onSeek={onSeek}
              />
              <div className="ss-lyric-sheet" data-lyrics="">
                {lines.map((line, index) => {
                  const startAt = song.thresholds[index];
                  const endAt = song.thresholds[index + 1] ?? song.totalDuration + 1;
                  const now = position >= startAt && position < endAt;
                  const sung = position >= startAt;
                  return (
                    <p key={`${line}-${index}`} className={`ss-lyric${now ? " is-now" : sung ? " is-sung" : ""}`}>
                      {withNameMark(line)}
                    </p>
                  );
                })}
              </div>
              <div className="ss-actions">
                <button type="button" className="ss-secondary" aria-busy={mp3Busy} onClick={() => void downloadMp3()}>
                  {mp3Busy ? t.mp3Working : t.downloadMp3}
                </button>
                <button type="button" className="ss-secondary" onClick={downloadLyrics}>
                  {t.downloadLyrics}
                </button>
                <ShareButton t={t} name={clean} extra={{ capability: "browser-birthday-song", style }} />
              </div>
              <p className="ss-note">{t.fileNote}</p>
              {mp3Error ? <p className="ss-error">{t.mp3Error}</p> : null}
              {!briefActive && showResultOffer && !studioOfferVisible ? (
                <OfferCard
                  moment="result"
                  offer={offer}
                  title={t.offerTitle}
                  bullets={[t.offerBullet1, t.offerBullet2, t.offerBullet3]}
                />
              ) : null}
            </figure>
          ) : (
            <p className="ss-note ss-result-empty">{t.resultHint}</p>
          )
        }
      />
      <StudioLane
        uiStrings={t}
        name={clean}
        style={style}
        relationship={relationship}
        about={about}
        startToken={startToken}
        onOfferVisible={setStudioOfferVisible}
      />
    </section>
  );
}
