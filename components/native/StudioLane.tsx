"use client";

// The studio lane: the ai-vocal-render spec's own root under the shared
// name and style fields. One action — start a studio vocal for that name —
// and one result zone. It probes GET /api/pay/plan for the caller's
// renders, POSTs /api/render/song (the contract's one metered route),
// polls GET /api/render/song/:id through the three named stages, and when
// the caller has no credit it shows the entry vocal-single checkout
// instead — never a free render. The delivered MP3 plays in the candle
// player, downloads and shares like the free song. Every word comes from
// lib/ui-strings.ts.

import { useCallback, useEffect, useRef, useState } from "react";
import { PrimaryAction } from "../Layout";
import { OfferCard } from "../Paywall";
import { track } from "../../lib/shipsite-events";
import type { UiStrings } from "../../lib/ui-strings";
import { formatTime, songFileStem } from "./song-engine";
import type { SongStyle } from "./song-engine";
import CandlePlayer from "./CandlePlayer";

// The pricing contract's entry offer: one studio vocal, $2.99, credits
// never expire. The pack stays a comparison line, never a second button.
const ENTRY_OFFER = { id: "vocal-single-intro", tierId: "vocal-single", href: "/api/pay/checkout?plan=vocal-single" };

const POLL_MS = 3_000;
const HARD_DEADLINE_MS = 8 * 60 * 1000;

type StudioPhase = "idle" | "scheduling" | "singing" | "mixing" | "done" | "error";

type StudioSong = {
  renderId: string;
  name: string;
  style: SongStyle;
  audioUrl: string;
  duration: number;
  lyricLines: string[];
  fractions: number[];
};

function withName(template: string, name: string): string {
  return template.replace("{name}", name);
}

