// The lyric sheet builder: the one shared word-source for the free song
// (SongMaker) and the lyrics page (relationship-style-lyrics), so both
// always agree on what the song says. The dear line follows the picked
// relationship ("dear Mum, sweet Emma") and always carries the visitor's
// typed name; the style changes the words around it (classic sings the
// standard four lines, funny gets its own verse); a line about them
// becomes the closing detail line. The words come from ui-strings, the
// relationship values from the tool spec's fixed option list.

import { formatMessage } from "../../lib/ui-strings";
import type { UiStrings } from "../../lib/ui-strings";

// The tool spec's relationship options, in the order they are offered.
export const RELATIONSHIPS = [
  "friend",
  "mother",
  "father",
  "sister",
  "brother",
  "daughter",
  "son",
  "grandmother",
] as const;

export type Relationship = (typeof RELATIONSHIPS)[number];

export function asRelationship(raw: unknown): Relationship | "" {
  const value = String(raw ?? "");
  return (RELATIONSHIPS as readonly string[]).includes(value) ? (value as Relationship) : "";
}

// The salutation a relationship sings with ("Mum", "Grandma") — the warm
// word on the dear line, from the same string table the chips show.
export function relLabel(rel: string, t: UiStrings): string {
  switch (rel) {
    case "friend":
      return t.relFriend;
    case "mother":
      return t.relMum;
    case "father":
      return t.relDad;
    case "sister":
      return t.relSister;
    case "brother":
      return t.relBrother;
    case "daughter":
      return t.relDaughter;
    case "son":
      return t.relSon;
    case "grandmother":
      return t.relGrandma;
    default:
      return "";
  }
}

function lowerFirst(word: string): string {
  return word ? word.charAt(0).toLowerCase() + word.slice(1) : word;
}

// The sheet: the four melodic lines, then the optional detail line. The
// dear line always carries the name; with a relationship picked it
// salutes beside it, so the sheet holds both ("dear Mum, sweet Emma").
export function lyricSheet(
  name: string,
  style: string,
  rel: string,
  detail: string,
  t: UiStrings,
): string[] {
  const who = relLabel(rel, t);
  const dearLine = who
    ? formatMessage(t.lyricLine3Rel, { who, name })
    : formatMessage(t.lyricLine3, { name });
  const lines =
    style === "funny"
      ? [
          formatMessage(t.lyricFunny1, { name }),
          formatMessage(t.lyricFunny2, {}),
          dearLine,
          formatMessage(t.lyricFunny4, {}),
        ]
      : style === "rock"
        ? [
            formatMessage(t.lyricRock1, { name }),
            formatMessage(t.lyricRock2, {}),
            dearLine,
            formatMessage(t.lyricRock4, {}),
          ]
      : [
          formatMessage(t.lyricLine1, {}),
          formatMessage(t.lyricLine2, {}),
          dearLine,
          formatMessage(t.lyricLine4, {}),
        ];
  const trimmed = detail.trim();
  if (trimmed) {
    lines.push(formatMessage(t.lyricDetailLine, { name, detail: lowerFirst(trimmed) }));
  }
  return lines;
}
