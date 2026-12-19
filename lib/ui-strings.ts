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
  vocalWorking: "Singing your preview for real… (about 20 seconds)",
  listenExample: "▶ Listen to an example",
  pauseExample: "⏸ Pause the example",
  tryExample: "Try an example:",
  promptLine: "Type a name, press play — hear it sung.",
  // Shown only when the sung service is not connected (the honest fallback),
  // and the honest degradations when a sung request fails or runs out of credit.
  synthFallback:
    "Synth preview — your browser's synthesized song, not sung vocals. Real sung previews switch on automatically once singing is connected.",
  vocalBalance:
    "The studio is out of singing credit right now, so this is the browser's synth song instead — nothing was wrong with your request; the studio's account needs a top-up.",
  vocalRateLimited:
    "Too many sung previews from this connection right now — try again in a minute.",
  vocalDegraded:
    "The sung preview took too long this time — here's the browser's synth song instead.",
  // The neutral line before any sung attempt: no synth disclaimer until a
  // request actually fails or finds singing not connected.
  previewNeutral:
    "Press play to hear a real sung preview with the name sung in.",
  // The paid lane after the free sung preview ends: the full sung MP3.
  vocalFullCta: "Get the full sung MP3 — $2.99",
  vocalFullNote: "The free preview sings the first lines; the full song is yours to download and keep.",
  resultTitle: "Your birthday song",
  resultEmpty: "Press play and the song builds right here, with the name sung in it.",
  lyricLead: "Happy birthday dear",
  lyricSheetLine: "Happy birthday to you",
  lyricSheetCaption: "Sung with the name you typed — the free ~20-second preview plays right here on the page.",
  errorNameRequired: "Type a name first — the song sings the name you give it.",
  errorRender: "The browser could not build the audio. Press play to try again.",
  seek: "Seek through the song",
  timeNow: "{position} of {total}",
  downloadFileBase: "happy-birthday",
  fileVoiceNote: "The free sung preview (~20 seconds) plays right here; the downloadable full song is the $2.99 option.",
  share: "Share",
  shareCopied: "Copied — paste the link in a message",
  rebuild: "Name or style changed — press play to rebuild.",
  songRegion: "Birthday song player",
  // Example control (the sample a visitor can load and play)
  exampleButton: "Try an example: Mateo",
  // The settings most visitors leave alone (singing language) fold behind this label.
  moreOptions: "More options",
  // Example licence line
  exampleCredit: "Example name from our own test list — pressing it requests a real sung preview the same way your own name does; no sample audio ships with the page.",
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
  // MP3 download — the format every visitor takes away
  downloadMp3: "Download audio",
  mp3Working: "Encoding MP3…",
  mp3Error: "Could not encode the MP3 — press download to try again.",
  // Studio vocal — the ai-vocal-render lane: a paid, sung render of the
  // shared name, one song per credit. Price is on the button (shown before
  // any press); errors name their cause next to the control that met them.
  studioAction: "Studio vocal · $2.99",
  studioIdle: "A studio vocal sings your name into the song — one song is $2.99, five for $9.99.",
  studioLeftOne: "1 studio render is ready on this browser — press to sing it.",
  studioLeftMany: "{n} studio renders are ready on this browser.",
  studioStage1: "Scheduling the studio session…",
  studioStage2: "Singing the name…",
  studioStage3: "Mixing your MP3…",
  studioNoName: "Type a name first — the studio sings the name you give it.",
  studioLimitLine: "Studio vocals are sung to order: one song with {name} in the lyrics is $2.99.",
  studioLimitTitle: "Hear it sung for real",
  studioBuyButton: "Get the studio vocal — $2.99",
  studioBuyTerms: "One-time $2.99. Your render never expires.",
  studioNotConnected: "Studio singing isn't connected yet — your free browser song still works.",
  studioFailed: "The studio didn't answer — nothing was charged. Try again in a moment.",
  studioRateLimited: "Too many studio renders right now — try again in a minute.",
  studioResultCaption: "Sung with the name woven into the words — press play, then download.",
  // Offer — the result paywall moment, the pricing contract's entry offer
  offerTitle: "Want it sung?",
  offerBullet1: "A studio vocal sings the name into the words",
  offerBullet2: "Studio-grade MP3, downloaded and kept",
  offerBullet3: "Renders never expire — use it any birthday",
  offerButton: "Get AI Vocal Song — $2.99 once",
  offerTerms: "One-time $2.99. No account, nothing to renew.",
  offerNotNow: "Not now",
  offerWorkaround: "Your free sung preview stays free to replay.",
  studioPackCompare: "Five studio songs for $9.99 (save $5) — the pack is on the same checkout page.",
  // Checkout not connected — said once, where the visitor decides
  planComingSoon: "Checkout isn't connected yet — nothing is for sale today.",
  // Pricing columns: each column lists the sizes it sells as visible rows
  // (data-shipsite-plan-option). The entry lead says the once-only fact;
  // each column's action area carries new information about the size it
  // sells — how far the renders go — instead of repeating the price.
  planColSubLead: "One song or a five-song pack — pay once, nothing to renew.",
  planColPackLead: "The pack: five studio songs, pay once.",
  planColSubNote: "One render sings the whole song — the name woven into the lyrics, an MP3 to keep.",
  planColPackNote: "Five renders cover a family's worth of birthdays — they never expire.",
  planRowPro: "Studio vocal — one song",
  planRowProSize: "1 studio render, never expires",
  planRowProPrice: "$2.99 once · $2.99 a song",
  planRowYearly: "Vocal pack — five songs",
  planRowYearlySize: "5 studio renders, never expire",
  planRowYearlyPrice: "$9.99 once · $2 a song",
  planRowPack: "Vocal pack — five songs",
  planRowPackSize: "5 studio renders, never expire",
  planRowPackPrice: "$9.99 once · $2 a song",
  // Pricing page cards — the plans, prices straight from the contract
  planFreeAction: "Make a free song",
  planFreeTerms: "No account, no card, nothing to cancel.",
  planProAction: "Get AI Vocal Song — $2.99",
  planProTerms: "One song sung with your name. Pay once, never expires.",
  planYearlyAction: "AI Vocal Pack – 5 Songs — $9.99",
  planYearlyTerms: "Five studio songs. Pay once, never expires.",
  planPackAction: "AI Vocal Pack – 5 Songs — $9.99",
  planPackTerms: "Five studio songs. Pay once, never expires.",
  // Pricing page #purchases — the buyer's own record (one-time buys, no
  // subscription: manage = sign in / see orders / restore cross-device)
  purchasesTitle: "Your purchases",
  purchasesLead: "Every plan is a one-time buy — no subscription, nothing recurring. Purchases made on this account or device appear here, with the renders each one has left.",
  purchasesManage: "Manage your purchase",
  purchasesManageNote: "Bought on another device, or cleared your browser? Manage signs you in and brings your orders back to this list.",
  purchasesChecking: "Checking your purchases…",
  purchasesSignInLead: "To see purchases from another device:",
  purchasesSignInLink: "Sign in with Google",
  purchasesSignInFirst: "Sign in first — restore matches orders to your verified Google identity.",
  purchasesEmpty: "No purchases on this account yet. Anything you buy shows up in this list.",
  purchasesRestore: "Restore purchases",
  purchasesRestoring: "Restoring…",
  purchasesRestoredOne: "1 purchase restored to this account.",
  purchasesRestoredMany: "purchases restored to this account.",
  purchasesRestoreNone: "Nothing to restore — no past order is waiting on this identity.",
  purchasesRestoreError: "Restore failed. Try again, or write to us through the contact page.",
  purchasesLookupFailed: "Purchases could not be loaded right now — try the manage link above.",
  purchasesSkuSingle: "AI Vocal Song",
  purchasesSkuPack: "AI Vocal Pack – 5 Songs",
  purchasesSkuEarlier: "Earlier purchase",
  purchasesRenderLeft: "render left",
  purchasesRendersLeft: "renders left",
  purchasesOrderPaid: "Paid",
  // Shown when a paid checkout bounces back with checkout=unavailable in the
  // URL: the honest reason, not a dead button. The store line covers the
  // Waffo 403 "store not approved" case, the generic one everything else.
  checkoutUnavailableStore: "Checkout is temporarily unavailable while our payment store finishes approval. The free sung preview still works — please check back soon.",
  checkoutUnavailableGeneric: "Checkout is temporarily unavailable right now. The free sung preview still works — please try again soon.",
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

/** Fill "{name}" slots: formatMessage(t.studioLimitLine, { name: "Mateo" }). */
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
