"use client";

// The candle player: one play/pause toggle that reads Pause while playing,
// a seek bar with the time beside it, and twenty birthday candles that
// burn down one per second as the ~20-second preview plays. Under
// reduced motion the candles give way to a plain progress line.
// Presentational — the tool wires the audio element and hands it down.
// Every word comes from lib/ui-strings.ts.

import type { UiStrings } from "../../lib/ui-strings";

type Props = {
  uiStrings: UiStrings;
  playing: boolean;
  position: number;
  duration: number;
  onToggle: () => void;
  onSeek: (fraction: number) => void;
  candles?: number;
};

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
  onToggle,
  onSeek,
  candles = 20,
}: Props) {
  const progress = duration > 0 ? Math.min(1, Math.max(0, position / duration)) : 0;
  const marks = Array.from({ length: candles }, (_, index) => index);
  return (
    <div className="ss-player">
      <div className="ss-candles" aria-hidden="true">
        {marks.map((index) => (
          <span
            key={index}
            className={`ss-candle${duration > 0 && position >= ((index + 1) * duration) / candles ? " is-out" : ""}`}
          >
            <span className="ss-candle-flame" />
            <span className="ss-candle-stick" />
          </span>
        ))}
      </div>
      <div className="ss-progress-line" aria-hidden="true">
        <span style={{ width: `${progress * 100}%` }} />
      </div>
      <div className="ss-player-row">
        <button type="button" className="ss-play" onClick={onToggle} aria-label={playing ? t.pause : t.play}>
          <span aria-hidden="true" className="ss-play-glyph">
            {playing ? "❙❙" : "▶"}
          </span>
          <span className="ss-play-word">{playing ? t.pause : t.play}</span>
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
