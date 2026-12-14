// Draws /images/singalong-candles.png — the decorative slot the design
// direction grounds itself in ("Sing-along party card", a decorative slot on
// /funny-birthday-song/), in the site's berry/ivory/candle-gold system.
// Run once with `node scripts/make-singalong-candles.mjs`; the PNG is
// committed, the build never re-runs this.
import sharp from "sharp";
import { mkdir } from "node:fs/promises";

const W = 900;
const H = 500;

const candles = [
  { x: 330, h: 96 },
  { x: 396, h: 132 },
  { x: 462, h: 158 },
  { x: 528, h: 132 },
  { x: 594, h: 96 },
];

const flame = (x, topY) => `
    <line x1="${x}" y1="${topY - 8}" x2="${x}" y2="${topY - 1}" stroke="#fff2ec" stroke-width="3" />
    <path d="M ${x} ${topY - 34} C ${x + 9} ${topY - 24}, ${x + 8} ${topY - 16}, ${x} ${topY - 10} C ${x - 8} ${topY - 16}, ${x - 9} ${topY - 24}, ${x} ${topY - 34} Z" fill="#ffb347"/>
    <path d="M ${x} ${topY - 26} C ${x + 4.5} ${topY - 20}, ${x + 4} ${topY - 16}, ${x} ${topY - 13} C ${x - 4} ${topY - 16}, ${x - 4.5} ${topY - 20}, ${x} ${topY - 26} Z" fill="#ffe2ad"/>`;

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs>
    <linearGradient id="ground" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#5b2432"/>
      <stop offset="1" stop-color="#7d4136"/>
    </linearGradient>
  </defs>
  <rect width="${W}" height="${H}" rx="20" fill="url(#ground)"/>
  <!-- the sing-along party card, glowing on the dark berry field -->
  <rect x="180" y="120" width="540" height="300" rx="16" fill="#fff2ec"/>
  <rect x="180" y="120" width="540" height="18" rx="9" fill="#ff5c8a"/>
  <!-- lyric lines on the card, the name line in berry -->
  <rect x="236" y="196" width="300" height="12" rx="6" fill="#d9b3ab"/>
  <rect x="236" y="232" width="428" height="16" rx="8" fill="#57183c"/>
  <rect x="236" y="272" width="360" height="12" rx="6" fill="#d9b3ab"/>
  <rect x="236" y="308" width="260" height="12" rx="6" fill="#d9b3ab"/>
  <rect x="236" y="344" width="330" height="12" rx="6" fill="#d9b3ab"/>
  <!-- candles across the card's top edge -->
  <rect x="196" y="396" width="508" height="26" rx="13" fill="#57183c"/>
  ${candles
    .map((c) => {
      const baseY = 394;
      const topY = baseY - c.h;
      return `
    <g>
      <rect x="${c.x - 14}" y="${topY}" width="28" height="${c.h}" rx="9" fill="#fff2ec" stroke="#8a6f5f" stroke-width="3"/>
      <rect x="${c.x - 11}" y="${topY + 12}" width="22" height="10" rx="3" fill="#ff5c8a" opacity="0.85"/>
      ${flame(c.x, topY)}
    </g>`;
    })
    .join("")}
  <!-- floating sing-along notes -->
  <g fill="#ffb347">
    <ellipse cx="120" cy="150" rx="14" ry="11" transform="rotate(-16 120 150)"/>
    <rect x="130" y="88" width="6" height="62" rx="3"/>
    <path d="M 136 88 q 26 6 26 24 q -8 -10 -26 -12 Z"/>
    <ellipse cx="782" cy="300" rx="12" ry="9" transform="rotate(12 782 300)"/>
    <rect x="770" y="246" width="5" height="56" rx="2.5"/>
    <ellipse cx="736" cy="96" rx="10" ry="8" transform="rotate(-12 736 96)"/>
    <rect x="744" y="52" width="4" height="46" rx="2"/>
  </g>
</svg>`;

await mkdir("public/images", { recursive: true });
await sharp(Buffer.from(svg)).png({ compressionLevel: 9 }).toFile("public/images/singalong-candles.png");
console.log("wrote public/images/singalong-candles.png");
