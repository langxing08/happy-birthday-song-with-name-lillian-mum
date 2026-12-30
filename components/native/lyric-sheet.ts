// The lyric sheet builder: the one shared word-source for the home tool,
// the lyrics page and the funny generator, so every page agrees on what
// the song says. The dear line sings the relationship's salutation word
// ("dear colleague, sweet Emma") and always carries the typed name; the
// style shapes the verse around it; the visitor's feeling line is quoted
// back as the dedication. Words come from ui-strings; the relationship
// values are the tool spec's fixed option list.

import { formatMessage } from "../../lib/ui-strings";
import type { UiStrings } from "../../lib/ui-strings";

// The tool spec's relationship options, in the order they are offered.
export const RELATIONSHIPS = ["friend", "family", "partner", "colleague", "child"] as const;

export type Relationship = (typeof RELATIONSHIPS)[number];

export function asRelationship(raw: unknown): Relationship | "" {
  const value = String(raw ?? "");
  return (RELATIONSHIPS as readonly string[]).includes(value) ? (value as Relationship) : "";
}

/** The chip label a relationship shows ("Family member"). */
export function relLabel(rel: string, t: UiStrings): string {
  switch (rel) {
    case "friend":
      return t.relFriend;
    case "family":
      return t.relFamily;
    case "partner":
      return t.relPartner;
    case "colleague":
      return t.relColleague;
    case "child":
      return t.relChild;
    default:
      return "";
  }
}

/** The word the song sings on the dear line — the relationship itself. */
export function salutationWord(rel: string): string {
  return rel;
}

/** The relationship's own couplet — the two lines only this bond sings. */
export function relCouplet(rel: string, t: UiStrings): [string, string] | undefined {
  switch (rel) {
    case "friend":
      return [t.relLineFriend1, t.relLineFriend2];
    case "family":
      return [t.relLineFamily1, t.relLineFamily2];
    case "partner":
      return [t.relLinePartner1, t.relLinePartner2];
    case "colleague":
      return [t.relLineColleague1, t.relLineColleague2];
    case "child":
      return [t.relLineChild1, t.relLineChild2];
    default:
      return undefined;
  }
}

function lowerFirst(word: string): string {
  return word ? word.charAt(0).toLowerCase() + word.slice(1) : word;
}

/** The verse a style brings: its first, second and last lines. */
function verse(style: string, t: UiStrings): [string, string, string] {
  switch (style) {
    case "funny":
      return [t.lyricFunny1, t.lyricFunny2, t.lyricFunny4];
    case "rock":
      return [t.lyricRock1, t.lyricRock2, t.lyricRock4];
    default:
      return [t.lyricLine1, t.lyricLine2, t.lyricLine4];
  }
}

/** The style's own flavour line, sung after the verse (classic keeps the
 * standard four lines and adds none). */
function styleFlavour(style: string, t: UiStrings): string | "" {
  switch (style) {
    case "pop":
      return t.lyricPop;
    case "edm":
      return t.lyricEdm;
    case "lullaby":
      return t.lyricLullaby;
    case "jazz":
      return t.lyricJazz;
    case "acoustic":
      return t.lyricAcoustic;
    case "funny":
      return t.lyricFunnyExtra;
    case "rock":
      return t.lyricRockExtra;
    default:
      return "";
  }
}

/** The composed full song's sheet: the style's verse, the dear line
 * carrying salutation and name, the style's flavour line, the
 * relationship's couplet and the quoted feeling. */
export function fullSheet(name: string, style: string, rel: string, feeling: string, t: UiStrings): string[] {
  const [first, second, last] = verse(style, t);
  const salutation = salutationWord(rel);
  const dearLine = salutation
    ? formatMessage(t.lyricLine3Rel, { who: salutation, name })
    : formatMessage(t.lyricLine3, { name });
  const lines = [first, second, dearLine, last];
  const flavour = styleFlavour(style, t);
  if (flavour) lines.push(flavour);
  const couplet = relCouplet(rel, t);
  if (couplet) lines.push(couplet[0], couplet[1]);
  const trimmed = feeling.trim();
  if (trimmed) lines.push(formatMessage(t.lyricFeelingLine, { name, detail: lowerFirst(trimmed) }));
  return lines;
}

/** The free preview's sung lines: the style's verse with the name-only
 * dear line (the preview never sings the relationship). */
export function previewSheet(name: string, style: string, t: UiStrings): string[] {
  const [first, second, last] = verse(style, t);
  return [first, second, formatMessage(t.lyricLine3, { name }), last];
}
