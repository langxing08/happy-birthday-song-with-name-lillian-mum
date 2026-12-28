"use client";

// The candle player: play/pause, a seek bar and five birthday candles that
// light as the song passes each lyric line. Presentational on purpose — the
// free lane and the studio lane each wire their own audio element and hand
// it down. Every word comes from lib/ui-strings.ts.

import type { UiStrings } from "../../lib/ui-strings";

type Props = {
  uiStrings: UiStrings;
  playing: boolean;
  position: number;
  duration: number;
  fractions?: number[];
  onToggle: () => void;
  onSeek: (fraction: number) => void;
};

const DEFAULT_FRACTIONS = [0, 0.2, 0.4, 0.6, 0.8];

function fmt(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return "0:00";
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

export default function CandlePlayer({
  uiStrings: t,
  playing,
  position,
  duration,
  fractions = DEFAULT_FRACTIONS,
  onToggle,
  onSeek,
}: Props) {
  const progress = duration > 0 ? Math.min(1, Math.max(0, position / duration)) : 0;
  return (
    <div className="ss-player">
      <div className="ss-candles" aria-hidden="true">
        {fractions.map((fraction, index) => (
          <span key={`${fraction}-${index}`} className="ss-candle" data-lit={progress >= fraction ? "" : undefined}>
            <span className="ss-flame" />
            <span className="ss-stick" />
          </span>
        ))}
      </div>
      <div className="ss-seek">
        <button
          type="button"
          className="ss-play"
          data-playing={playing ? "" : undefined}
          aria-pressed={playing}
          onClick={onToggle}
          aria-label={playing ? t.pause : t.play}
        >
          <span aria-hidden="true">{playing ? "❙❙" : "▶"}</span>
        </button>
        <input
          className="ss-seek-range"
          type="range"
          min={0}
          max={1000}
          step={1}
          value={Math.round(progress * 1000)}
          onChange={(event) => onSeek(Number(event.target.value) / 1000)}
          aria-label={t.seek}
          aria-valuetext={`${fmt(position)} of ${fmt(duration)}`}
          disabled={duration <= 0}
        />
        <output className="ss-time">
          {fmt(position)} / {fmt(duration)}
        </output>
      </div>
    </div>
  );
}
