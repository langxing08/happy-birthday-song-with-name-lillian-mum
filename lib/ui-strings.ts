// The words the site's own code writes, in every language the site serves.
//
// Page copy lives in content/*.json. Everything else a visitor reads comes
// from here: a tool's labels, buttons, placeholders, progress and result
// states, error messages and their fixes, aria-labels, the header's and the
// footer's own words. A component never writes a sentence inline.
//
// How a page uses it: the page (a server component) knows its language
// (the resolved locale's code, or siteConfig.language) and passes
// `uiStringsFor(language)` to its "use client" tool as a prop; the tool
// renders `t.someKey`. This module imports nothing, so a client component
// that does import it ships only these strings, never lib/site-config.json.
// A new language is then a data change: add its entry below and its pages
// under /{code}/, and no component changes.

/** Every string the site's code uses, in the primary language. */
const primary = {
  // Chrome
  skipToContent: "Skip to content",
  mainNavLabel: "Main",
  brandHome: "Happy Birthday Song with Name — home",
  // Song maker fields
  fieldName: "Name or title",
  fieldStyle: "Style",
  namePlaceholder: "Lillian, Mum, Grandpa Joe…",
  styleClassic: "Classic",
  styleFunny: "Funny",
  // Song maker actions and states
  playNotReady: "Type a name to play",
  play: "Play song",
  pause: "Pause",
  resume: "Resume song",
  working: "Building your song…",
  resultTitle: "Your birthday song",
  resultEmpty: "Press play and the song builds right here, with the name sung in it.",
  lyricLead: "Happy birthday dear",
  lyricSheetLine: "Happy birthday to you",
  lyricSheetCaption: "Sung with the name you typed — everything stays on your device.",
  errorNameRequired: "Type a name first — the song sings the name you give it.",
  errorRender: "The browser could not build the audio. Press play to try again.",
  seek: "Seek through the song",
  timeNow: "{position} of {total}",
  download: "Download audio (WAV)",
  downloadFileBase: "happy-birthday",
  fileVoiceNote: "The saved file sings the name with the song's own voice; while it plays here, your browser's voice speaks the name too.",
  share: "Share",
  shareCopied: "Copied — paste the link in a message",
  rebuild: "Name or style changed — press play to rebuild.",
  songRegion: "Birthday song player",
  // Example control (the sample a visitor can load and play)
  exampleButton: "Try an example: Mateo",
  exampleCredit: "Example name from our own test list — the song is built fresh in your browser; nothing pre-recorded ships with the page, so the example is free for any use.",
  // Contact form
  contactFormTitle: "Send a message",
  contactFormLead: "Write to the site's owner. A reply goes to the email you give.",
  contactName: "Your name (optional)",
  contactEmail: "Your email",
  contactMessage: "Your message",
  contactSend: "Send message",
  contactSending: "Sending…",
  contactOk: "Message stored — thank you. The owner reads every message.",
  contactError: "The message could not be stored. Check the fields and try again.",
  contactRateLimited: "Too many messages from this connection right now — try again in a few minutes.",
  // Legal pages
  legalUpdated: "Last updated",
  faqTitle: "Questions people ask",
  backToTool: "Make a birthday song now",
  // The paid MP3 unlock (offer decision B: free listening, paid MP3 download).
  payUnlock: "Unlock full MP3 download — $3.99",
  payNote: "Listening is free as often as you like. The full five-verse MP3 download — the whole sheet above — is a one-time $3.99. No account, no subscription.",
  payPending: "Thanks — your payment is being confirmed. If the download has not unlocked in a minute, restore it below with the email you paid with.",
  payUnavailable: "The MP3 checkout is not connected yet — listening and the WAV download stay free.",
  downloadFull: "Download full MP3 (5 verses)",
  payWorking: "Encoding your MP3…",
  payEncodeError: "The MP3 could not be encoded — press the button to try again.",
  restoreOpen: "Already bought the MP3? Restore your download",
  restoreEmailLabel: "Your email",
  restoreEmailPlaceholder: "you@example.com",
  restoreSend: "Restore",
  restoreWorking: "Restoring…",
  restoreOk: "Purchase restored — your full MP3 download is ready.",
  restoreNotFound: "No purchase found for that email. Check the address you paid with.",
  restoreError: "Restore failed — try again in a minute.",
} satisfies Record<string, string>;

export type UiStringKey = keyof typeof primary;
export type UiStrings = Record<UiStringKey, string>;

/** Each secondary language, keyed by its locale code ("es", "pt"). Written
 * for that market, not translated word for word: its examples, units and
 * genres are the ones its visitors know. A key left out shows the primary
 * text, which QA reports on that locale's pages. */
const translations: Record<string, Partial<UiStrings>> = {};

/** The strings of one language, the primary text filling any key it lacks. */
export function uiStringsFor(language: string): UiStrings {
  const code = (language || "").trim().toLowerCase();
  const own = translations[code] ?? translations[code.split("-")[0]] ?? {};
  return { ...primary, ...own } as UiStrings;
}

/** Fill "{name}" slots: formatMessage(t.toolErrorTooLarge, { limit: "50 MB" }). */
export function formatMessage(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (slot, name: string) => (name in values ? String(values[name]) : slot));
}

/** A number as this language writes it (1,234.5 or 1.234,5). */
export function formatNumber(value: number, language: string, options?: Intl.NumberFormatOptions): string {
  return new Intl.NumberFormat(language || "en", options).format(value);
}

/** A price in its own currency, as this language writes it (R$ 29,90, 9,99 €). */
export function formatPrice(amount: number, currency: string, language: string): string {
  return new Intl.NumberFormat(language || "en", { style: "currency", currency }).format(amount);
}
