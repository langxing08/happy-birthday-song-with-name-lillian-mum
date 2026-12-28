"use client";

// The home tool: the birthday-song maker. The visitor types a name, picks
// a style, and the free sung preview is made on our server (the name and
// style go to /api/vocal and the singing service; a ~20-second sung file
// comes back — the owner's decision 2026-12: the free lane is server-side,
// never presented as "made in your browser"). If the singing service is
// unreachable, P45 keeps the tool working: a synthetic preview renders
// locally, honestly labelled as a placeholder, so legal input always sings.
// The free ~20-second preview is custom and free for every visitor: the
// name, the picked relationship ("dear Mum") and the line about them are
// sung in it, with no sign-in or credit prompt. The full-length song is the
// optional upsell: the studio lane (StudioLane.tsx) renders it on the
// caller's song credit only when the visitor asks for it.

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

// One sung preview from the site's own server lane: POST /api/vocal,
// then poll until the job delivers (bounded to a short budget, so the
// visitor always gets a terminal state quickly — a slower lane falls
// through to the local synthetic render instead of hanging). Resolves
// with a BuiltSong whose url is the site's own audio route; throws when
// lane is unconfigured, rate-limited, failed or too slow, so the caller
// can fall back to the local synthetic render.
const POLL_STEP_MS = 3_000;
const POLL_BUDGET_MS = 10_000;

type Stage = "writing" | "queued" | "singing" | "mixing";
const STAGE_ORDER: Stage[] = ["writing", "queued", "singing", "mixing"];

// The honest stage map for the free lane: the lyrics are written while the
// POST is in flight, the job sits in the queue once the POST answers, the
// singing service works through the first polls and the remaining waits
// are the mix/finishing pass. Bounded and derived from the same polling
// the result itself comes from — never invented progress.
const MIXING_FROM_POLL = 5;

async function requestSungPreview(
  name: string,
  style: SongStyle,
  relationship: string,
  about = "",
  onStage?: (stage: Stage) => void,
): Promise<BuiltSong> {
  onStage?.("writing");
  const post = await fetch("/api/vocal", {
    method: "POST",
    headers: { "content-type": "application/json" },
    // The relationship and the line about them ride along when given and are
    // woven into the free short preview; the name-only request sends "".
    body: JSON.stringify({ name, style, relationship, about: about.slice(0, 140), language: "en" }),
  });
  const posted = (await post.json().catch(() => null)) || null;
  if (!post.ok || !posted?.vocal_id) throw new Error("vocal_unavailable");
  onStage?.("queued");
  const deadline = Date.now() + POLL_BUDGET_MS;
  let poll = 0;
  while (Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, POLL_STEP_MS));
    poll += 1;
    onStage?.(poll < MIXING_FROM_POLL ? "singing" : "mixing");
    const get = await fetch(`/api/vocal?vocal_id=${encodeURIComponent(posted.vocal_id)}`);
    const state = (await get.json().catch(() => null)) || null;
    if (state?.status === "delivered" && state.audio_url) {
      const total = Math.max(1, (Number(state.durationMs) || 20_000) / 1000);
      const fractions: number[] = Array.isArray(state.line_fractions) ? state.line_fractions : [];
      const thresholds = fractions.length ? fractions.map((f) => Math.min(total, Math.max(0, Number(f) * total))) : [0];
      return {
        url: String(state.audio_url),
        duration: total,
        totalDuration: total,
        thresholds,
        speechAt: thresholds[0] ?? 0,
        name,
        lyricLines: Array.isArray(state.lyric_lines) && state.lyric_lines.length ? state.lyric_lines.map(String) : undefined,
        style,
        language: "en",
      };
    }
    if (state?.status === "failed") throw new Error("vocal_failed");
  }
  throw new Error("vocal_timeout");
}

// The pricing contract's entry offer: one full personalized song at
// $3.99, straight to its checkout. The pack is the offer's comparison
// line, never a second card at this moment.
const ENTRY_OFFER = { id: "personalized-intro", tierId: "personalized", href: "/api/pay/checkout?plan=personalized" };

// The three style capsules, in the order the visitor meets them.
const STYLES: SongStyle[] = ["classic", "funny", "rock"];

