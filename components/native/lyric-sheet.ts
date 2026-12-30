// The lyric sheet builder: the one shared word-source for the home song
// (birthday-song-synth) and the lyrics tools (birthday-lyrics-render), so
// both always agree on what the song says. The dear line follows the picked
// relationship ("dear Mom, sweet Emma") and always carries the visitor's
// typed name; the style changes the words around it (classic sings the
// standard four lines, funny and rock get their own verses); a line about them
// becomes the closing detail line. The words come from ui-strings, the
// relationship values from the tool spec's fixed option list.

import { formatMessage } from "../../lib/ui-strings";
import type { UiStrings } from "../../lib/ui-strings";

// The tool spec's relationship options, in the order they are offered
// (the "none" state — just the name — is the tools' default).
export const RELATIONSHIPS = [
  "mom",
  "dad",
  "sister",
  "brother",
  "friend",
  "grandma",
  "grandpa",
] as const;

export type Relationship = (typeof RELATIONSHIPS)[number];

export function asRelationship(raw: unknown): Relationship | "" {
  const value = String(raw ?? "");
  return (RELATIONSHIPS as readonly string[]).includes(value) ? (value as Relationship) : "";
}

// The salutation a relationship sings with ("Mom", "Grandpa") — the warm
// word on the dear line, from the same string table the chips show.
export function relLabel(rel: string, t: UiStrings): string {
  switch (rel) {
    case "mom":
      return t.relMom;
    case "dad":
      return t.relDad;
    case "sister":
      return t.relSister;
    case "brother":
      return t.relBrother;
    case "friend":
      return t.relFriend;
    case "grandma":
      return t.relGrandma;
    case "grandpa":
      return t.relGrandpa;
    default:
      return "";
  }
}

function lowerFirst(word: string): string {
  return word ? word.charAt(0).toLowerCase() + word.slice(1) : word;
}

// The sheet: the four melodic lines, then the optional detail line. The
// dear line always carries the name; with a relationship picked it
// salutes beside it, so the sheet holds both ("dear Mom, sweet Emma").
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

// The full song's twenty-line sheet (the paid product): the chorus, the
// greeting verse with the salutation, three wish verses and the chorus
// reprise — the same dear line through all five, the way the engine sings
// it. The style swaps only the chorus lines' words.
export function lyricSheetFull(
  name: string,
  style: string,
  who: string,
  t: UiStrings,
): string[] {
  const dear = who
    ? formatMessage(t.lyricLine3Rel, { who, name })
    : formatMessage(t.lyricLine3, { name });
  const chorus =
    style === "funny"
      ? [
          formatMessage(t.lyricFunny1, { name }),
          formatMessage(t.lyricFunny2, {}),
          dear,
          formatMessage(t.lyricFunny4, {}),
        ]
      : style === "rock"
        ? [
            formatMessage(t.lyricRock1, { name }),
            formatMessage(t.lyricRock2, {}),
            dear,
            formatMessage(t.lyricRock4, {}),
          ]
        : [
            formatMessage(t.lyricLine1, {}),
            formatMessage(t.lyricLine2, {}),
            dear,
            formatMessage(t.lyricLine4, {}),
          ];
  const wishes = [
    [
      formatMessage(t.lyricFull3L1, {}),
      formatMessage(t.lyricFull3L2, {}),
      dear,
      formatMessage(t.lyricFull3L4, {}),
    ],
    [
      formatMessage(t.lyricFull4L1, {}),
      formatMessage(t.lyricFull4L2, {}),
      dear,
      formatMessage(t.lyricFull4L4, {}),
    ],
    [
      formatMessage(t.lyricFull5L1, {}),
      formatMessage(t.lyricFull5L2, {}),
      dear,
      formatMessage(t.lyricFull5L4, {}),
    ],
  ];
  return [...chorus, ...wishes.flat(), ...chorus];
}
