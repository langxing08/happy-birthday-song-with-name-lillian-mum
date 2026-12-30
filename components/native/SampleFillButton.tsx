"use client";

// A sample card's one action: back-fills the sample's name, style and
// recipient into the song maker (window event — the maker is the one client
// component listening) and hands the visitor back to the input area with a
// smooth scroll. The recipient token (mum/dad/friend/child) is content-side
// and language-neutral; it maps to the spec's relationship value the maker's
// chips hold, so the filled form sings the same dear line the sample shows.

import { formatMessage, styleLabelFor } from "../../lib/ui-strings";
import type { UiStrings } from "../../lib/ui-strings";

// The sample's recipient token to the maker's spec value; unknown tokens
// leave the dear line on the plain name.
const WHO_TO_REL: Record<string, string> = {
  mum: "mom",
  dad: "dad",
  friend: "friend",
  sister: "sister",
  brother: "brother",
  grandma: "grandma",
  grandpa: "grandpa",
  child: "",
};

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
      data-shipsite-sample=""
      data-shipsite-example=""
      data-sample-fill={`${style}:${who}`}
      onClick={() => {
        window.dispatchEvent(
          new CustomEvent("songmaker-fill", {
            detail: { name, style, relationship: WHO_TO_REL[who] ?? "" },
          }),
        );
        document.getElementById("song-maker")?.scrollIntoView({ behavior: "smooth", block: "start" });
      }}
    >
      {formatMessage(t.makeOneLikeThis, { name })}
    </button>
  );
}
