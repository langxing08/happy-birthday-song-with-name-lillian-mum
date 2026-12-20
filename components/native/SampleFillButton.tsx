"use client";

// A sample card's one action: back-fills the sample's name, style and
// recipient into the song maker (window event — the maker is the one client
// component listening) and hands the visitor back to the input area with a
// smooth scroll. The recipient token (mum/dad/friend/child) is content-side
// and language-neutral; it maps to the localized relationship value the
// maker's select actually holds, so what lands in the form is what the
// visitor's language shows.

import { formatMessage, relLabelFor, styleLabelFor } from "../../lib/ui-strings";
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
            detail: { name, style, relationship: relLabelFor(t, who) },
          }),
        );
        document.getElementById("song-maker")?.scrollIntoView({ behavior: "smooth", block: "start" });
      }}
    >
      {formatMessage(t.makeOneLikeThis, { name })}
    </button>
  );
}
