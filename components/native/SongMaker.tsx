"use client";

// The candle-night workbench: one instrument (name, style, who it is for,
// the feeling line) holding both tool specs. The name-song-preview spec
// sings the free twenty-second preview — composed and rendered in this
// browser, nothing uploaded. The relationship-lyrics-song spec composes
// the full sheet in the browser too; the sung full version belongs to a
// signed-in visitor whose plan still has a song (Birthday Pass or Pro).
// Words come from lib/ui-strings.ts, the paywall cards from
// components/Paywall. No server generation: the Worker keeps accounts
// and payments only (backend-contract.md).

import { useCallback, useEffect, useRef, useState } from "react";
import type { ChangeEvent, FormEvent } from "react";
import { formatMessage, styleLabelFor } from "../../lib/ui-strings";
import type { UiStrings } from "../../lib/ui-strings";
import CandlePlayer from "./CandlePlayer";
import {
  bufferToMp3,
  bufferToWav,
  formatTime,
  renderAudition,
  renderFullSong,
  renderSong,
  songFileStem,
} from "./song-engine";
import type { FullSongOptions } from "./song-engine";
import {
  RELATIONSHIPS,
  asRelationship,
  fullSheet,
  previewSheet,
  relCouplet,
  relLabel,
  salutationWord,
} from "./lyric-sheet";
import type { Relationship } from "./lyric-sheet";
import { ShareButton, downloadBlob, lyricText } from "./song-actions";
import { LimitCard, OfferCard, PaywallMoments, type PaywallOffer } from "../Paywall";
import { useChunkBroken } from "./useChunkBroken";

type StyleId = FullSongOptions["style"];
type BuiltSong = Awaited<ReturnType<typeof renderFullSong>>;
type Phase = "idle" | "working" | "done" | "error";
type Fail = null | "name" | "render";
type EncodeState = "idle" | "working" | "error";

const STYLE_IDS: readonly StyleId[] = ["classic", "funny", "rock", "pop", "edm", "lullaby", "jazz", "acoustic"];

const asStyle = (raw: string): StyleId =>
  (STYLE_IDS as readonly string[]).includes(raw) ? (raw as StyleId) : "classic";

type PlanInfo = { signedIn: boolean; tier: string; credits: number };

/** One audio element wired by the tool: play/pause with the label
 * flipping, a seek range that moves the position, the time readout. */
function useAudio() {
  const [el, setEl] = useState<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [position, setPosition] = useState(0);
  const [duration, setDuration] = useState(0);
  useEffect(() => {
    if (!el) return;
    const onTime = () => setPosition(el.currentTime);
    const onMeta = () => setDuration(Number.isFinite(el.duration) ? el.duration : 0);
    const onPlay = () => setPlaying(true);
    const onPause = () => setPlaying(false);
    const onEnd = () => {
      setPlaying(false);
      setPosition(el.duration || 0);
    };
    el.addEventListener("timeupdate", onTime);
    el.addEventListener("loadedmetadata", onMeta);
    el.addEventListener("durationchange", onMeta);
    el.addEventListener("play", onPlay);
    el.addEventListener("pause", onPause);
    el.addEventListener("ended", onEnd);
    return () => {
      el.removeEventListener("timeupdate", onTime);
      el.removeEventListener("loadedmetadata", onMeta);
      el.removeEventListener("durationchange", onMeta);
      el.removeEventListener("play", onPlay);
      el.removeEventListener("pause", onPause);
      el.removeEventListener("ended", onEnd);
    };
  }, [el]);
  const toggle = useCallback(() => {
    if (!el) return;
    if (el.paused) void el.play().catch(() => setPlaying(false));
    else el.pause();
  }, [el]);
  const seek = useCallback(
    (fraction: number) => {
      if (!el || !Number.isFinite(el.duration) || el.duration <= 0) return;
      el.currentTime = Math.min(el.duration, Math.max(0, fraction * el.duration));
      setPosition(el.currentTime);
    },
    [el],
  );
  const stop = useCallback(() => {
    if (el) {
      el.pause();
      el.currentTime = 0;
    }
    setPlaying(false);
    setPosition(0);
  }, [el]);
  return { setEl, playing, position, duration, toggle, seek, stop };
}

