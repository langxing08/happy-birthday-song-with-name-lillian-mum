"use client";

// The paid lane under the free browser tool: for a visitor who filled the
// brief (who the song is for + one line about them) and owns a song
// credit. It probes GET /api/pay/plan for the caller's credits, POSTs
// /api/songs/render (the contract's one metered route), polls
// GET /api/songs/:id until the sung MP3 is delivered, and when the caller
// has no credit — or is not signed in — it shows the honest limit line
// with the entry checkout offer, never a fake progress. The delivered MP3
// plays in the candle player and downloads and shares like the free song.
// Every word comes from lib/ui-strings.ts.

import { useCallback, useEffect, useRef, useState } from "react";
import { LimitCard, OfferCard } from "../Paywall";
import { track } from "../../lib/shipsite-events";
import { formatMessage } from "../../lib/ui-strings";
import type { UiStrings } from "../../lib/ui-strings";
import CandlePlayer from "./CandlePlayer";
import { downloadBlob } from "./song-actions";
import { songFileStem } from "./song-engine";
import type { SongStyle } from "./song-engine";

// The pricing contract's entry offer: one full personalized song, $3.99,
// credited to the account. The pack stays a comparison line, never a
// second button at this moment.
const ENTRY_OFFER = { id: "personalized-intro", tierId: "personalized", href: "/api/pay/checkout?plan=personalized" };
const POLL_MS = 2500;
const DEADLINE_MS = 6 * 60 * 1000;
const TIERS_BY_PRIORITY = ["gift-pack-3", "premium-studio", "custom-lyrics", "personalized"] as const;

type StudioPhase = "idle" | "scheduling" | "singing" | "mixing" | "done" | "error";
type StudioSong = {
  songId: string;
  name: string;
  style: SongStyle;
  audioUrl: string;
  duration: number;
  lines: string[];
};

