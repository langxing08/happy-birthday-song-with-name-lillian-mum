"use client";

// A sample card's one action: back-fills the sample's name, style and
// recipient into the song maker (window event — the maker is the one client
// component listening) and hands the visitor back to the input area with a
// smooth scroll. The recipient token (friend/family/colleague/partner, plus
// the legacy mum/dad/child) is content-side and language-neutral; the maker
// maps it onto its relationship chips and shows the localized label there.

import { formatMessage } from "../../lib/ui-strings";
import type { UiStrings } from "../../lib/ui-strings";

export function SampleFillButton({
  t,
  name,
  style,
  who,
}: {
  t: UiStrings;
  name: string;
  style: string;
  who: string;
}) {
  return (
    <button
      type="button"
      className="ss-secondary"
      data-sample-fill={`${style}:${who}`}
      onClick={() => {
        window.dispatchEvent(
          new CustomEvent("songmaker-fill", {
            detail: { name, style, who },
          }),
        );
        document.getElementById("song-maker")?.scrollIntoView({ behavior: "smooth", block: "start" });
      }}
    >
      {formatMessage(t.makeOneLikeThis, { name })}
    </button>
  );
}
