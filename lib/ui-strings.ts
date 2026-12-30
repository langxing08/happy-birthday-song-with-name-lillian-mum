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

  // Song maker fields (free lane: sung in the visitor's browser)
  fieldName: "The birthday person's name",
  fieldNameWho: "Who’s this song for?",
  namePlaceholder: "e.g. Emma, Uncle Ray, Mateo…",
  fieldStyle: "Style",
  styleClassic: "Classic",
  styleFunny: "Funny",
  styleRock: "Rock",
  stylePop: "Pop",
  styleEdm: "EDM",
  styleLullaby: "Lullaby",
  styleJazz: "Jazz",
  styleAcoustic: "Acoustic",
  styleAuditionAria: "Listen to two seconds of the {style} style",
  styleAuditionHint: "2s listen",
  stylePreviewAria: "Hear the {style} style",
  stylePreviewPlaying: "Playing…",
  stylePreviewError: "Style preview unavailable right now — try again in a moment.",
  singAction: "Sing the free preview",
  singMicro: "No email. No sign-up. Sung right here in your browser.",
  singNotReady: "Type the birthday person's name to start the song.",
  singError: "The song didn't come out this time — try again in a moment.",
  working: "Singing your song…",
  tipCard: "Tip: a scene like “loves camping” beats “nice and funny”.",
  errorRetry:
    "That didn't come back this time — your name and style are still here exactly as you left them. Press retry and we'll sing it again.",
  retryButton: "Retry",
  chunkBrokenNote:
    "The page updated in the background while you were working. Nothing you typed or picked is lost — reload to keep going.",
  chunkReload: "Reload the page",
  playAgain: "Play again",
  tryAnotherStyle: "Try another style",
  makeOneLikeThis: "Make one like this",
  restoreLink: "Bought it before? Restore your purchase by email",
  exampleLyric: "“Happy birthday dear {name}…”",

  // Result: the lyric sheet and the player
  resultTitle: "Your birthday song",
  lyricLine1: "Happy birthday to you",
  lyricLine2: "Happy birthday to you",
  lyricLine3: "Happy birthday dear {name}",
  lyricLine4: "Happy birthday to you",
  play: "Play song",
  pause: "Pause",
  resume: "Resume song",
  seek: "Seek through the song",
  timeNow: "{position} of {total}",
  candlesLabel: "Candles lighting as the song plays",
  mp3Working: "Encoding MP3…",
  mp3Error: "Could not encode the MP3 — press download to try again.",
  errorNameRequired: "Type a name first — the song sings the name you give it.",
  errorRender: "The preview could not be built — press the button to try again.",

  // Downloads, copy, share
  downloadWav: "Download WAV",
  downloadMp3: "Download audio",
  downloadLyrics: "Download lyrics",
  copyLyrics: "Copy lyrics",
  copied: "Copied",
  share: "Share",
  shareCopied: "Copied — paste the link in a message",
  downloadFileBase: "happy-birthday",

  // Example controls (a real run of the same engine, no sample file ships)
  tryExample: "Try an example:",
  exampleButton: "Try the example — {name}",
  exampleTag: "Example — now try your own name",
  exampleCredit:
    "The example is composed fresh in your browser by the same engine as your own name — no audio file ships with the page.",

  // The settings most visitors leave alone, folded in one closed row
  moreOptions: "More options",

  // The full-song brief: who it is for and the feeling to weave in
  fieldRelationship: "Who is it for",
  relationshipHint: "This is what changes the “dear” line and adds their couplet.",
  whoCaption: "Pick who it’s for — optional.",
  relFriend: "Friend",
  relFamily: "Family member",
  relPartner: "Partner",
  relColleague: "Colleague",
  relChild: "Child",
  fieldFeeling: "Your feeling in one line (optional)",
  feelingPlaceholder: "e.g. You made this year brighter",
  feelingChars: "{count} of 140",
  feelingNote: "Woven into your song's sheet below — the full version sings it once you unlock.",

  // The full-version lane: composed in the browser, sung when signed in + paid
  creditsLeftOne: "1 full song is ready on this account — any style, your feeling sung in.",
  creditsLeftMany: "{count} full songs are ready this month on this account.",
  fullAction: "Compose the full song",
  fullWorking: "Composing the full song…",
  fullSheetLabel: "The full version sings this sheet:",
  fullAuthLine:
    "Sign in free and the full version sings this sheet aloud — the dear line, their couplet and your feeling, all sung.",
  fullAuthButton: "Sign in with Google",
  fullSignedLine: "You're signed in — the Birthday Pass or Pro turns this sheet into the sung full version.",
  fullReadyLine: "Every line below is sung in order.",
  fullError: "The full song didn't come out this time — nothing was used. Press the button to try again.",
  signInLink: "Sign in with Google",
  planBadgeFree: "Free — 20-second name preview",
  planBadgePass: "Birthday Pass — 1 full song ready",
  planBadgePro: "Pro — {count} full songs left this month",
  resultHint: "Press play to hear your sung preview.",
  fileNote: "The WAV keeps the melody and the name — yours to keep and share.",

  // The limit moment: a free visitor reaching for the MP3 or the full length
  limitTitle: "The MP3 and the full length live in the full song",
  limitFreeLine: "Free: 20-second name preview, WAV download",
  limitPaidLine: "Full song: every line sung, your feeling woven in, MP3 download",
  limitWorkaround: "Your free preview's WAV is yours to keep — or unlock the full song now.",

  // The result moment's offer — the pricing contract's entry offer
  offerTitle: "Hear the whole song, sung end to end",
  offerBullet1: "Full-length songs in all eight styles",
  offerBullet2: "The dear line, their couplet and your feeling — all sung",
  offerBullet3: "MP3 download, yours to keep and send",
  offerButton: "Try Pro — $2.49 first month",
  offerTerms: "Then $4.99 a month · cancel anytime.",
  offerPass: "Prefer to pay once? Birthday Pass — $6.99, one full song that never expires.",
  offerNotNow: "Not now",

  // Voice language — the browser voice that sings the name line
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

  // Relationship verse tool (the funny generator and funny song pages)
  fieldWho: "Who is it for",
  whoFriend: "Friend",
  whoFamily: "Family member",
  whoChild: "Child",
  whoColleague: "Colleague",
  verseTitle: "Your birthday verse",
  salutation: "Dear {name},",
  verseCaption: "The verse and the words change with who it is for — try another relation and hear the difference.",
  singForName: "Sing for {name}",
  shareText: "A happy birthday song with {name} sung in it — made free on our site:",
  lyricsFooter: "Made free with the birthday-song maker.",
  verseFriendClassic: "Happy birthday, {name},\nA true friend through and through,\nMay this year bring you laughter\nAnd every wish come true.",
  verseFriendFunny: "Happy birthday, dear {name},\nMy favourite friend, that's true —\nYou promised to stay youthful,\nThen ate my cake too.",
  verseFamilyClassic: "Happy birthday, dear {name},\nThe heart of our family,\nMay your day be warm and joyful\nAs a family can be.",
  verseFamilyFunny: "Happy birthday, {name}!\nThe whole family agrees:\nNobody tells the stories quite\nAs long as you.",
  verseChildClassic: "Happy birthday, our little star,\nSweet {name}, shiny and new,\nMay your day be full of wonder\nAnd dreams that all come true.",
  verseChildFunny: "Happy birthday, {name}!\nOur little star grew once more —\nThere's more cake on the ceiling now\nThan cake on the floor.",
  verseColleagueClassic: "Happy birthday, {name},\nThe kindest colleague here,\nMay your meetings all be short ones\nAnd your coffee always near.",
  verseColleagueFunny: "Happy birthday, {name}!\nThe office cheers out loud:\nBest colleague in the building —\nAnd the snacks drawer's proud.",
  lyricsAction: "Show the lyrics",
  lyricsNotReady: "Type a name first",
  lyricsDedication: "Happy birthday to {name}!",
  workingLine: "Composing your song…",

  // Lyrics-with-name tool
  lyricsTitle: "Lyrics with your name",
  lyricsCaption: "The name slots into the melody line — the tune carries up to six sung notes, so long names still fit.",
  relSister: "Sister",
  relBrother: "Brother",
  relDaughter: "Daughter",
  relSon: "Son",
  relNone: "Just the name",
  lyricLine3Rel: "Happy birthday dear {who}, sweet {name}",
  lyricFunny1: "Happy birthday to {name}, you absolute legend",
  lyricFunny2: "Another trip around the sun and still going strong",
  lyricFunny4: "Make a wish, blow them out, then pass the cake",
  lyricRock1: "Happy birthday, hey {name}, rock with me",
  lyricRock2: "Loudest birthday song in history",
  lyricRock4: "Blow out the candles, one two three",
  lyricDetailLine: "Here's to {name}, who {detail}!",
  lyricPop: "May your year be as catchy as this song",
  lyricEdm: "Drop the beat, blow the candles, dance all night",
  lyricLullaby: "Dream big, sleep tight, grow slow",
  lyricJazz: "Smooth through your year, note by note",
  lyricAcoustic: "Simple as a song, warm as today",
  lyricFunnyExtra: "Happy birthday, funny one — take a bow",
  lyricRockExtra: "Turn it up — this one's yours, loud and proud",
  lyricFeelingLine: "{detail} — happy birthday, {name}.",
  relLineFriend1: "You've been there for every high and low",
  relLineFriend2: "A friend like you is the best I know",
  relLineFamily1: "The heart of every family table",
  relLineFamily2: "Another year of stories — say you're able",
  relLinePartner1: "Another year beside you, my favourite view",
  relLinePartner2: "Every day with you feels brand new",
  relLineColleague1: "The one who makes the workday bright",
  relLineColleague2: "Coffee's up — it's your day, right?",
  relLineChild1: "Our little star, a year bolder now",
  relLineChild2: "Blow the candles out — take a bow",
  copyLine: "Copy this line",
  copyAll: "Copy all lines",

  // Pricing page — the two sold tiers, prices straight from the contract.
  // The four legacy labels below stay: orders granted under the earlier
  // plan still show their own names in the purchases list.
  buySong1: "Get 1 Custom Song — $6",
  buySong3: "Get 3 Custom Songs — $12",
  buyPersonalized: "Get the Personalized Song — $3.99",
  buyCustomLyrics: "Get the Custom Lyrics Song — $9.99",
  buyPremiumStudio: "Get the Premium Studio Song — $19.99",
  buyGiftPack: "Get the Gift Pack — $24.99",
  buyPro: "Get Pro — $2.49 first month",
  buyPass: "Get the Birthday Pass — $6.99",
  buyTerms:
    "Pro is $2.49 for your first month, then $4.99/mo — cancel anytime. Birthday Pass is one payment of $6.99; nothing renews.",
  planFreeAction: "Make a free song",

  // Purchases (Pro is a monthly plan, Birthday Pass one-time: manage = sign
  // in / restore)
  purchasesTitle: "Your purchases",
  purchasesLead:
    "Pro is a monthly plan you can cancel any time; Birthday Pass is one payment. Purchases made on this account or device appear here, with the songs each one has left.",
  purchasesManage: "Manage your purchase",
  purchasesManageNote:
    "Bought on another device, or cleared your browser? Manage signs you in and brings your orders back to this list.",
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
  purchasesSkuPro: "Pro — monthly plan",
  purchasesSkuPass: "Birthday Pass — one full song",
  purchasesSkuSong1: "1 Custom Song",
  purchasesSkuSong3: "3 Custom Songs",
  purchasesSkuPersonalized: "Personalized Song",
  purchasesSkuCustomLyrics: "Custom Lyrics Song",
  purchasesSkuPremiumStudio: "Premium Studio Song",
  purchasesSkuGiftPack: "Gift Pack – 3 Songs",
  purchasesSkuEarlier: "Earlier purchase",
  purchasesSongLeft: "song left",
  purchasesSongsLeft: "songs left",
  purchasesOrderPaid: "Paid",

  // Contact form
  contactFormTitle: "Send a message",
  contactFormLead: "Write to the site's owner. A reply goes to the email you give, usually within two working days.",
  contactName: "Your name (optional)",
  contactEmail: "Your email",
  contactMessage: "Your message",
  contactSend: "Send message",
  contactSending: "Sending…",
  contactOk: "Message stored — thank you. The owner replies within two working days.",
  contactError: "The message could not be stored. Check the fields and try again.",
  contactRateLimited: "Too many messages from this connection right now — try again in a few minutes.",

  // Legal pages
  legalUpdated: "Last updated",
  docTableChecked: "Checked working on",
  tableChecked: "Angles checked",
  guideAsideTitle: "Ready to hear yours?",
  guideAsideBody:
    "Pick a line from the table, type it into the funny generator, and hear it sung — free, no sign-up.",
  faqTitle: "Questions people ask",
  backToTool: "Make a birthday song now",

  // Shown when a paid checkout bounces back with checkout=unavailable in the
  // URL: the honest reason, not a dead button.
  checkoutUnavailableStore:
    "Checkout is temporarily unavailable while our payment store finishes approval. The free sung preview still works — please check back soon.",
  checkoutUnavailableGeneric:
    "Checkout is temporarily unavailable right now. The free sung preview still works — please try again soon.",

  // The payment-failure notice (experiment conv-checkout-start-event-1221):
  // one honest line for every pay_err value the checkout bounce can carry,
  // known classes and unknown ones alike. Dismissed with dismissNotice.
  payErrNotice:
    "Checkout couldn’t start just now — this is a temporary issue on our payment provider’s side. Please try again later.",
  dismissNotice: "Dismiss",
} satisfies Record<string, string>;

export type UiStringKey = keyof typeof primary;
export type UiStrings = Record<UiStringKey, string>;

// Sample-card helpers: map a sample's language-neutral who/style token to
// the localized label the tool's capsules and select actually hold. They
// live here — a "use client" module's plain-function exports cannot be
// called from the server-rendered samples section, and both sides must
// share one source so the filled value is always a real select option.
export function relLabelFor(t: UiStrings, who: string): string {
  if (who === "family") return t.relFamily;
  if (who === "partner") return t.relPartner;
  if (who === "colleague") return t.relColleague;
  if (who === "child") return t.relChild;
  return t.relFriend;
}

export function styleLabelFor(t: UiStrings, style: string): string {
  if (style === "funny") return t.styleFunny;
  if (style === "rock") return t.styleRock;
  if (style === "pop") return t.stylePop;
  if (style === "edm") return t.styleEdm;
  if (style === "lullaby") return t.styleLullaby;
  if (style === "jazz") return t.styleJazz;
  if (style === "acoustic") return t.styleAcoustic;
  return t.styleClassic;
}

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

/** Fill "{name}" slots: formatMessage(t.lyricLine3, { name: "Lillian" }). */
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
