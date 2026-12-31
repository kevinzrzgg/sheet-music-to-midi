// The words the site's own code writes, in every language the site serves.
//
// Page copy lives in content/*.json. Everything else a visitor reads comes
// from here: a tool's labels, buttons, placeholders, progress and result
// states, error messages and their fixes, aria-labels, the header's and the
// footer's own words. A component never writes a sentence inline.
//
// How a page uses it: the page (a server component) knows its language
// (siteConfig.language) and passes `uiStringsFor(language)` to its
// "use client" tool as a prop; the tool renders `t.someKey`.

/** Every string the site's code uses, in the primary language. */
const primary = {
  skipToContent: "Skip to content",
  navConvert: "Convert",
  navPricing: "Pricing",
  menuOpen: "Open menu",
  menuClose: "Close menu",
  navTools: "Tools",
  navMenu: "Menu",

  // Tool: input
  toolChooseLabel: "Drop printed sheet music here",
  toolChooseHint: "Photo, scan or PDF",
  toolUnderHint: "PNG, JPG, HEIC, TIFF, WebP or PDF. Stays on your device.",
  toolFormats: "PNG · JPG · HEIC · TIFF · WebP · PDF",
  toolChooseButton: "Choose file",
  toolFileName: "Selected",
  toolSample: "Load a demo page",
  toolSampleOutput: "Demo output: 43 notes in C major, 4/4 — a staff preview with each note listed, plus MIDI and MusicXML downloads, all read in this browser.",
  toolRemove: "Remove file",

  // Tool: primary action states
  toolStartIdle: "Choose a file first",
  toolStartReady: "Convert my sheet music",
  toolStartWorking: "Reading the notation…",
  toolStartAriaIdle: "Add a page of sheet music to convert",

  // Play tool (smt-play): same engine, the page's own verb
  toolPlayStartIdle: "Choose a file first",
  toolPlayNoAudio: "This browser can't synthesize audio, so the preview can't play here. The MIDI and MusicXML downloads still work.",
  toolDownloadStarted: "Download started. Check your downloads folder if the file does not appear.",
  toolDownloadNeedsPages: "This download needs more pages than you have left. Get Pro, or wait until your free pages reset.",
  toolPlayStartReady: "Play this page",
  toolAudioPassTitle: "Playing your file",
  toolAudioPassLine: "That file is audio, not printed music — there are no notes to read. It plays below, as it is.",

  // Tool: progress stages
  toolStageLoad: "Loading the page",
  toolStageScan: "Finding the staff lines",
  toolStageNotes: "Reading the notes",
  toolStageRender: "Building the MIDI and MusicXML",

  // Tool: result
  toolResultHeading: "Recognized result",
  toolNotes: "Notes",
  toolKey: "Key",
  toolTime: "Time",
  toolPlay: "Play",
  toolPause: "Pause",
  toolStop: "Stop",
  toolCancel: "Cancel",
  toolSeek: "Playback position",
  toolDownloadMidi: "Download MIDI",
  toolDownloadXml: "Download MusicXML",
  toolReset: "Change file",
  toolQuotaLeft: "{n} of {m} free pages left this month",
  toolQuotaStatic: "Free on your own device: {n} pages a month, with full preview, MIDI and MusicXML download — no sign-up. Need more? Pro is 50 pages a month for $9.",
  toolPlaybackHint: "Hear the page, check each note against the paper, then take the playable file.",
  toolCheckHeading: "Check the notes",
  toolCheckHint: "Each row is one recognized note, in the order it plays. Click a row to hear that note before you download.",
  toolCheckNote: "Note",
  toolCheckPitch: "Pitch",
  toolCheckBeat: "Beat",
  toolCheckLength: "Length",

  // Tool: errors
  toolErrorNoStaff: "No readable staff lines. Straighten the page, fill the frame with the staves, and use even light with no glare — then press Try again. Handwriting and heavy shadows are outside what the engine reads. A clean printed page still failing? Load the demo page to confirm the converter, then try another scan.",
  toolGuidanceTitle: "This page most likely has no readable staff lines",
  toolGuidanceLead: "After several tries the converter still cannot find staff lines in this photo or PDF — the engine itself is working (the demo page converts fine). Most often the capture, not the converter, is the problem:",
  toolGuidanceTip1: "Shoot in good, even light — no glare, no heavy shadows across the staves.",
  toolGuidanceTip2: "Hold the camera straight above the page and fill the frame with the music.",
  toolGuidanceTip3: "Convert one page at a time — a whole book or a tilted spread will not read.",
  toolGuidanceTip4: "Try the sample score first to confirm the converter, then retry with a cleaner scan.",
  toolErrorGeneric: "Something went wrong reading that file. Try the sample page or another scan.",
  toolErrorDecode: "This {type} file could not be read. Export that page as a JPEG or PNG under {limit} and choose it again, or load the sample page.",
  toolErrorTooLarge: "That file is over {limit}. Pick a smaller one.",
  toolErrorQuota: "You have used all {n} free pages this month.",
  toolUpgradeCta: "Get Pro — $9/month",
  toolUpgradeTitle: "Keep converting — Pro is 50 pages a month for $9",
  toolFreeWorkaround: "Free stays free: 3 pages a month, full MIDI and MusicXML, no sign-up.",
  toolRetry: "Try again",
  toolUpgradeTerms: "$9 a month, cancel anytime",
  toolProBulletBatch: "Long songbooks — up to 10 pages per file",
  toolProBulletPages: "50 pages a month — the free tier is 3",
  toolProBulletLibrary: "Saved score library — your conversions kept in one place",
  toolUpgradeCompare: "Pro $9/mo · Studio $19/mo, save $38 a year billed annually — see all plans",
  toolQuotaWorkaround: "Your result below stays downloadable — wait for the free pages to reset at the start of next month, or get Pro to keep converting now.",
  toolLimitPagesTitle: "This month's {n} free pages are used up — your file came through fine",
  toolLimitBatchTitle: "The free plan converts one page at a time.",
  toolLimitBatchWorkaround: "Your first file is ready — convert it now, then queue the next one.",
  toolLimitLibraryTitle: "The score library is Pro only. Free pages download from this page.",
  toolLimitLibraryWorkaround: "Download the MIDI and MusicXML now; they are not saved on the free plan.",
  toolBatchMax: "{n} files were left out of this batch.",
  toolNotesCount: "{n} notes",
  toolBatchSkipped: "{n} more files left unconverted.",
  toolSaveLibrary: "Save to library",
  toolLibrarySaved: "Saved to your library.",
  toolUpgradeNotNow: "Not now",

  // Contact form
  contactEmailLabel: "Your email",
  contactEmailPlaceholder: "you@example.com",
  contactMessageLabel: "Your message",
  contactMessagePlaceholder: "What you were converting, and what went wrong",
  contactSend: "Send message",
  contactSending: "Sending…",
  contactStatusStored: "Thank you — your message is stored and will be answered by email.",
  contactStatusInvalidEmail: "That email address does not look right — check it and send again.",
  contactStatusFailed: "The message could not be stored just now. Please try again in a moment.",
  contactStatusOffline: "The message could not be sent. Please try again in a moment.",

  // Related-pages nav (one quiet line on tool-adjacent pages)
  relatedPages: "Related pages",

  // Footer
  footerTagline: "Free sheet music to MIDI and MusicXML conversion, right in your browser.",
  footerExplore: "Explore",
  footerSite: "Site",
  footerLegal: "Legal",
  footerHowItWorks: "How it works",
  footerSampleOutput: "Sample output",
  footerBackToTool: "Convert a score",
} satisfies Record<string, string>;