export default function StudioLane({
  uiStrings: t,
  name,
  style,
  relationship,
  about,
  startToken,
  onOfferVisible,
}: {
  uiStrings: UiStrings;
  name: string;
  style: SongStyle;
  relationship: string;
  about: string;
  startToken: number;
  onOfferVisible?: (visible: boolean) => void;
}) {
  const [phase, setPhase] = useState<StudioPhase>("idle");
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [showOffer, setShowOffer] = useState(false);
  const [song, setSong] = useState<StudioSong | null>(null);
  const [playing, setPlaying] = useState(false);
  const [position, setPosition] = useState(0);
  const [credits, setCredits] = useState<number | null>(null);
  const [mp3Busy, setMp3Busy] = useState(false);
  const [mp3Error, setMp3Error] = useState(false);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const pollRef = useRef<number | null>(null);
  const startedAtRef = useRef(0);
  const paidUseRef = useRef(false);
  // Latest inputs for the poll callbacks, which close over older renders.
  const briefRef = useRef({ name, style, relationship, about });
  briefRef.current = { name, style, relationship, about };

  // One paid choice per state: the free song's result card hides while
  // this lane's limit or sign-in offer is up.
  useEffect(() => {
    onOfferVisible?.(showOffer);
  }, [showOffer, onOfferVisible]);

  const stopPolling = useCallback(() => {
    if (pollRef.current) {
      window.clearInterval(pollRef.current);
      pollRef.current = null;
    }
  }, []);

  useEffect(
    () => () => {
      if (pollRef.current) window.clearInterval(pollRef.current);
    },
    [],
  );

  // The caller's credits, from /api/pay/plan. A probe failure keeps the
  // lane honest: the press still goes to the route, which answers for
  // itself.
  const refreshPlan = useCallback(() => {
    return fetch("/api/pay/plan", { headers: { accept: "application/json" } })
      .then((res) => (res.ok ? res.json() : null))
      .then((plan: { remaining?: Record<string, number> } | null) => {
        if (!plan?.remaining) return;
        const remaining = plan.remaining;
        const owned = TIERS_BY_PRIORITY.find((id) => Number(remaining[id]) > 0) ?? "personalized";
        setOwnedTier(owned);
        setCredits(Math.max(0, Math.floor(Number(remaining[owned]) || 0)));
      })
      .catch(() => undefined);
  }, []);
  const ownedTierRef = useRef("personalized");
  const [ownedTier, setOwnedTier] = useState<string>("personalized");
  useEffect(() => {
    ownedTierRef.current = ownedTier;
  }, [ownedTier]);
  useEffect(() => {
    void refreshPlan();
  }, [refreshPlan]);

  const fail = useCallback(
    (code: string, offer: boolean) => {
      stopPolling();
      setErrorCode(code);
      setShowOffer(offer);
      setPhase("error");
    },
    [stopPolling],
  );

  const collect = useCallback(
    async (songId: string): Promise<boolean> => {
      let payload: { status?: string; audio_url?: string; name?: string; lyrics?: string } | null = null;
      try {
        const res = await fetch(`/api/songs/${encodeURIComponent(songId)}`, { headers: { accept: "application/json" } });
        if (res.status === 404 || res.status === 403) {
          fail("render", false);
          return true;
        }
        if (res.ok) payload = await res.json();
      } catch {
        payload = null;
      }
      if (payload?.status === "done" && typeof payload.audio_url === "string" && payload.audio_url) {
        stopPolling();
        setPhase("mixing");
        const lines = (typeof payload.lyrics === "string" ? payload.lyrics : "")
          .split(/\r?\n+/)
          .map((line) => line.trim())
          .filter(Boolean);
        const sungName = typeof payload.name === "string" && payload.name ? payload.name : briefRef.current.name;
        setSong({
          songId,
          name: sungName,
          style: briefRef.current.style,
          audioUrl: payload.audio_url,
          duration: 0,
          lines,
        });
        if (!paidUseRef.current) {
          paidUseRef.current = true;
          track("first_paid_use", { lane: "songs", tier: ownedTierRef.current });
        }
        void refreshPlan();
        window.setTimeout(() => {
          setPhase("done");
          audioRef.current?.play().catch(() => undefined);
        }, 700);
        return true;
      }
      if (payload?.status === "failed") {
        fail("render", false);
        return true;
      }
      if (Date.now() - startedAtRef.current > DEADLINE_MS) {
        fail("render", false);
        return true;
      }
      return false;
    },
    [fail, refreshPlan, stopPolling],
  );

  const start = useCallback(async () => {
    const trimmed = briefRef.current.name.trim();
    if (!trimmed) return;
    setErrorCode(null);
    setShowOffer(false);
    setSong(null);
    setPlaying(false);
    setPosition(0);
    setPhase("scheduling");
    startedAtRef.current = Date.now();
    let res: Response | null = null;
    try {
      res = await fetch("/api/songs/render", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: trimmed,
          tier: ownedTierRef.current,
          relationship: briefRef.current.relationship,
          about: briefRef.current.about.trim(),
          style: briefRef.current.style,
          language: "en",
        }),
      });
    } catch {
      fail("render", false);
      return;
    }
    if (res.ok) {
      const payload = (await res.json().catch(() => null)) as { song_id?: string } | null;
      if (payload?.song_id) {
        setPhase("singing");
        pollRef.current = window.setInterval(() => {
          void collect(payload.song_id as string);
        }, POLL_MS);
        void collect(payload.song_id);
        return;
      }
      fail("render", false);
      return;
    }
    if (res.status === 401) fail("not_signed_in", true);
    else if (res.status === 403) fail("no_credits", true);
    else if (res.status === 429) fail("rate_limited", false);
    else if (res.status === 503) fail("not_connected", false);
    else fail("render", false);
  }, [collect, fail]);

  // The maker fires the lane: one increment per press with a filled brief.
  useEffect(() => {
    if (startToken > 0) void start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startToken]);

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

  const downloadMp3 = useCallback(async () => {
    const current = song;
    if (!current || mp3Busy) return;
    setMp3Busy(true);
    setMp3Error(false);
    try {
      const res = await fetch(current.audioUrl);
      if (!res.ok) throw new Error("download_failed");
      const blob = await res.blob();
      downloadBlob(blob, `${songFileStem(current.name)}-birthday-song.mp3`);
    } catch {
      setMp3Error(true);
    }
    setMp3Busy(false);
  }, [song, mp3Busy]);

  const rootState = phase === "idle" ? "idle" : phase === "done" ? "result" : phase === "error" ? "error" : "working";
  // The custom lanes run the LLM inside the submit POST: the honest stage
  // line for that window is "Writing your lyrics…", the queue line only
  // for the personalized lane's quick template + submit.
  const llmLane = ownedTier === "custom-lyrics" || ownedTier === "premium-studio";
  const stageLine =
    phase === "scheduling"
      ? llmLane
        ? t.paidStageLyrics
        : t.paidStageQueue
      : phase === "singing"
        ? t.paidStageSing
        : phase === "mixing"
          ? t.paidStageMix
          : "";
  const offer = { id: ENTRY_OFFER.id, tierId: ENTRY_OFFER.tierId, button: t.offerButton, terms: t.offerTerms, href: ENTRY_OFFER.href };
  // A signed-out press goes to sign-in first; the return address carries
  // the checkout for the same tier, so after signing in the purchase
  // continues instead of dropping the buyer back with nothing to buy.
  const signInHref = `/api/auth/google/start?from=${encodeURIComponent(`/api/pay/checkout?plan=${ownedTier}`)}`;
  const fractions = song && song.lines.length ? song.lines.map((_, index) => index / song.lines.length) : [0, 0.25, 0.5, 0.75];

  if (phase === "idle") {
    return credits !== null && credits > 0 ? (
      <div className="ss-studio" data-capability="ai-sung-song" data-operation="tool-spec" data-state="idle">
        <p className="ss-note ss-credits-note">
          {credits === 1 ? t.creditsLeftOne : formatMessage(t.creditsLeftMany, { n: credits })}
        </p>
      </div>
    ) : null;
  }

  return (
    <div
      className="ss-studio"
      data-capability="ai-sung-song"
      data-operation="tool-spec"
      data-state={rootState}
      data-studio-state={phase === "done" ? "sung" : undefined}
      data-tool-blocker={errorCode === "not_connected" ? "songs_not_connected" : undefined}
    >
      {credits !== null && credits > 0 ? (
        <p className="ss-note ss-credits-note">
          {credits === 1 ? t.creditsLeftOne : formatMessage(t.creditsLeftMany, { n: credits })}
        </p>
      ) : null}

      {phase === "scheduling" || phase === "singing" || phase === "mixing" ? (
        <div className="ss-stage" role="status">
          <p className="ss-stage-line">{stageLine}</p>
          <progress className="ss-progress" aria-label={stageLine} />
        </div>
      ) : null}

      {phase === "error" ? (
        <div className="ss-lane-error" role="alert">
          <p className="ss-note">
            {errorCode === "no_credits"
              ? t.errNoCredits
              : errorCode === "not_signed_in"
                ? t.errNotSignedIn
                : errorCode === "not_connected"
                  ? t.errNotConnected
                  : errorCode === "rate_limited"
                    ? t.errRateLimited
                    : t.errRender}
          </p>
          {errorCode === "not_signed_in" ? (
            <p className="ss-note">
              <a className="ss-quiet-link" href={signInHref}>
                {t.signInLink}
              </a>
            </p>
          ) : null}
          {showOffer && errorCode === "no_credits" ? (
            <LimitCard
              offer={offer}
              title={t.limitTitle}
              limit={{ free: 20, paid: 60, unit: "second" }}
              freeLabel={t.limitFreeLine}
              paidLabel={t.limitPaidLine}
              workaround={t.limitWorkaround}
            />
          ) : null}
          {showOffer && errorCode === "not_signed_in" ? (
            <OfferCard moment="result" offer={offer} title={t.offerTitle} bullets={[t.offerBullet1, t.offerBullet2, t.offerBullet3]} workaround={t.limitWorkaround} />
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
          <figcaption className="ss-note">{formatMessage(t.studioCaption, { name: song.name })}</figcaption>
          <CandlePlayer
            uiStrings={t}
            playing={playing}
            position={position}
            duration={song.duration}
            fractions={fractions}
            onToggle={onToggle}
            onSeek={onSeek}
          />
          {song.lines.length ? (
            <div className="ss-lyric-sheet" data-lyrics="">
              {song.lines.map((line, index) => {
                const startAt = fractions[index] ?? 1;
                const endAt = fractions[index + 1] ?? 1.01;
                const at = song.duration > 0 ? position / song.duration : -1;
                const now = at >= startAt && at < endAt;
                const sung = at >= startAt;
                return (
                  <p key={`${line}-${index}`} className={`ss-lyric${now ? " is-now" : sung ? " is-sung" : ""}`}>
                    {line}
                  </p>
                );
              })}
            </div>
          ) : null}
          <div className="ss-actions">
            <button type="button" className="ss-secondary" aria-busy={mp3Busy} data-tool-download="mp3" onClick={() => void downloadMp3()}>
              {mp3Busy ? t.mp3Working : t.downloadMp3}
            </button>
          </div>
          {mp3Error ? <p className="ss-error">{t.mp3Error}</p> : null}
        </figure>
      ) : null}
    </div>
  );
}
