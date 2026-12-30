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

  // Song maker fields (free lane: server sung preview)
  fieldName: "Recipient name",
  fieldNameWho: "Who’s this song for?",
  namePlaceholder: "Type their name, e.g. Emma",
  fieldStyle: "Style",
  styleClassic: "Classic",
  styleFunny: "Funny",
  styleRock: "Rock",
  stylePreviewAria: "Hear the {style} style",
  stylePreviewPlaying: "Playing…",
  stylePreviewError: "Style preview unavailable right now — try again in a moment.",
  singAction: "Generate & play",
  singMicro: "No email. No sign-up. Sung right here in your browser.",
  singNotReady: "Type a name to sing",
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
  downloadMp3: "Download MP3",
  downloadLyrics: "Download lyrics",
  copyLyrics: "Copy lyrics",
  copied: "Copied",
  share: "Share",
  shareCopied: "Copied — paste the link in a message",
  downloadFileBase: "happy-birthday",

  // Example controls (a real run of the same engine, no sample file ships)
  tryExample: "Try an example:",
  chipTap: "Tap a name to hear it",
  exampleButton: "Try {name}",
  exampleCredit:
    "Examples are sung fresh by the same singing service as your own name — no sample audio ships with the page.",

  // The settings most visitors leave alone, folded in one closed row
  moreOptions: "More options",

  // The full gift-song brief (the paid lane's fields, optional)
  briefFold: "More options — a line about them",
  briefFoldHint:
    "A line about them is woven into the free 20-second preview. A song credit, if you want one, turns it into a full-length song.",
  fieldRelationship: "Who is it for",
  relationshipHint: "This is what changes the “dear” line.",
  aboutHint: "A short line about them goes into the free preview's last line — a hobby, a running joke, anything true.",
  whoCaption: "Pick who it’s for — optional.",
  relMum: "Mom",
  relMom: "Mom",
  relDad: "Dad",
  relGrandma: "Grandma",
  relGrandpa: "Grandpa",
  relBestFriend: "Best friend",
  relFamily: "Family member",
  relFriend: "Friend",
  relChild: "Child",
  relColleague: "Colleague",
  fieldAbout: "One line about them (optional)",
  aboutPlaceholder: "Loves gardening, trains for half-marathons, boss of the BBQ…",
  aboutChars: "{count} of 140",

  // The paid lane (a purchased song credit, server-rendered)
  creditsLeftOne: "1 full song is ready to render on this account.",
  creditsLeftMany: "{count} full songs are ready on this account.",
  paidWorking: "Singing your full song…",
  paidStageLyrics: "Writing your lyrics…",
  paidStageQueue: "In the singing queue…",
  paidStageSing: "Singing the words…",
  paidStageMix: "Finishing your file…",
  errNotSignedIn: "Sign in to unlock the full song — your free 20-second preview still works.",
  errNoCredits: "No full songs left on this pass — unlock another below.",
  errRateLimited: "Too many songs from this connection right now — try again in a minute.",
  errNotConnected: "The singing studio isn't connected right now — please try again soon.",
  errRender: "The song studio didn't answer — nothing was charged. Try again in a moment.",
  signInLink: "Sign in with Google",
  studioCaption: "The full song for {name} — all five verses play in order, and the dear lines are sung.",
  promptLine: "Up to 40 characters.",
  relPick: "Choose…",
  resultHint: "Press play to hear a real sung preview.",
  fileNote: "The MP3 keeps the melody and your name — yours to keep and share.",
  fallbackNote:
    "The singing service is busy right now, so this is a quick synthetic preview built in your browser — try again soon for the real sung version.",

  // The limit moment (the free lane's daily cap, met where it happened)
  limitTitle: "Your free preview is unlimited — the full song is one unlock away",
  limitFreeLine: "Free: a 20-second preview with the name sung, as often as you like",
  limitPaidLine: "With a song unlock: the full ~90-second song, greeting sung in, MP3",
  limitWorkaround: "Your free 20-second preview still works — unlock the full song any time.",

  // The result moment's offer — the pricing contract's entry offer
  offerTitle: "Make it the full birthday song",
  offerBullet1: "The full ~90-second song, the name sung throughout",
  offerBullet2: "Classic or Funny style — and your greeting sung in",
  offerBullet3: "Full synced lyrics and the full MP3 download",
  offerButton: "Unlock the full song — $4.95",
  offerTerms: "One-time $4.95 — no subscription. Your song never expires.",
  passTag: "Best value",
  passTitle: "Birthday Pass — $9.95 · 10 full songs",
  passButton: "Get the Birthday Pass — $9.95",
  passTerms: "One-time $9.95 — ten full songs, the same everything, never expire.",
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
  lyricFull3L1: "May your day be bright and happy",
  lyricFull3L2: "May your year be gentle and kind",
  lyricFull3L4: "May your dreams come true this year",
  lyricFull4L1: "Candles glowing on the table",
  lyricFull4L2: "Friends and family gathered near",
  lyricFull4L4: "May your smiles be many this year",
  lyricFull5L1: "Blow the candles, make a wish now",
  lyricFull5L2: "Keep the joy the whole year through",
  lyricFull5L4: "Happy birthday — we love you",
  lyricDetailLine: "Here's to {name}, who {detail}!",
  styleFunnyNote: "The Funny style sings in the full version — the free preview plays your song in the Classic style.",
  styleRockNote: "The Rock style sings in the full version — the free preview plays your song in the Classic style.",
  salutationLockedNote: "Your greeting for {who} sings in the full version.",
  stageCompose: "Composing the tune…",
  stageVoice: "Singing the name…",
  stageMix: "Finishing the mix…",
  fullStageVoice: "Singing every verse…",
  fullAction: "Render the full version",
  fullActionUses: "Render the full version — uses 1 of your {count} songs",
  fullActionOne: "Render the full version — uses your last song",
  fullDone: "Full version rendered — the MP3 and every verse are below.",
  sampleButton: "Hear a real voice sing it (10s)",
  sampleWorking: "Warming up the singer…",
  sampleStop: "Stop the sample",
  sampleAuth: "Sign in free to hear a real voice sing your sample — 2 a day.",
  sampleLimit: "Both of today's real-voice samples are used. Come back tomorrow.",
  sampleError: "The real-voice sample did not load — try again in a moment.",
  copyLine: "Copy this line",
  copyAll: "Copy all four lines",

  // Pricing page — the two sold tiers, prices straight from the contract.
  // The four legacy labels below stay: orders granted under the earlier
  // plan still show their own names in the purchases list.
  buySong1: "Unlock One Song — $4.95",
  buySong3: "Get the Birthday Pass — $9.95",
  buySongUnlock: "Unlock One Song — $4.95",
  buyBirthdayPass: "Get the Birthday Pass — $9.95 (10 full songs)",
  buyPersonalized: "Get the Personalized Song — $3.99",
  buyCustomLyrics: "Get the Custom Lyrics Song — $9.99",
  buyPremiumStudio: "Get the Premium Studio Song — $19.99",
  buyGiftPack: "Get the Gift Pack — $24.99",
  buyTerms: "One-time payment. Your songs never expire — no subscription.",
  planFreeName: "Free preview",
  planFreeBody:
    "The 20-second preview with the name sung in — play it right here, download it and share it, no sign-up. The first lyric lines show on the sheet.",
  planFreeAction: "Make a free song",

  // Purchases (one-time buys, no subscription: manage = sign in / restore)
  purchasesTitle: "Your purchases",
  purchasesLead:
    "Every plan is a one-time buy — no subscription, nothing recurring. Purchases made on this account or device appear here, with the songs each one has left.",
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
  purchasesSkuSong1: "1 Custom Song",
  purchasesSkuSong3: "3 Custom Songs",
  purchasesSkuSongUnlock: "Unlock One Song",
  purchasesSkuBirthdayPass: "Birthday Pass — 10 songs",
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
  // The tool spec's relationship values, with the older sample tokens kept
  // mapping to their nearest chip, so old sample links keep filling a real
  // option.
  switch (who) {
    case "mom":
    case "mum":
    case "mother":
      return t.relMom;
    case "dad":
    case "father":
      return t.relDad;
    case "sister":
      return t.relSister;
    case "brother":
      return t.relBrother;
    case "friend":
      return t.relFriend;
    case "grandma":
    case "grandmother":
      return t.relGrandma;
    case "grandpa":
    case "grandfather":
      return t.relGrandpa;
    case "child":
    case "daughter":
    case "son":
      return t.relChild;
    default:
      return t.relMum;
  }
}

export function styleLabelFor(t: UiStrings, style: string): string {
  if (style === "funny") return t.styleFunny;
  if (style === "rock") return t.styleRock;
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