export type SongMakerProps = {
  uiStrings: UiStrings;
  initialName?: string;
  initialStyle?: string;
};

export default function SongMaker({ uiStrings: t, initialName = "Emma", initialStyle = "classic" }: SongMakerProps) {
  const broken = useChunkBroken();
  const [name, setName] = useState(initialName);
  const [style, setStyle] = useState<StyleId>(asStyle(initialStyle));
  const [rel, setRel] = useState<Relationship>("friend");
  const [feeling, setFeeling] = useState("");
  const [phase, setPhase] = useState<Phase>("idle");
  const [fail, setFail] = useState<Fail>(null);
  const [song, setSong] = useState<BuiltSong | null>(null);
  const [mp3Preview, setMp3Preview] = useState<EncodeState>("idle");
  const [sheet, setSheet] = useState<string[] | null>(null);
  const [fullPhase, setFullPhase] = useState<Phase>("idle");
  const [fullFail, setFullFail] = useState<Fail>(null);
  const [fullSong, setFullSong] = useState<BuiltSong | null>(null);
  const [mp3Full, setMp3Full] = useState<EncodeState>("idle");
  const [copiedLines, setCopiedLines] = useState(false);
  const [plan, setPlan] = useState<PlanInfo | null>(null);
  const [audition, setAudition] = useState<{ style: StyleId | null; playing: boolean }>({ style: null, playing: false });
  const [auditionFail, setAuditionFail] = useState(false);
  const auditionAudio = useRef<HTMLAudioElement | null>(null);
  const nameRef = useRef<HTMLInputElement | null>(null);
  const preview = useAudio();
  const full = useAudio();
  const entitled = Boolean(plan && plan.signedIn && plan.credits > 0);
  const [signInHref, setSignInHref] = useState("/api/auth/google/start");
  useEffect(() => {
    const here = `${window.location.pathname}${window.location.search}`;
    setSignInHref(`/api/auth/google/start?returnTo=${encodeURIComponent(here)}`);
  }, []);
  // The plan decides the full song, so read it from the Worker on mount.
  // No generation endpoint is called: everything renders in this browser.
  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const res = await fetch("/api/pay/plan", { headers: { accept: "application/json" } });
        if (!res.ok) return;
        const data = (await res.json()) as { signedIn?: boolean; tier?: string; limits?: Record<string, unknown> };
        const limits = data.limits ?? {};
        const rawCredits = Number(limits.fullSongsRemaining ?? limits.full_songs_remaining ?? 0);
        if (!alive) return;
        setPlan({
          signedIn: Boolean(data.signedIn),
          tier: String(data.tier ?? "free"),
          credits: Number.isFinite(rawCredits) && rawCredits > 0 ? Math.floor(rawCredits) : 0,
        });
      } catch {
        /* the tool still works without the plan; the full song stays gated */
      }
    })();
    return () => {
      alive = false;
    };
  }, []);
  // Sample-fill buttons (SampleFillButton) speak through this event.
  useEffect(() => {
    const onFill = (event: Event) => {
      const detail = (event as CustomEvent<{ name?: string; style?: string; relationship?: string }>).detail ?? {};
      if (detail.name) setName(detail.name);
      if (detail.style) setStyle(asStyle(detail.style));
      const fromEvent = asRelationship(detail.relationship);
      if (fromEvent) setRel(fromEvent);
      setFail(null);
      setFullFail(null);
    };
    window.addEventListener("songmaker-fill", onFill);
    return () => window.removeEventListener("songmaker-fill", onFill);
  }, []);

  const badgeLine = !plan || !plan.signedIn
    ? ""
    : plan.credits > 1
      ? formatMessage(t.creditsLeftMany, { count: plan.credits })
      : plan.credits === 1
        ? t.creditsLeftOne
        : t.planBadgeFree;

  const requireName = (which: "preview" | "full") => {
    nameRef.current?.focus();
    if (which === "preview") {
      setFail("name");
      setPhase("error");
    } else {
      setFullFail("name");
      setFullPhase("error");
    }
  };

  const sing = useCallback(async () => {
    const clean = name.trim();
    if (!clean) {
      requireName("preview");
      return;
    }
    setFail(null);
    setPhase("working");
    preview.stop();
    try {
      const built = await renderSong(clean, style, "en");
      setSong(built);
      setMp3Preview("idle");
      setPhase("done");
    } catch {
      setFail("render"); // the previous result, the inputs and the settings all stay
      setPhase("error");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name, style, preview]);

  const compose = useCallback(async () => {
    const clean = name.trim();
    if (!clean) {
      requireName("full");
      return;
    }
    setFullFail(null);
    setFullPhase("working");
    full.stop();
    try {
      const lines = fullSheet(clean, style, rel, feeling.trim(), t);
      setSheet(lines);
      if (entitled) {
        const built = await renderFullSong({
          name: clean,
          style,
          salutation: salutationWord(rel),
          couplet: relCouplet(rel, t),
          feeling: feeling.trim() || undefined,
          language: "en",
        });
        setFullSong(built);
        setMp3Full("idle");
        setPlan((current) => (current ? { ...current, credits: Math.max(0, current.credits - 1) } : current));
      } else {
        setFullSong(null);
      }
      setFullPhase("done");
    } catch {
      setFullFail("render"); // the sheet and the last full song stay in place
      setFullPhase("error");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name, style, rel, feeling, t, entitled, full]);

  const playAudition = useCallback(
    async (id: StyleId) => {
      const current = auditionAudio.current;
      if (current) {
        current.pause();
        current.currentTime = 0;
        auditionAudio.current = null;
      }
      if (audition.style === id && audition.playing) {
        setAudition({ style: id, playing: false });
        return;
      }
      setAudition({ style: id, playing: false });
      setAuditionFail(false);
      try {
        const sample = await renderAudition(id);
        const audio = new Audio(sample.url);
        audio.addEventListener("ended", () => setAudition({ style: id, playing: false }));
        auditionAudio.current = audio;
        await audio.play();
        setAudition({ style: id, playing: true });
      } catch {
        setAuditionFail(true);
      }
    },
    [audition.style, audition.playing],
  );

  const linesOf = useCallback((built: BuiltSong, which: "preview" | "full") => {
    const who = rel && which === "full" ? rel : "";
    return which === "preview" ? previewSheet(built.name, built.style, t) : fullSheet(built.name, built.style, who, feeling.trim(), t);
  }, [t, rel, feeling]);

  const takeWav = useCallback(
    (built: BuiltSong, which: "preview" | "full") => {
      downloadBlob(bufferToWav(built.buffer!), `${t.downloadFileBase}-${songFileStem(built.name)}${which === "full" ? "-full" : ""}.wav`);
    },
    [t],
  );

  const takeMp3 = useCallback(async (built: BuiltSong, which: "preview" | "full") => {
    const setState = which === "preview" ? setMp3Preview : setMp3Full;
    setState("working");
    try {
      const blob = await bufferToMp3(built.buffer!);
      downloadBlob(blob, `${songFileStem(built.name)}${which === "full" ? "-full" : ""}.mp3`);
      setState("idle");
    } catch {
      setState("error");
    }
  }, []);

  const takeLyrics = useCallback(
    (lines: readonly string[], which: "preview" | "full") => {
      const text = lyricText(t, lines, formatMessage(t.lyricsDedication, { name: name.trim() }));
      downloadBlob(
        new Blob([text], { type: "text/plain;charset=utf-8" }),
        `${t.downloadFileBase}-${songFileStem(name.trim())}${which === "full" ? "-full" : ""}-lyrics.txt`,
      );
    },
    [t, name],
  );

  const copyLyrics = useCallback(
    async (lines: readonly string[]) => {
      try {
        await navigator.clipboard.writeText(lyricText(t, lines, formatMessage(t.lyricsDedication, { name: name.trim() })));
        setCopiedLines(true);
        window.setTimeout(() => setCopiedLines(false), 2000);
      } catch {
        /* clipboard unavailable — the download button still carries the text */
      }
    },
    [t, name],
  );

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!name.trim()) {
      requireName("preview");
      return;
    }
    void sing();
  };

  const offer: PaywallOffer = {
    id: "pro-intro",
    tierId: "pro",
    button: t.offerButton,
    terms: t.offerTerms,
    href: "/api/pay/checkout?plan=pro&offer=pro-intro",
  };

  const previewState = phase === "idle" ? "idle" : phase === "working" ? "working" : fail ? "error" : "success";
  const fullState = sheet === null && fullPhase === "idle" ? "idle" : fullPhase === "working" ? "working" : fullFail ? "error" : "success";
  const previewReason = previewState === "error" ? (fail === "name" ? "name_required" : "render_failed") : undefined;
  const fullReason = fullState === "error" ? (fullFail === "name" ? "name_required" : "render_failed") : undefined;
  const previewLines = song ? previewSheet(song.name, song.style, t) : null;

  return (
    <div className="ss-wb" data-instrument="" id="song-maker">
      {broken ? (
        <div className="ss-wb-broken" role="alert">
          <p>{t.chunkBrokenNote}</p>
          <button type="button" className="ss-secondary" onClick={() => window.location.reload()}>
            {t.chunkReload}
          </button>
        </div>
      ) : null}
      <form className="ss-wb-form" noValidate onSubmit={onSubmit}>
        <div className="ss-wb-field">
          <label className="ss-wb-label" htmlFor="wb-name">
            {t.fieldName}
          </label>
          <input
            ref={nameRef}
            id="wb-name"
            className="ss-wb-input"
            data-tool-input="name"
            type="text"
            value={name}
            maxLength={40}
            autoComplete="off"
            spellCheck={false}
            placeholder={t.namePlaceholder}
            onChange={(event: ChangeEvent<HTMLInputElement>) => {
              setName(event.target.value);
              if (fail === "name") setFail(null);
              if (fullFail === "name") setFullFail(null);
            }}
          />
        </div>

        <div className="ss-wb-field">
          <span className="ss-wb-label" id="wb-style-label">
            {t.fieldStyle}
          </span>
          <div className="ss-chip-row" role="radiogroup" aria-labelledby="wb-style-label" data-tool-input="style">
            {STYLE_IDS.map((id) => {
              const label = styleLabelFor(t, id);
              const listening = audition.playing && audition.style === id;
              return (
                <span key={id} className={`ss-chip${style === id ? " is-on" : ""}${listening ? " is-playing" : ""}`}>
                  <label className="ss-chip-main">
                    <input type="radio" className="ss-chip-radio" name="wb-style" value={id} checked={style === id} onChange={() => setStyle(id)} />
                    <span className="ss-chip-text">{label}</span>
                  </label>
                  <button
                    type="button"
                    className="ss-audition"
                    aria-label={formatMessage(t.styleAuditionAria, { style: label })}
                    aria-pressed={listening}
                    onClick={() => void playAudition(id)}
                  >
                    <span aria-hidden="true">{listening ? "❙❙" : "▶"}</span>
                  </button>
                </span>
              );
            })}
          </div>
          {auditionFail ? (
            <p className="ss-wb-error" role="alert">
              {t.stylePreviewError}
            </p>
          ) : null}
        </div>

        <div className="ss-wb-field">
          <span className="ss-wb-label" id="wb-who-label">
            {t.fieldRelationship}
          </span>
          <div className="ss-chip-row" role="radiogroup" aria-labelledby="wb-who-label" data-tool-input="relationship">
            {RELATIONSHIPS.map((id) => (
              <label key={id} className={`ss-chip${rel === id ? " is-on" : ""}`}>
                <input type="radio" className="ss-chip-radio" name="wb-who" value={id} checked={rel === id} onChange={() => setRel(id)} />
                <span className="ss-chip-text">{relLabel(id, t)}</span>
              </label>
            ))}
          </div>
          <p className="ss-wb-hint">{t.relationshipHint}</p>
        </div>

        <div className="ss-wb-field">
          <label className="ss-wb-label" htmlFor="wb-feeling">
            {t.fieldFeeling}
          </label>
          <input
            id="wb-feeling"
            className="ss-wb-input"
            data-tool-input="feeling"
            type="text"
            maxLength={140}
            value={feeling}
            placeholder={t.feelingPlaceholder}
            aria-describedby="wb-feeling-hint"
            onChange={(event) => setFeeling(event.target.value)}
          />
          <p className="ss-wb-hint" id="wb-feeling-hint">
            {feeling.trim() ? formatMessage(t.feelingChars, { count: feeling.length }) : t.tipCard}
          </p>
        </div>
      </form>

      <PaywallMoments>
        <section
          className="ss-wb-spec"
          data-capability="name-song-preview"
          data-operation="tool-spec"
          data-state={previewState}
          data-task-reason={previewReason}
          data-error={previewReason}
          aria-label={t.singAction}
        >
          <div className="ss-wb-go">
            <button
              type="button"
              className={`ss-primary ss-wb-primary${name.trim() ? "" : " is-not-ready"}`}
              data-jtbd-action="sing-free-preview"
              aria-disabled={name.trim() ? undefined : "true"}
              aria-busy={phase === "working" ? "true" : undefined}
              onClick={() => {
                if (!name.trim()) {
                  requireName("preview");
                  return;
                }
                void sing();
              }}
            >
              {phase === "working" ? t.working : name.trim() ? t.singAction : t.singNotReady}
            </button>
            {!name.trim() ? <p className="ss-hint">{t.singNotReady}</p> : <p className="ss-wb-micro">{t.singMicro}</p>}
          </div>
          <div className="ss-wb-output" data-tool-output="" aria-live="polite">
            {fail === "name" && phase === "error" ? (
              <p className="ss-wb-error" role="alert">
                {t.errorNameRequired}
              </p>
            ) : null}
            {fail === "render" && phase === "error" ? (
              <>
                <p className="ss-wb-error" role="alert">
                  {t.errorRender}
                </p>
                <button type="button" className="ss-secondary ss-wb-retry" onClick={() => void sing()}>
                  {t.retryButton}
                </button>
              </>
            ) : null}
            {song && previewLines ? (
              <div className="ss-result">
                <div className="ss-result-head">
                  <h3 className="ss-result-title">{t.resultTitle}</h3>
                  <p className="ss-result-meta">
                    {song.style} · {formatTime(song.totalDuration || song.duration)}
                  </p>
                </div>
                <CandlePlayer
                  uiStrings={t}
                  playing={preview.playing}
                  position={preview.position}
                  duration={preview.duration || song.totalDuration || song.duration}
                  onToggle={preview.toggle}
                  onSeek={preview.seek}
                />
                <div className="ss-sheet">
                  {previewLines.map((line, index) => (
                    <p key={`${index}-${line}`} className={`ss-lyric${line.includes(song.name) ? " ss-lyric-name" : ""}`}>
                      {line}
                    </p>
                  ))}
                </div>
                {!preview.playing && preview.position === 0 ? <p className="ss-wb-note">{t.resultHint}</p> : null}
                <div className="ss-wb-actions">
                  <button type="button" className="ss-secondary" onClick={() => takeWav(song, "preview")}>
                    {t.downloadWav}
                  </button>
                  <button type="button" className="ss-secondary" onClick={() => takeLyrics(previewLines, "preview")}>
                    {t.downloadLyrics}
                  </button>
                  <button type="button" className="ss-secondary" onClick={() => void copyLyrics(previewLines)}>
                    {copiedLines ? t.copied : t.copyLyrics}
                  </button>
                  {entitled ? (
                    <button
                      type="button"
                      className="ss-secondary"
                      aria-busy={mp3Preview === "working" ? "true" : undefined}
                      onClick={() => void takeMp3(song, "preview")}
                    >
                      {mp3Preview === "working" ? t.mp3Working : t.downloadMp3}
                    </button>
                  ) : null}
                  <ShareButton t={t} name={song.name} className="ss-secondary" />
                </div>
                {mp3Preview === "error" ? (
                  <p className="ss-wb-error" role="alert">
                    {t.mp3Error}
                  </p>
                ) : null}
                <p className="ss-wb-note">{t.fileNote}</p>
                <OfferCard
                  moment="result"
                  offer={offer}
                  title={t.offerTitle}
                  bullets={[t.offerBullet1, t.offerBullet2, t.offerBullet3]}
                  workaround={t.offerPass}
                />
              </div>
            ) : null}
          </div>
        </section>

        <section
          className="ss-wb-spec"
          data-capability="relationship-lyrics-song"
          data-operation="tool-spec"
          data-state={fullState}
          data-task-reason={fullReason}
          data-error={fullReason}
          aria-label={t.fullAction}
        >
          <div className="ss-wb-go ss-wb-go-secondary">
            <button
              type="button"
              id="wb-compose"
              className="ss-secondary ss-wb-compose"
              data-jtbd-action="compose-full-song"
              aria-busy={fullPhase === "working" ? "true" : undefined}
              onClick={() => {
                if (!name.trim()) {
                  requireName("full");
                  return;
                }
                void compose();
              }}
            >
              {fullPhase === "working" ? t.fullWorking : t.fullAction}
            </button>
            {badgeLine ? (
              <p className="ss-wb-plan" aria-live="polite">
                {badgeLine}
              </p>
            ) : null}
          </div>
          <div className="ss-wb-output" data-tool-output="" aria-live="polite">
            {fullFail === "name" && fullPhase === "error" ? (
              <p className="ss-wb-error" role="alert">
                {t.errorNameRequired}
              </p>
            ) : null}
            {fullFail === "render" && fullPhase === "error" ? (
              <p className="ss-wb-error" role="alert">
                {t.fullError}
              </p>
            ) : null}
            {sheet ? (
              <div className="ss-result">
                <div className="ss-result-head">
                  <h3 className="ss-result-title">{t.fullSheetLabel}</h3>
                  <p className="ss-result-meta">
                    {song ? `${song.style} · ` : ""}
                    {rel}
                  </p>
                </div>
                <div className="ss-sheet">
                  {sheet.map((line, index) => (
                    <p key={`${index}-${line}`} className={`ss-lyric${name.trim() && line.includes(name.trim()) ? " ss-lyric-name" : ""}`}>
                      {line}
                    </p>
                  ))}
                </div>
                {feeling.trim() ? <p className="ss-wb-note">{t.feelingNote}</p> : null}
                {entitled && fullSong ? (
                  <>
                    <p className="ss-wb-note">{t.fullReadyLine}</p>
                    <CandlePlayer
                      uiStrings={t}
                      playing={full.playing}
                      position={full.position}
                      duration={full.duration || fullSong.totalDuration || fullSong.duration}
                      onToggle={full.toggle}
                      onSeek={full.seek}
                    />
                    <div className="ss-wb-actions">
                      <button type="button" className="ss-secondary" onClick={() => takeWav(fullSong, "full")}>
                        {t.downloadWav}
                      </button>
                      <button
                        type="button"
                        className="ss-secondary"
                        aria-busy={mp3Full === "working" ? "true" : undefined}
                        onClick={() => void takeMp3(fullSong, "full")}
                      >
                        {mp3Full === "working" ? t.mp3Working : t.downloadMp3}
                      </button>
                      <button type="button" className="ss-secondary" onClick={() => takeLyrics(sheet, "full")}>
                        {t.downloadLyrics}
                      </button>
                    </div>
                    {mp3Full === "error" ? (
                      <p className="ss-wb-error" role="alert">
                        {t.mp3Error}
                      </p>
                    ) : null}
                  </>
                ) : null}
                {entitled && !fullSong ? <p className="ss-wb-note">{t.fullSignedLine}</p> : null}
                {plan && plan.signedIn && !entitled ? (
                  <>
                    <p className="ss-wb-note">{t.fullSignedLine}</p>
                    <LimitCard
                      offer={offer}
                      title={t.limitTitle}
                      limit={{ free: 20, paid: null, unit: "second" }}
                      freeLabel={t.limitFreeLine}
                  paidLabel={t.limitPaidLine}
                  workaround={t.limitWorkaround}
                    />
                  </>
                ) : null}
                {plan === null || !plan.signedIn ? (
                  <div className="ss-wb-auth">
                    <p>{t.fullAuthLine}</p>
                    <a className="ss-secondary ss-wb-auth-btn" href={signInHref} data-shipsite-google-login="">
                      {t.fullAuthButton}
                    </a>
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        </section>
      </PaywallMoments>
    </div>
  );
}