export type UiStringKey = keyof typeof primary;
export type UiStrings = Record<UiStringKey, string>;

/** Each secondary language, keyed by its locale code. The site is English-only. */
const translations: Record<string, Partial<UiStrings>> = {};

export function uiStringsFor(language: string): UiStrings {
  const code = (language || "").trim().toLowerCase();
  const own = translations[code] ?? translations[code.split("-")[0]] ?? {};
  return { ...primary, ...own } as UiStrings;
}

/** Fill "{name}" slots. */
export function formatMessage(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (slot, name: string) => (name in values ? String(values[name]) : slot));
}

export function formatNumber(value: number, language: string, options?: Intl.NumberFormatOptions): string {
  return new Intl.NumberFormat(language || "en", options).format(value);
}

export function formatPrice(amount: number, currency: string, language: string): string {
  return new Intl.NumberFormat(language || "en", { style: "currency", currency }).format(amount);
}

// The pricing contract, in the words the cards and buttons render. Every
// figure here is the contract's: the checkout charges exactly these amounts.
// Pro carries the owner-approved intro (B2, 2026-12-30): $3 for the first
// month, shown on every surface, then $9 — Waffo's once coupon takes $6.00
// off the first invoice only. Pro and Studio carry their Monthly | Annual
// switch (B1/B3); the annual plans bill once a year at their equivalent
// monthly figure, with the saving stated beside it. The credit pack (B4) is
// one-time: 25 cloud pages for $6, never renews.
export const billingLabels = {
  cycles: {
    pro: {
      // The annual rate and its saving live once, on the annual variant, where
      // the Monthly | Annual switch puts the visitor for that decision.
      monthly: { plan: "pro", now: "$3", old: "$9", terms: "first month, then $9 per month — 50 cloud pages a month, up to 10 pages per file", cta: "Get Pro — $3 first month", className: "btn-primary" },
      annual: { plan: "pro-annual", now: "$7.50", terms: "per month, billed $90 a year", save: "Save $18 compared to paying monthly", cta: "Get Pro annual — $90/year", className: "btn-primary" },
    },
    studio: {
      monthly: { plan: "studio", now: "$19", terms: "per month — 200 pages a month, up to 30 pages per file", cta: "Get Studio — $19/month", className: "btn-ghost" },
      annual: { plan: "studio-annual", now: "$15.83", terms: "per month, billed $190 a year", save: "Save $38 compared to paying monthly", cta: "Get Studio annual — $190/year", className: "btn-ghost" },
    },
    "credit-pack": {
      monthly: { plan: "credit-pack", now: "$6", terms: "once — 25 cloud pages, up to 10 pages per file", cta: "Pay $6 for 25 pages", className: "btn-primary" },
    },
  },
};
