// The comp's candle illustration, shared by the two tool pages: five candles
// on a shelf, drawn in the site's own palette (berry ground, ivory candles,
// gold flames with bright cores, a pink stripe). It is the page's one
// recurring glyph and sits beside the styles section, where the copy talks
// about the two styles the candles stand for.
export function CandlesFigure() {
  const candles = [
    { x: 100, h: 58 },
    { x: 190, h: 78 },
    { x: 280, h: 96 },
    { x: 370, h: 78 },
    { x: 460, h: 58 },
  ];
  return (
    <figure className="ss-figure">
      <svg
        className="ss-figure-art"
        viewBox="0 0 560 240"
        role="img"
        aria-label="Five lit birthday candles drawn in the site's berry and candle-gold illustration style"
      >
        <rect x="40" y="196" width="480" height="26" rx="13" fill="var(--line)" />
        {candles.map((candle) => {
          const baseY = 194;
          const topY = baseY - candle.h;
          return (
            <g key={candle.x}>
              <rect x={candle.x - 14} y={topY} width={28} height={candle.h} rx={9} fill="var(--on-accent)" stroke="var(--control-line)" strokeWidth={3} />
              <rect x={candle.x - 11} y={topY + 12} width={22} height={10} rx={3} fill="var(--accent)" opacity={0.85} />
              <line x1={candle.x} y1={topY - 8} x2={candle.x} y2={topY - 1} stroke="var(--background)" strokeWidth={2.5} />
              <path
                d={`M ${candle.x} ${topY - 34} C ${candle.x + 9} ${topY - 24}, ${candle.x + 8} ${topY - 16}, ${candle.x} ${topY - 10} C ${candle.x - 8} ${topY - 16}, ${candle.x - 9} ${topY - 24}, ${candle.x} ${topY - 34} Z`}
                fill="var(--flame)"
              />
              <path
                d={`M ${candle.x} ${topY - 26} C ${candle.x + 4.5} ${topY - 20}, ${candle.x + 4} ${topY - 16}, ${candle.x} ${topY - 13} C ${candle.x - 4} ${topY - 16}, ${candle.x - 4.5} ${topY - 20}, ${candle.x} ${topY - 26} Z`}
                fill="var(--flame-core)"
              />
            </g>
          );
        })}
      </svg>
      <figcaption>Five candles — the song plays, the flames light one by one.</figcaption>
    </figure>
  );
}
