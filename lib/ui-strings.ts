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
  vocalWorking: "Generating your song…",
  listenExample: "▶ Listen to an example",
  tryExample: "Try an example:",
  promptLine: "Type a name, press play.",
  synthLabel: "Synthesized audio preview — not a human-sung vocal",
  offerLine: "Like it? Download the full MP3 — $3.99",
  offerBuy: "Buy the MP3 — $3.99",
  resultTitle: "Your birthday song",
  resultEmpty: "Press play and the song builds right here, with the name sung in it.",
  lyricLead: "Happy birthday dear",
  lyricSheetLine: "Happy birthday to you",
  lyricSheetCaption: "Sung with the name you typed — everything stays on your device.",
  errorNameRequired: "Type a name first — the song sings the name you give it.",
  errorRender: "The browser could not build the audio. Press play to try again.",
  seek: "Seek through the song",
  timeNow: "{position} of {total}",
  download: "Download recording (WAV)",
  downloadFileBase: "happy-birthday",
  fileVoiceNote: "The saved file sings the name with the song's own voice; while it plays here, your browser's voice speaks the name too.",
  share: "Share",
  shareCopied: "Copied — paste the link in a message",
  rebuild: "Name or style changed — press play to rebuild.",
  songRegion: "Birthday song player",
  // Example control (the sample a visitor can load and play)
  exampleButton: "Try an example: Mateo",
  // The settings most visitors leave alone (style, singing language) fold behind this label.
  moreOptions: "More options",
  // Pricing columns: each column lists the sizes it sells as visible rows
  // (data-shipsite-plan-option). The "coming soon" fact is said once, in the
  // entry lead where the visitor decides; each column's action area instead
  // carries new information about the size it sells — how far an allowance
  // goes — instead of repeating the sentence.
  planComingSoon: "Coming soon — nothing to buy today.",
  planColSubLead: "One plan, two sizes — pick monthly or yearly.",
  planColPackLead: "One pack, one size — pay once, nothing to renew.",
  planColSubNote: "500 a month is room for about 16 songs a day — a whole classroom of birthdays several times over.",
  planColPackNote: "At one song a week, a pack still has plays left in its third year — its size and price are in the row above.",
  planRowPro: "Pro monthly",
  planRowProSize: "500 cloud generations a month",
  planRowProPrice: "$7 a month · $0.014 a generation",
  planRowYearly: "Pro yearly",
  planRowYearlySize: "The same monthly allowance as Pro monthly",
  planRowYearlyPrice: "$70 a year (about $5.83 a month) · $0.0117 a generation",
  planRowPack: "Credit pack — one-time",
  planRowPackSize: "120 cloud generations, never expire",
  planRowPackPrice: "$3.99 once · $0.033 a generation",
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
  tableChecked: "Angles checked",
  guideAsideTitle: "Ready to hear yours?",
  guideAsideBody:
    "Pick a line from the table, type it into the funny generator, and hear it sung in your browser — free, no sign-up.",
  faqTitle: "Questions people ask",
  backToTool: "Make a birthday song now",
  // Voice language — the browser voice that speaks the name line
  fieldLanguage: "Voice language",
  langEn: "English",
  langEs: "Spanish",
  langFr: "French",
  langDe: "German",
  langHi: "Hindi",
  langZh: "Chinese",
  voiceLineEn: "Happy birthday dear {name}. Happy birthday to you.",
  voiceLineEs: "Cumpleaños feliz, {name}. Cumpleaños feliz.",
  voiceLineFr: "Joyeux anniversaire, {name}. Joyeux anniversaire.",
  voiceLineDe: "Zum Geburtstag viel Glück, {name}. Zum Geburtstag viel Glück.",
  voiceLineHi: "जन्मदिन मुबारक हो, {name}। जन्मदिन मुबारक हो।",
  voiceLineZh: "祝你生日快乐，{name}。祝你生日快乐。",
  // MP3 download (the free tier's format, per the pricing contract)
  downloadMp3: "Download MP3",
  mp3Working: "Encoding MP3…",
  mp3Error: "Could not encode the MP3 — the WAV download still works.",
  // AI lyrics — the paid lane: cloud-written verses for the sheet (the
  // contract's metered entitlement), while the song itself stays free
  aiButton: "Write lyrics with AI",
  aiWorking: "Writing your lyrics…",
  aiLeft: "{n} AI lyrics left",
  aiNotConnected: "AI lyrics aren't connected yet — your in-browser song still works.",
  aiError: "The AI lyrics didn't come back — your in-browser lyrics are still here.",
  aiDone: "New verses written — press play and sing along.",
  // Offer — the result paywall moment, the pricing contract's entry offer
  offerTitle: "Make every verse about them",
  offerBullet1: "120 cloud generations that never expire",
  offerBullet2: "Pay once, nothing to renew",
  offerButton: "Get Credit pack — $3.99 once",
  offerTerms: "One-time payment. Credits never expire.",
  offerNotNow: "Not now",
  offerWorkaround: "The free song on this page is yours to keep either way.",
  // Quota limit — a buyer who has spent their pack's 120 credits
  quotaTitle: "You've spent the 120 AI lyrics in your pack",
  quotaButton: "Add 120 AI lyrics — $3.99 once",
  quotaFreeLabel: "Credits left",
  quotaPaidLabel: "With a new pack",
  quotaWorkaround: "The in-browser lyrics still work any time — your song is unchanged.",
  // Pricing page cards — the four plans, prices straight from the contract
  planFreeAction: "Make a free song",
  planFreeTerms: "No account, no card, nothing to cancel.",
  planProAction: "Get Pro — $7 a month",
  planProTerms: "500 AI lyric generations a month. Cancel anytime.",
  planYearlyAction: "Get Pro yearly — $70 a year",
  planYearlyTerms: "Billed $70 a year — save $14 over the first year against the regular monthly price.",
  planPackAction: "Get Credit pack — $3.99 once",
  planPackTerms: "One-time payment. Credits never expire.",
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
