"use client";

// The download page's one-tap names: a chip fills the maker's name field
// and sings at once (the maker's fill handler runs the song on the filled
// name). A chip carries no style and no relationship, so a style or a who
// the visitor already picked is never reset.

import type { UiStrings } from "../../lib/ui-strings";

// The names the download page's copy names as the ones people type most.
const CHIP_NAMES = ["Emma", "Liam", "Sofia", "Noah", "Mom", "Dad", "Grandma", "Grandpa"] as const;

export function NameChips({ t }: { t: UiStrings }) {
  return (
    <div className="ss-chips" data-shipsite-sample="">
      <span className="ss-chips-label">{t.chipTap}</span>
      <div className="ss-chips-row">
        {CHIP_NAMES.map((name) => (
          <button
            key={name}
            type="button"
            className="ss-chip"
            onClick={() => {
              window.dispatchEvent(new CustomEvent("songmaker-fill", { detail: { name } }));
              document.getElementById("song-maker")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
            }}
          >
            {name}
          </button>
        ))}
      </div>
    </div>
  );
}

export default NameChips;
