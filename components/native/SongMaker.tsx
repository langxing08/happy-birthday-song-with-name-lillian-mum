"use client";

// The home tool: type a name, pick who it is for, pick a style, press
// Generate & play. The tune and the name are synthesised entirely in this
// browser (Web Audio and the browser's own singing engine) — no upload, no
// account, no server call. The 20-second preview is free and unlimited;
// the full ~90-second song (greeting sung in, Funny style, every verse,
// MP3) needs a signed-in account with a song unlock, spent at /api/pay/use
// when the render starts and given back if the render fails.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { UiStrings } from "../../lib/ui-strings";
import { formatMessage, styleLabelFor } from "../../lib/ui-strings";
import { asRelationship, lyricSheet, lyricSheetFull, relLabel, RELATIONSHIPS } from "./lyric-sheet";
import type { Relationship } from "./lyric-sheet";
import { bufferToMp3, bufferToWav, renderAudition, renderFullSong, renderSong, songFileStem } from "./song-engine";
import type { BuiltSong } from "./song-engine";
import CandlePlayer from "./CandlePlayer";
import { SampleFillButton } from "./SampleFillButton";
import { PrimaryAction } from "../Layout";
import { SongOfferCards, songUnlockOffer } from "./song-offer";

const NAME_DEFAULT = "Emma";
const NAME_LIMIT = 40;
const STYLES = ["classic", "funny", "rock"] as const;
type Style = (typeof STYLES)[number];

type Props = {
  uiStrings: UiStrings;
  initialName?: string;
  initialStyle?: string;
  initialRelationship?: string;
  capability?: string;
  exampleName?: string;
  exampleStyle?: string;
  exampleWho?: string;
};