function asStyle(raw: unknown): SongStyle {
  return raw === "funny" ? "funny" : raw === "rock" ? "rock" : "classic";
}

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
  const [style, setStyle] = useState<SongStyle>(asStyle(initialStyle));
  const [phase, setPhase] = useState<Phase | "error">("idle");
  // Staged generation feedback: which lane stage the free preview is in
  // (writing → queued → singing → mixing), reported by requestSungPreview.
  const [stage, setStage] = useState<Stage | null>(null);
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
  // One shared source for the stage words (same lane vocabulary the paid
  // lane uses), plus the index the stepper derives its states from.
  const stageLabels: Record<Stage, string> = {
    writing: t.paidStageLyrics,
    queued: t.paidStageQueue,
    singing: t.paidStageSing,
    mixing: t.paidStageMix,
  };
  const stageIndex = stage ? STAGE_ORDER.indexOf(stage) : -1;
  const [mp3Busy, setMp3Busy] = useState(false);
  const [mp3Error, setMp3Error] = useState(false);
  const [synthetic, setSynthetic] = useState(false);
  // Style capsule mini-play: which capsule is previewing (busy = the lane
  // is preparing it, error = it did not come back).
  const [stylePreview, setStylePreview] = useState<{ style: SongStyle; busy: boolean; error: boolean } | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const nameInputRef = useRef<HTMLInputElement | null>(null);
  const stylePreviewRef = useRef<HTMLAudioElement | null>(null);

  // A shared link carries the name and style: /?name=Sam&style=funny
  // restores the song the sender heard.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const sharedName = params.get("name");
    if (sharedName) setName(sharedName.trim().slice(0, 40));
    const sharedStyle = params.get("style");
    if (sharedStyle) setStyle(asStyle(sharedStyle));
  }, []);

  // "Make one like this" on the samples section: back-fill the sample's
  // name, style and recipient into the form, preserving whatever the
  // visitor already typed (the button smooth-scrolls back to #song-maker).
  useEffect(() => {
    const fill = (event: Event) => {
      const detail = (event as CustomEvent<{ name?: string; style?: string; relationship?: string }>).detail ?? {};
      if (detail.name) setName(detail.name.trim().slice(0, 40));
      if (detail.style) setStyle(asStyle(detail.style));
      if (detail.relationship) {
        setRelationship(detail.relationship);
        setBriefOpen(true);
      }
      setError(null);
    };
    window.addEventListener("songmaker-fill", fill);
    return () => window.removeEventListener("songmaker-fill", fill);
  }, []);

  const clean = name.trim();
  const ready = clean.length > 0;
  const briefActive = relationship !== "" || about.trim() !== "";

  const go = useCallback(
    async (raw?: string, styleOverride?: SongStyle) => {
      const value = (raw ?? name).trim();
      if (!value) {
        nameInputRef.current?.focus();
        return;
      }
      if (phase === "working") return;
      setError(null);
      setMp3Error(false);
      setPhase("working");
      setStage("writing");
      const finish = (built: BuiltSong, fellBack: boolean) => {
        setStage(null);
        setSynthetic(fellBack);
        setSong(built);
        setPhase("playing");
        setPlaying(true);
        // The short preview is free for every visitor: no credit, no sign-in
        // prompt. The full-length song stays the optional upsell on the card.
        setShowResultOffer(true);
      };
      try {
        finish(
          await requestSungPreview(
            value,
            styleOverride ?? style,
            relationship.trim(),
            about.trim(),
            (s) => setStage(s),
          ),
          false,
        );
      } catch {
        setStage(null);
        // P45: the singing service is unavailable or slow — keep the tool
        // working with the local synthetic render, honestly labelled. The
        // relationship still sits at the dear line, as the server lane does.
        try {
          finish(await renderSong(value, styleOverride ?? style, "en", relationship.trim()), true);
        } catch {
          setPhase("error");
          setError("render");
        }
      }
    },
    [about, name, phase, relationship, style],
  );

  // P53: the example stays enabled after a run and restarts the flow
  // with the sample name.
  const nextExample = useMemo(() => {
    const current = name.trim();
    const index = EXAMPLE_NAMES.indexOf(current);
    return EXAMPLE_NAMES[(index + 1) % EXAMPLE_NAMES.length] ?? EXAMPLE_NAMES[0]!;
  }, [name]);
  const loadExample = useCallback(() => {
    setName(nextExample);
    go(nextExample);
  }, [go, nextExample]);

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

  // Style capsules: a small inline play button lets the visitor hear the
  // style difference before choosing. Each preview is one request to the
  // server lane for a fixed example name — the lane caches by name and
  // style, so repeats play the identical file. Pressing again stops it.
  const playStyle = useCallback(
    (pick: SongStyle) => {
      const previous = stylePreviewRef.current;
      if (previous) {
        previous.pause();
        stylePreviewRef.current = null;
      }
      if (stylePreview && !stylePreview.busy && stylePreview.style === pick) {
        setStylePreview(null);
        return;
      }
      setStylePreview({ style: pick, busy: true, error: false });
      requestSungPreview(EXAMPLE_NAMES[0]!, pick, "")
        .then((built) => {
          const audio = new Audio(built.url);
          audio.onended = () => setStylePreview(null);
          stylePreviewRef.current = audio;
          setStylePreview({ style: pick, busy: false, error: false });
          void audio.play().catch(() => setStylePreview({ style: pick, busy: false, error: true }));
        })
        .catch(() => setStylePreview({ style: pick, busy: false, error: true }));
    },
    [stylePreview],
  );

  const downloadMp3 = useCallback(async () => {
    const current = song;
    if (!current || mp3Busy) return;
    setMp3Busy(true);
    setMp3Error(false);
    try {
      if (current.buffer) {
        const mp3 = await bufferToMp3(current.buffer);
        downloadBlob(mp3, `${songFileStem(current.name)}-birthday-song.mp3`);
      } else {
        // The server lane's file is already encoded (audio/wav) — save it
        // as delivered instead of re-encoding in the browser.
        const res = await fetch(current.url);
        if (!res.ok) throw new Error("audio_fetch_failed");
        const audio = await res.blob();
        downloadBlob(audio, `${songFileStem(current.name)}-birthday-song.wav`);
      }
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

  // Tier A identity: the dear line follows the chosen relationship when one
  // is picked ("Happy birthday dear Mum"); without it the name sits there,
  // exactly the free tier as it ships today.
  const sungLines = song?.lyricLines;
  const lines = useMemo(() => {
    if (sungLines && sungLines.length >= 4) return sungLines;
    const rel = relationship.trim();
    return [
      formatMessage(t.lyricLine1, { name: clean }),
      formatMessage(t.lyricLine2, { name: clean }),
      formatMessage(t.lyricLine3, { name: rel || clean }),
      formatMessage(t.lyricLine4, { name: clean }),
    ];
  }, [clean, relationship, sungLines, t]);

  const withNameMark = useCallback(
    (line: string) => {
      const token = relationship.trim() || clean;
      const at = line.indexOf(token);
      if (at < 0 || !token) return line;
      return (
        <>
          {line.slice(0, at)}
          <mark className="ss-lyric-name">{token}</mark>
          {line.slice(at + token.length)}
        </>
      );
    },
    [clean, relationship],
  );

  const styleLabel = (pick: SongStyle) =>
    pick === "classic" ? t.styleClassic : pick === "funny" ? t.styleFunny : t.styleRock;

  // The recipient quick capsules: the four common choices, visible by
  // default. Each holds the same localized value the "More options" select
  // lists, so the two stay one field (either can change the other's state).
  const quickRels: { who: string; label: string }[] = [
    { who: "mum", label: t.relMum },
    { who: "dad", label: t.relDad },
    { who: "friend", label: t.relFriend },
    { who: "child", label: t.relChild },
  ];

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
      data-capability="browser-name-song"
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
              <Field label={t.fieldNameWho} htmlFor="song-name">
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
                <div className="ss-maker-group ss-maker-who">
                  <span className="ss-chips-label" id="song-recipient-label">{t.fieldRelationship}</span>
                  <div className="ss-chips" role="radiogroup" aria-labelledby="song-recipient-label" id="song-recipient">
                    {quickRels.map((option) => (
                      <label key={option.who} className={`ss-chip${relationship === option.label ? " is-on" : ""}`}>
                        <input
                          type="radio"
                          name="song-recipient"
                          className="ss-radio"
                          data-tool-input="recipient"
                          value={option.who}
                          checked={relationship === option.label}
                          // Clicking the picked chip again deselects it (name only sung).
                          onClick={() => setRelationship(relationship === option.label ? "" : option.label)}
                        />
                        <span>{option.label}</span>
                      </label>
                    ))}
                  </div>
                  <p className="ss-caption">{t.whoCaption}</p>
                </div>
                {clean && phase === "idle" ? (
                  <p className="ss-example-lyric" aria-hidden="true">
                    {formatMessage(t.exampleLyric, { name: relationship.trim() || clean })}
                  </p>
                ) : null}
              </Field>
              <div className="ss-field ss-maker-side">
              <div className="ss-maker-group">
                <span className="ss-chips-label" id="song-style-label">{t.fieldStyle}</span>
                {/* One accessible select mirrors the visible chips two ways:
                    the chips set it through the style state, it sets the chips
                    on change. The chips stay the primary UI. */}
                <select
                  className="ss-visually-hidden"
                  data-tool-input="style"
                  aria-label={t.fieldStyle}
                  value={style}
                  onChange={(event) => setStyle(asStyle(event.target.value))}
                >
                  {STYLES.map((pick) => (
                    <option key={pick} value={pick}>{styleLabel(pick)}</option>
                  ))}
                </select>
                <div className="ss-chips" role="radiogroup" aria-labelledby="song-style-label" id="song-style">
                  {STYLES.map((pick) => (
                    <label key={pick} className={`ss-chip ss-style-chip${style === pick ? " is-on" : ""}`}>
                      <input
                        type="radio"
                        name="song-style"
                        className="ss-radio"
                        value={pick}
                        checked={style === pick}
                        onChange={() => setStyle(pick)}
                      />
                      <span>{styleLabel(pick)}</span>
                      <button
                        type="button"
                        className="ss-mini-play"
                        data-playing={stylePreview?.style === pick && !stylePreview.busy ? "" : undefined}
                        title={
                          stylePreview?.style === pick && !stylePreview.busy
                            ? t.stylePreviewPlaying
                            : formatMessage(t.stylePreviewAria, { style: styleLabel(pick) })
                        }
                        aria-label={
                          stylePreview?.style === pick && !stylePreview.busy
                            ? t.stylePreviewPlaying
                            : formatMessage(t.stylePreviewAria, { style: styleLabel(pick) })
                        }
                        onClick={(event) => {
                          event.preventDefault();
                          void playStyle(pick);
                        }}
                      >
                        {stylePreview?.busy && stylePreview.style === pick
                          ? "…"
                          : stylePreview?.style === pick && !stylePreview.busy
                            ? "■"
                            : "▶"}
                      </button>
                    </label>
                  ))}
                </div>
                {stylePreview?.error ? <p className="ss-hint">{t.stylePreviewError}</p> : null}
              </div>
              </div>
            </Fields>
            <div className="capability-actions">
              <PrimaryAction
                data-jtbd-action="sing-free-preview"
                aria-disabled={!ready || phase === "working"}
                hint={ready ? undefined : t.singNotReady}
                aria-busy={phase === "working" || undefined}
                onClick={() => go()}
              >
                {phase === "working" ? (
                  <span className="ss-working">
                    <span className="ss-spinner" aria-hidden="true" />
                    {stage ? stageLabels[stage] : t.working}
                  </span>
                ) : ready ? (
                  t.singAction
                ) : (
                  t.singNotReady
                )}
              </PrimaryAction>
              <button type="button" className="ss-chip" onClick={loadExample} title={t.exampleCredit}>
                {formatMessage(t.exampleButton, { name: nextExample })}
              </button>
            </div>
            {phase === "working" && stage ? (
              <ol className="ss-stages" aria-live="polite">
                {STAGE_ORDER.map((s, i) => (
                  <li
                    key={s}
                    className={
                      s === stage
                        ? "ss-stage-chip is-now"
                        : i < stageIndex
                          ? "ss-stage-chip is-done"
                          : "ss-stage-chip"
                    }
                    aria-current={s === stage ? "step" : undefined}
                  >
                    {stageLabels[s]}
                  </li>
                ))}
              </ol>
            ) : null}
            {ready && phase === "idle" ? (
              <p className="ss-tip-card" role="note">{t.tipCard}</p>
            ) : null}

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
                      <p className="ss-prompt">{t.relationshipHint}</p>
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
                      <p className="ss-prompt">{t.aboutHint}</p>
                      <p className="ss-prompt">{formatMessage(t.aboutChars, { n: 140 - about.length })}</p>
                    </Field>
                  </Fields>
                </div>
              ) : null}
            </div>
            {error === "render" ? (
              <div className="ss-error-row">
                <p className="ss-error">{t.errorRetry}</p>
                <button type="button" className="ss-secondary" onClick={() => go()}>
                  {t.retryButton}
                </button>
              </div>
            ) : null}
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
                <button
                  type="button"
                  className="ss-secondary"
                  onClick={() => {
                    const audio = audioRef.current;
                    if (!audio) return;
                    audio.currentTime = 0;
                    void audio.play().catch(() => {});
                  }}
                >
                  {t.playAgain}
                </button>
                <button
                  type="button"
                  className="ss-secondary"
                  onClick={() => {
                    const next = STYLES[(STYLES.indexOf(style) + 1) % STYLES.length];
                    setStyle(next);
                    void go(undefined, next);
                  }}
                >
                  {t.tryAnotherStyle}
                </button>
                <button type="button" className="ss-secondary" aria-busy={mp3Busy} data-tool-download="mp3" onClick={() => void downloadMp3()}>
                  {mp3Busy ? t.mp3Working : t.downloadMp3}
                </button>
                <button type="button" className="ss-secondary" data-tool-download="txt" onClick={downloadLyrics}>
                  {t.downloadLyrics}
                </button>
                <ShareButton t={t} name={clean} extra={{ capability: "browser-birthday-song", style }} />
              </div>
              <p className="ss-note">{t.fileNote}</p>
              {synthetic ? <p className="ss-note">{t.fallbackNote}</p> : null}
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