export default function StudioLane({
  uiStrings: t,
  name,
  style,
  onOfferVisible,
}: {
  uiStrings: UiStrings;
  name: string;
  style: SongStyle;
  onOfferVisible?: (visible: boolean) => void;
}) {
  const [phase, setPhase] = useState<StudioPhase>("idle");
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [showOffer, setShowOffer] = useState(false);
  const [song, setSong] = useState<StudioSong | null>(null);
  const [playing, setPlaying] = useState(false);
  const [position, setPosition] = useState(0);
  const [left, setLeft] = useState<number | null>(null);

  // One paid choice per state: the free song's result card hides while this
  // lane's studio offer is up.
  useEffect(() => {
    onOfferVisible?.(showOffer);
  }, [showOffer, onOfferVisible]);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const pollRef = useRef<number | null>(null);
  const startedAtRef = useRef(0);
  const paidUseSentRef = useRef(false);

  // The caller's renders, from /api/pay/plan. A probe failure keeps the
  // lane honest: the press still goes to the route, which answers for
  // itself.
  useEffect(() => {
    let alive = true;
    fetch("/api/pay/plan", { headers: { accept: "application/json" } })
      .then((res) => (res.ok ? res.json() : null))
      .then((plan: { renders_remaining?: number } | null) => {
        if (alive && plan && Number.isFinite(Number(plan.renders_remaining))) setLeft(Math.max(0, Math.floor(Number(plan.renders_remaining))));
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  useEffect(
    () => () => {
      if (pollRef.current) window.clearInterval(pollRef.current);
    },
    [],
  );

  const stopPolling = useCallback(() => {
    if (pollRef.current) {
      window.clearInterval(pollRef.current);
      pollRef.current = null;
    }
  }, []);

  const fail = useCallback((code: string, offer: boolean) => {
    stopPolling();
    setErrorCode(code);
    setShowOffer(offer);
    setPhase("error");
  }, [stopPolling]);

  const collect = useCallback(
    async (renderId: string): Promise<boolean> => {
      let payload: { status?: string; audio_url?: string; name?: string; style?: string; lyric_lines?: unknown; line_fractions?: unknown } | null = null;
      try {
        const res = await fetch(`/api/render/song/${renderId}`, { headers: { accept: "application/json" } });
        const remaining = Number(res.headers.get("x-allowance-remaining"));
        if (Number.isFinite(remaining)) setLeft(remaining);
        if (res.ok) payload = await res.json();
      } catch {
        payload = null;
      }
      if (payload?.status === "delivered" && typeof payload.audio_url === "string") {
        stopPolling();
        setPhase("mixing");
        setSong({
          renderId,
          name: typeof payload.name === "string" && payload.name ? payload.name : name,
          style: payload.style === "funny" ? "funny" : "classic",
          audioUrl: payload.audio_url,
          duration: 0,
          lyricLines: Array.isArray(payload.lyric_lines) ? (payload.lyric_lines as string[]) : [],
          fractions: Array.isArray(payload.line_fractions) ? (payload.line_fractions as number[]) : [0, 0.2, 0.4, 0.6, 0.8],
        });
        if (!paidUseSentRef.current) {
          paidUseSentRef.current = true;
          track("first_paid_use", { lane: "studio-vocal", style });
        }
        window.setTimeout(() => {
          setPhase("done");
          audioRef.current?.play().catch(() => undefined);
        }, 700);
        return true;
      }
      if (payload?.status === "failed") {
        fail("render_failed", false);
        return true;
      }
      if (Date.now() - startedAtRef.current > HARD_DEADLINE_MS) {
        fail("render_failed", false);
        return true;
      }
      return false;
    },
    [fail, name, stopPolling, style],
  );

  const start = useCallback(async () => {
    const trimmed = name.trim();
    if (!trimmed) {
      fail("name_required", false);
      return;
    }
    if (left !== null && left < 1) {
      fail("no_render_credit", true);
      return;
    }
    setErrorCode(null);
    setShowOffer(false);
    setSong(null);
    setPlaying(false);
    setPosition(0);
    setPhase("scheduling");
    startedAtRef.current = Date.now();
    let res: Response | null = null;
    try {
      res = await fetch("/api/render/song", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: trimmed, style }),
      });
    } catch {
      fail("render_failed", false);
      return;
    }
    if (res.ok) {
      const payload = (await res.json().catch(() => null)) as { render_id?: string } | null;
      if (payload?.render_id) {
        setPhase("singing");
        pollRef.current = window.setInterval(() => {
          void collect(payload.render_id as string);
        }, POLL_MS);
        void collect(payload.render_id);
        return;
      }
      fail("render_failed", false);
      return;
    }
    if (res.status === 402 || res.status === 401) fail("no_render_credit", true);
    else if (res.status === 503) fail("fal_not_connected", false);
    else if (res.status === 429) fail("rate_limited", false);
    else if (res.status === 400) fail("name_required", false);
    else fail("render_failed", false);
  }, [collect, fail, left, name, style]);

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
    if (audio && Number.isFinite(audio.duration) && audio.duration > 0) audio.currentTime = fraction * audio.duration;
  }, []);

  const share = useCallback(async () => {
    const url = `${window.location.origin}/?name=${encodeURIComponent(name.trim() || "you")}&style=${style}`;
    track("share", { lane: "studio-vocal" });
    const nav = navigator as Navigator & { share?: (data: { title: string; url: string }) => Promise<void> };
    if (nav.share) {
      try {
        await nav.share({ title: document.title, url });
        return;
      } catch {
        /* fall through to the clipboard */
      }
    }
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      /* the link is on the page anyway */
    }
  }, [name, style]);

  const rootState = phase === "idle" ? "idle" : phase === "done" ? (playing ? "result" : "success") : phase === "error" ? "error" : "working";
  const stageLine = phase === "scheduling" ? t.studioStage1 : phase === "singing" ? t.studioStage2 : phase === "mixing" ? t.studioStage3 : "";
  const limitLine = withName(t.studioLimitLine, name.trim() || t.studioNoName);
  const fileBase = songFileStem(song?.name || name || "birthday-song");

  return (
    <div
      className="ss-studio"
      data-capability="ai-vocal-render"
      data-operation="tool-spec"
      data-state={rootState}
      data-vocal-state={phase === "done" ? "sung" : undefined}
      data-tool-blocker={errorCode === "fal_not_connected" ? "fal_not_connected" : undefined}
    >
      <div className="capability-actions">
        <PrimaryAction className="primary" data-jtbd-action="" onClick={() => void start()} aria-busy={phase === "scheduling" || phase === "singing" || phase === "mixing" ? true : undefined}>
          {t.studioAction}
        </PrimaryAction>
        {left !== null && left > 0 ? (
          <span className="ss-note">
            {left === 1 ? t.studioLeftOne : t.studioLeftMany.replace("{n}", String(left))}
          </span>
        ) : null}
      </div>

      <div className="ss-result-zone" data-tool-output="" data-state={rootState === "idle" ? "idle" : rootState}>
        {phase === "idle" ? <p className="ss-note">{t.studioIdle}</p> : null}

        {phase === "scheduling" || phase === "singing" || phase === "mixing" ? (
          <div className="ss-stage" role="status">
            <p className="ss-stage-line">{stageLine}</p>
            <progress className="ss-progress" aria-label={stageLine} />
          </div>
        ) : null}

        {phase === "error" ? (
          <div className="ss-lane-error" role="alert">
            <p className="ss-note">
              {errorCode === "no_render_credit"
                ? limitLine
                : errorCode === "fal_not_connected"
                  ? t.studioNotConnected
                  : errorCode === "rate_limited"
                    ? t.studioRateLimited
                    : errorCode === "name_required"
                      ? t.errorNameRequired
                      : t.studioFailed}
            </p>
            {showOffer ? (
              <OfferCard
                moment="result"
                offer={{ id: ENTRY_OFFER.id, tierId: ENTRY_OFFER.tierId, button: t.studioBuyButton, terms: t.studioBuyTerms, href: ENTRY_OFFER.href }}
                title={t.studioLimitTitle}
                bullets={[t.offerBullet1, t.offerBullet2, t.offerBullet3]}
                workaround={t.offerWorkaround}
              />
            ) : null}
          </div>
        ) : null}

        {phase === "done" && song ? (
          <figure className="ss-result">
            <audio
              ref={audioRef}
              src={song.audioUrl}
              preload="metadata"
              onPlay={() => setPlaying(true)}
              onPause={() => setPlaying(false)}
              onEnded={() => setPlaying(false)}
              onTimeUpdate={(event) => setPosition(event.currentTarget.currentTime)}
              onLoadedMetadata={(event) => {
                const duration = event.currentTarget.duration;
                setSong((current) => (current ? { ...current, duration: Number.isFinite(duration) ? duration : 0 } : current));
              }}
            />
            <figcaption className="ss-note">{t.studioResultCaption}</figcaption>
            <CandlePlayer uiStrings={t} playing={playing} position={position} duration={song.duration} fractions={song.fractions} onToggle={onToggle} onSeek={onSeek} />
            {song.lyricLines.length ? (
              <div className="ss-sheet" data-lyrics="">
                {song.lyricLines.map((line, index) => {
                  const startAt = song.fractions[index] ?? 1;
                  const endAt = song.fractions[index + 1] ?? 1.01;
                  const now = song.duration > 0 && position >= startAt * song.duration && position < endAt * song.duration;
                  const sung = song.duration > 0 && position >= startAt * song.duration;
                  return (
                    <p key={`${line}-${index}`} className={`ss-sheet-line${now ? " is-now" : sung ? " is-sung" : ""}`}>
                      {line}
                    </p>
                  );
                })}
              </div>
            ) : null}
            <div className="ss-result-actions">
              <a className="ss-primary ss-download" href={song.audioUrl} download={`happy-birthday-${fileBase}.mp3`}>
                {t.downloadMp3}
              </a>
              <button type="button" className="ss-quiet" onClick={() => void share()}>
                {t.share}
              </button>
            </div>
          </figure>
        ) : null}
      </div>
    </div>
  );
}