export default function SongMaker({
  uiStrings: t,
  initialName,
  initialStyle,
  initialRelationship,
  capability,
  exampleName = "Mateo",
  exampleStyle = "classic",
  exampleWho = "mum",
}: Props) {
  const [name, setName] = useState((initialName ?? "").trim().slice(0, NAME_LIMIT) || NAME_DEFAULT);
  const [relationship, setRelationship] = useState<Relationship | "">(asRelationship(initialRelationship));
  const [style, setStyle] = useState<Style>(initialStyle === "funny" || initialStyle === "rock" ? initialStyle : "classic");
  const [phase, setPhase] = useState<"idle" | "working" | "result" | "error">("idle");
  const [errorKind, setErrorKind] = useState<"render" | "full">("render");
  const [fullErr, setFullErr] = useState<"signin" | "nocredits" | null>(null);
  const [song, setSong] = useState<BuiltSong | null>(null);
  const [songMode, setSongMode] = useState<"preview" | "full">("preview");
  const [sheetLines, setSheetLines] = useState<string[]>([]);
  const [playing, setPlaying] = useState(false);
  const [position, setPosition] = useState(0);
  const [stage, setStage] = useState(0);
  const [pct, setPct] = useState(0);
  const [mp3, setMp3] = useState<"idle" | "working">("idle");
  const [copied, setCopied] = useState<"lyrics" | "link" | null>(null);
  const [plan, setPlan] = useState<{ tier: string; songsLeft: number } | null>(null);
  const [fullBusy, setFullBusy] = useState(false);
  const [auditionOn, setAuditionOn] = useState<Style | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const auditionRef = useRef<HTMLAudioElement | null>(null);
  const auditionUrl = useRef<string | null>(null);
  const nameRef = useRef<HTMLInputElement | null>(null);
  const rafRef = useRef(0);

  // Share links restore the song's inputs (?name=…&relationship=…&style=…).
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const shared = params.get("name");
    if (shared && shared.trim()) setName(shared.trim().slice(0, NAME_LIMIT));
    const sharedRel = asRelationship(params.get("relationship"));
    if (sharedRel) setRelationship(sharedRel);
    const sharedStyle = params.get("style");
    if (sharedStyle === "funny" || sharedStyle === "rock" || sharedStyle === "classic") setStyle(sharedStyle);
  }, []);

  // Sample cards ("Make one like Sam") fill the form through this event.
  // Samples stay present and clickable after a run and restart the flow
  // with their example (owner P51) — so the maker must keep listening.
  useEffect(() => {
    const onFill = (event: Event) => {
      const detail = (event as CustomEvent<{ name?: unknown; style?: unknown; relationship?: unknown }>).detail ?? {};
      if (typeof detail.name === "string" && detail.name.trim()) setName(detail.name.trim().slice(0, NAME_LIMIT));
      if (detail.style === "funny" || detail.style === "rock" || detail.style === "classic") setStyle(detail.style);
      setRelationship(asRelationship(detail.relationship));
    };
    window.addEventListener("songmaker-fill", onFill);
    return () => window.removeEventListener("songmaker-fill", onFill);
  }, []);

  const refreshPlan = useCallback(async () => {
    try {
      const res = await fetch("/api/pay/plan", { headers: { Accept: "application/json" } });
      if (!res.ok) return;
      const data = await res.json();
      const visitor = data?.visitor;
      if (visitor) {
        setPlan({ tier: String(visitor.tier ?? "free"), songsLeft: Math.max(0, Number(visitor.songs_unlocked ?? 0)) });
      }
    } catch {
      // The free preview works without the plan read.
    }
  }, []);

  useEffect(() => {
    void refreshPlan();
  }, [refreshPlan]);

  const who = relationship ? relLabel(relationship, t) : "";
  const entryOffer = useMemo(() => songUnlockOffer(t), [t]);

  const stopAll = useCallback(() => {
    audioRef.current?.pause();
    auditionRef.current?.pause();
    setAuditionOn(null);
  }, []);

  const tickFrom = useCallback((budget: number, withStages?: boolean) => {
    const started = performance.now();
    const tick = () => {
      const elapsed = (performance.now() - started) / budget;
      setPct(Math.min(97, Math.round(elapsed * 100)));
      if (withStages) setStage(elapsed < 0.45 ? 0 : 1);
      rafRef.current = requestAnimationFrame(tick);
    };
    cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(tick);
  }, []);

  const run = useCallback(
    async (singName: string) => {
      const trimmed = singName.trim();
      if (!trimmed) {
        nameRef.current?.focus();
        return;
      }
      stopAll();
      setFullErr(null);
      setErrorKind("render");
      setPhase("working");
      setStage(0);
      setPct(0);
      tickFrom(1400, true);
      try {
        // The free lane is name-only by contract: the preview always renders
        // the classic style and the dear line sings the NAME — the chosen
        // greeting (dear Mum) is the paid entitlement the full version sings.
        // The sheet matches what is sung, line for line.
        const built = await renderSong(trimmed, "classic", "en", "");
        cancelAnimationFrame(rafRef.current);
        setPct(100);
        setStage(2);
        setSong(built);
        setSongMode("preview");
        setSheetLines(lyricSheet(trimmed, "classic", "", "", t));
        setPosition(0);
        setPlaying(false);
        setPhase("result");
      } catch {
        cancelAnimationFrame(rafRef.current);
        setPhase("error");
      }
    },
    [stopAll, t, tickFrom],
  );

  const renderFull = useCallback(async () => {
    const trimmed = name.trim();
    if (!trimmed || fullBusy) return;
    stopAll();
    setFullErr(null);
    setErrorKind("full");
    setPhase("working");
    setPct(0);
    setFullBusy(true);
    tickFrom(6000);
    try {
      const res = await fetch("/api/pay/use", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "use" }),
      });
      if (res.status === 401) {
        cancelAnimationFrame(rafRef.current);
        setFullErr("signin");
        setPhase("result");
        setFullBusy(false);
        return;
      }
      if (!res.ok) {
        cancelAnimationFrame(rafRef.current);
        setFullErr("nocredits");
        setPhase("result");
        setFullBusy(false);
        return;
      }
      const spend = await res.json();
      try {
        const lines = lyricSheetFull(trimmed, style, who, t);
        const built = await renderFullSong(trimmed, style, who, lines);
        cancelAnimationFrame(rafRef.current);
        setPct(100);
        setSong(built);
        setSongMode("full");
        setSheetLines(lines);
        setPosition(0);
        setPlaying(false);
        setPhase("result");
        void refreshPlan();
      } catch {
        // The render failed: give the song back, keep the visitor's work.
        try {
          await fetch("/api/pay/use", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action: "refund", order_id: spend?.order_id }),
          });
        } catch {
          // Best-effort; the order stays honest either way.
        }
        cancelAnimationFrame(rafRef.current);
        setPhase("error");
      }
    } catch {
      cancelAnimationFrame(rafRef.current);
      setPhase("error");
    } finally {
      setFullBusy(false);
    }
  }, [name, style, who, t, fullBusy, stopAll, tickFrom, refreshPlan]);

  const togglePlay = useCallback(() => {
    const audio = audioRef.current;
    if (!audio || !song) return;
    if (audio.paused) void audio.play().catch(() => setPhase("error"));
    else audio.pause();
  }, [song]);

  const seekTo = useCallback(
    (fraction: number) => {
      const audio = audioRef.current;
      if (!audio || !song) return;
      const at = Math.max(0, Math.min(1, fraction)) * song.totalDuration;
      audio.currentTime = Math.min(at, Math.max(0, audio.duration - 0.05));
      setPosition(audio.currentTime);
    },
    [song],
  );

  const audition = useCallback(
    async (value: Style) => {
      const audio = auditionRef.current;
      if (!audio) return;
      if (auditionOn === value) {
        audio.pause();
        setAuditionOn(null);
        return;
      }
      audio.pause();
      try {
        const buffer = await renderAudition(value);
        if (auditionUrl.current) URL.revokeObjectURL(auditionUrl.current);
        auditionUrl.current = URL.createObjectURL(bufferToWav(buffer));
        audio.src = auditionUrl.current;
        setAuditionOn(value);
        await audio.play();
      } catch {
        setAuditionOn(null);
      }
    },
    [auditionOn],
  );

  const downloadMp3 = useCallback(async () => {
    if (!song?.buffer || mp3 === "working") return;
    setMp3("working");
    try {
      const blob = await bufferToMp3(song.buffer);
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `${songFileStem(name)}-birthday-song.mp3`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    } catch {
      setErrorKind("render");
      setPhase("error");
    } finally {
      setMp3("idle");
    }
  }, [song, mp3, name]);

  const downloadLyrics = useCallback(() => {
    const text = [
      `Happy Birthday ${name.trim() || NAME_DEFAULT}`,
      "",
      ...sheetLines,
      "",
      "Made with Happy Birthday Song with Name — free, right in your browser.",
    ].join("\n");
    const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${songFileStem(name)}-birthday-song-lyrics.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }, [sheetLines, name]);

  const copyText = useCallback(async (text: string) => {
    // The clipboard promise can hang or answer slowly in some browsers
    // (headless test ones included): answer within 4 s either way, then try
    // the hidden-textarea route before claiming a copy that did not happen.
    const written = await new Promise<boolean>((resolve) => {
      const timer = setTimeout(() => resolve(false), 4000);
      navigator.clipboard
        ?.writeText(text)
        .then(() => {
          clearTimeout(timer);
          resolve(true);
        })
        .catch(() => {
          clearTimeout(timer);
          resolve(false);
        });
    });
    if (written) return true;
    // Clipboard permission denied: the hidden-textarea route still
    // answers most browsers.
    try {
      const area = document.createElement("textarea");
      area.value = text;
      area.setAttribute("readonly", "");
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      const done = document.execCommand("copy");
      area.remove();
      return done;
    } catch {
      return false;
    }
  }, []);

  const copyLyrics = useCallback(async () => {
    if (await copyText(sheetLines.join("\n"))) {
      setCopied("lyrics");
      setTimeout(() => setCopied(null), 2500);
    }
  }, [sheetLines, copyText]);

  const share = useCallback(async () => {
    const url = new URL(window.location.href);
    url.search = new URLSearchParams({ name: name.trim(), relationship: relationship || "none", style }).toString();
    const nav = navigator as Navigator & { share?: (data: { title?: string; url?: string }) => Promise<void> };
    if (nav.share) {
      try {
        await nav.share({ title: document.title, url: url.toString() });
        return;
      } catch (err) {
        // A share sheet the visitor dismissed ends here quietly; any other
        // rejection falls through to the clipboard route below.
        if ((err as { name?: string })?.name === "AbortError") return;
      }
    }
    if (await copyText(url.toString())) {
      setCopied("link");
      setTimeout(() => setCopied(null), 2500);
    }
  }, [name, relationship, style, copyText]);

  const songsLeft = plan?.songsLeft ?? 0;
  const fullReady = songsLeft > 0;
  const lineTimes = useMemo(() => {
    if (!song) return [];
    if (song.lineTimes && song.lineTimes.length === sheetLines.length + 1) return song.lineTimes;
    return [...song.thresholds.slice(0, sheetLines.length), song.totalDuration];
  }, [song, sheetLines]);
  const activeLine =
    song && playing ? lineTimes.reduce((found, at, index) => (position >= at ? index : found), 0) : -1;

  const dearLine = (line: string) => {
    const at = line.indexOf("dear ");
    if (at < 0) return line;
    return (
      <>
        {line.slice(0, at + 5)}
        <span className="ss-lyric-name">{line.slice(at + 5)}</span>
      </>
    );
  };

  const styleLabel = (value: Style) => styleLabelFor(t, value);
  const chipOptions = [
    { value: "", label: t.relNone },
    ...RELATIONSHIPS.map((value) => ({ value, label: relLabel(value, t) })),
  ];
  const stageText = fullBusy ? t.fullStageVoice : stage === 0 ? t.stageCompose : t.stageVoice;
  const working = phase === "working";

  return (
    <section
      className="ss-song"
      id="song-maker"
      data-capability={capability ?? "birthday-song-synth"}
      data-operation="tool-spec"
      data-state={working ? "working" : phase === "error" ? "error" : song ? "result" : "idle"}
      data-error={phase === "error" ? errorKind : undefined}
    >
      <form
        className="ss-song-form"
        onSubmit={(event) => {
          event.preventDefault();
          void run(name);
        }}
      >
        <div className="ss-maker-group">
          <div className="ss-maker-side">
            <label className="ss-field-label" htmlFor="hb-name">
              {t.fieldName}
            </label>
            <input
              id="hb-name"
              ref={nameRef}
              className="ss-field-input"
              data-tool-input="name"
              name="name"
              type="text"
              autoComplete="off"
              enterKeyHint="go"
              placeholder={t.namePlaceholder}
              maxLength={NAME_LIMIT}
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
            <p className="ss-example-lyric" aria-hidden="true">
              “{formatMessage(t.lyricLine3, { name: name.trim() || "…" })}”
            </p>
          </div>
          <div className="ss-maker-side">
            <p className="ss-chips-label" id="hb-who-label">
              {t.fieldNameWho}
            </p>
            <div className="ss-chips-row" role="radiogroup" aria-labelledby="hb-who-label" data-tool-input="relationship">
              {chipOptions.map((option) => (
                <label key={option.value || "none"} className={`ss-chip${relationship === option.value ? " is-on" : ""}`}>
                  <input
                    className="ss-radio"
                    type="radio"
                    name="hb-who"
                    value={option.value || "none"}
                    checked={relationship === option.value}
                    onChange={() => setRelationship(option.value as Relationship | "")}
                  />
                  <span>{option.label}</span>
                </label>
              ))}
            </div>
          </div>
          <div className="ss-maker-side">
            <p className="ss-chips-label" id="hb-style-label">
              {t.fieldStyle}
            </p>
            <div className="ss-chips-row" role="radiogroup" aria-labelledby="hb-style-label" data-tool-input="style">
              {STYLES.map((value) => (
                <label key={value} className={`ss-chip ss-style-chip${style === value ? " is-on" : ""}`}>
                  <input
                    className="ss-radio"
                    type="radio"
                    name="hb-style"
                    value={value}
                    checked={style === value}
                    onChange={() => setStyle(value)}
                  />
                  <span>{styleLabel(value)}</span>
                  <button
                    type="button"
                    className="ss-mini-play"
                    data-playing={auditionOn === value ? "" : undefined}
                    aria-label={auditionOn === value ? t.pause : formatMessage(t.stylePreviewAria, { style: styleLabel(value) })}
                    onClick={() => void audition(value)}
                  >
                    ▶
                  </button>
                </label>
              ))}
            </div>
          </div>
        </div>
        {who || style !== "classic" ? (
          <p className="ss-micro ss-live-note" aria-live="polite">
            {[
              who ? formatMessage(t.salutationSungNote, { who }) : "",
              style !== "classic" ? (style === "funny" ? t.styleFunnyNote : t.styleRockNote) : "",
            ]
              .filter(Boolean)
              .join(" ")}
          </p>
        ) : null}
        <div className="capability-actions ss-action">
          <PrimaryAction
            type="submit"
            className="primary"
            data-notready={name.trim() ? undefined : ""}
            aria-disabled={name.trim() ? undefined : "true"}
            hint={name.trim() ? undefined : t.errorNameRequired}
          >
            {working && !fullBusy ? (
              <>
                <span className="ss-spinner" aria-hidden="true" /> {t.working}
              </>
            ) : name.trim() ? (
              t.singAction
            ) : (
              t.singNotReady
            )}
          </PrimaryAction>
          <p className="ss-micro">{t.singMicro}</p>
        </div>
      </form>

      {working ? (
        <div
          className="ss-working"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={pct}
          aria-label={stageText}
        >
          <span className="ss-spinner" aria-hidden="true" />
          <p className="ss-stage">{stageText}</p>
          <span className="ss-working-bar" aria-hidden="true">
            <span style={{ width: `${pct}%` }} />
          </span>
        </div>
      ) : null}

      {phase === "error" ? (
        <div className="ss-error-row" role="alert">
          <p>{t.errRender}</p>
          <button
            type="button"
            className="ss-secondary"
            onClick={() => (errorKind === "full" ? void renderFull() : void run(name))}
          >
            {errorKind === "full" ? t.fullAction : t.singAction}
          </button>
        </div>
      ) : null}

      {song && !working ? (
        <div className="ss-result-zone" data-tool-output="">
          <p className="ss-result-title">
            {songMode === "full" ? formatMessage(t.studioCaption, { name }) : formatMessage(t.resultTitle, { name })}
          </p>
          <CandlePlayer
            uiStrings={t}
            playing={playing}
            position={position}
            duration={song.totalDuration}
            fractions={song.thresholds}
            onToggle={togglePlay}
            onSeek={seekTo}
          />
          <div className="ss-lyric-sheet" data-playing={playing ? "" : undefined}>
            {sheetLines.map((line, index) => (
              <span
                key={`${index}-${line}`}
                className={`ss-lyric${playing && index === activeLine ? " is-now" : playing && index < activeLine ? " is-sung" : ""}`}
              >
                {index % 4 === 2 ? dearLine(line) : line}
              </span>
            ))}
          </div>
          {style !== "classic" && songMode === "preview" ? (
            <p className="ss-micro">{style === "rock" ? t.styleRockNote : t.styleFunnyNote}</p>
          ) : null}
          {who && songMode === "preview" ? <p className="ss-micro">{formatMessage(t.salutationSungNote, { who })}</p> : null}
          <div className="ss-actions">
            <button type="button" className="ss-secondary" onClick={() => void downloadMp3()}>
              {mp3 === "working" ? t.mp3Working : t.downloadMp3}
            </button>
            <button type="button" className="ss-secondary" onClick={downloadLyrics}>
              {t.downloadLyrics}
            </button>
            <button type="button" className="ss-secondary" onClick={() => void copyLyrics()}>
              {copied === "lyrics" ? t.copied : t.copyLyrics}
            </button>
            <button type="button" className="ss-secondary" onClick={() => void share()}>
              {copied === "link" ? t.shareCopied : t.share}
            </button>
            {fullReady ? (
              <button type="button" className="ss-secondary ss-full-action" onClick={() => void renderFull()}>
                {songsLeft === 1 ? t.fullActionOne : formatMessage(t.fullActionUses, { count: songsLeft })}
              </button>
            ) : null}
          </div>
          {fullErr === "signin" ? (
            <p className="ss-micro">
              <a className="ss-quiet-link" href="/api/auth/google/start?return=/">
                {t.errNotSignedIn}
              </a>
            </p>
          ) : null}
          {fullErr === "nocredits" ? <p className="ss-micro">{t.errNoCredits}</p> : null}
          {songMode === "full" && plan ? (
            <p className="ss-micro">
              {plan.songsLeft > 1
                ? formatMessage(t.creditsLeftMany, { count: plan.songsLeft })
                : plan.songsLeft === 1
                  ? t.creditsLeftOne
                  : t.errNoCredits}
            </p>
          ) : null}
          {fullReady ? null : <SongOfferCards uiStrings={t} entryOffer={entryOffer} />}
        </div>
      ) : null}

      <div className="ss-sample">
        <p className="ss-sample-label">{t.tryExample}</p>
        <SampleFillButton t={t} name={exampleName} style={exampleStyle} who={exampleWho} />
        <p className="ss-note" data-shipsite-example-credit>
          {t.exampleCredit}
        </p>
      </div>

      <audio
        ref={audioRef}
        key={song?.url ?? "silent"}
        src={song?.url}
        preload="auto"
        className="ss-visually-hidden"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => {
          setPlaying(false);
          if (song) setPosition(song.totalDuration);
        }}
        onTimeUpdate={(event) => setPosition(event.currentTarget.currentTime)}
      />
      <audio
        ref={auditionRef}
        preload="none"
        className="ss-visually-hidden"
        onEnded={() => setAuditionOn(null)}
        onPause={() => setAuditionOn(null)}
      />
    </section>
  );
}
