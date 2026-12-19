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

  // Tool: input
  toolChooseLabel: "Choose a page of music",
  toolChooseHint: "PNG, JPG, HEIC, TIFF, WebP or PDF. Stays on your device.",
  toolUnderHint: "PNG, JPG, HEIC, TIFF, WebP or PDF. Stays on your device.",
  toolFormats: "PNG · JPG · HEIC · TIFF · WebP · PDF",
  toolChooseButton: "Choose file",
  toolFileName: "Selected",
  toolSample: "Load the sample page",
  toolRemove: "Remove file",

  // Tool: primary action states
  toolStartIdle: "Add a page to convert",
  toolStartReady: "Convert page",
  toolStartWorking: "Reading the notation…",
  toolStartAriaIdle: "Add a page of sheet music to convert",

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
  toolSeek: "Playback position",
  toolDownloadMidi: "Download MIDI",
  toolDownloadXml: "Download MusicXML",
  toolReset: "Convert another page",
  toolQuotaLeft: "{n} of {m} free pages left this month",
  toolPlaybackHint: "Hear the page, check each note against the paper, then take the playable file.",
  toolCheckHeading: "Check the notes",
  toolCheckHint: "Each row is one recognized note, in the order it plays. Click a row to hear that note before you download.",
  toolCheckNote: "Note",
  toolCheckPitch: "Pitch",
  toolCheckBeat: "Beat",
  toolCheckLength: "Length",

  // Tool: errors
  toolErrorNoStaff: "No readable staff lines. A clean, evenly lit page of printed music works best — handwriting and heavy shadows are outside what the engine reads.",
  toolErrorGeneric: "Something went wrong reading that file. Try the sample page or another scan.",
  toolErrorDecode: "This {type} file could not be read. Export that page as a JPEG or PNG under {limit} and choose it again, or load the sample page.",
  toolErrorTooLarge: "That file is over {limit}. Pick a smaller one.",
  toolErrorQuota: "You have used all {n} free pages this month.",
  toolUpgradeCta: "Get Pro — $1 first month, then $5/month",
  toolUpgradeTitle: "Keep converting — Pro is $1 your first month, then $5/month",
  toolFreeWorkaround: "Free stays free: 3 pages a month, full MIDI and MusicXML, no sign-up.",
  toolRetry: "Try again",
  toolUpgradeTerms: "then $5/month",
  toolProBulletBatch: "Convert whole songbooks in one sitting — upload up to 10 files per batch",
  toolProBulletPages: "60 pages a month (20× the free tier)",
  toolProBulletLibrary: "Autosaved score library — never lose a conversion again",
  toolUpgradeCompare: "Studio annual $119/yr vs the regular $12/mo · saves $25/yr — see all plans",
  toolQuotaWorkaround: "Free pages reset at the start of each month.",
  toolLimitPagesTitle: "You have used all {n} free pages this month",
  toolLimitBatchTitle: "Free converts 1 file at a time. Pro takes up to 10 per batch.",
  toolLimitBatchWorkaround: "Your first file is ready — convert it now on the free plan.",
  toolLimitLibraryTitle: "The score library is Pro only. Free pages download from this page.",
  toolLimitLibraryWorkaround: "Download the MIDI and MusicXML now; they are not saved on the free plan.",
  toolBatchMax: "Pro converts up to {n} files per batch; the rest were left out.",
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

export const billingLabels = {
  pack:'Credit pack',
  packs:[
    {id:'pack-10', pages:'10-page pack', price:'$4', terms:'One-time purchase. PDFs up to 12 pages.', cta:'Pay $4 for 10 pages'},
    {id:'pack-40', pages:'40-page pack', price:'$12', terms:'One-time purchase. PDFs up to 12 pages.', cta:'Pay $12 for 40 pages'},
    {id:'pack-100', pages:'100-page pack', price:'$25', terms:'One-time purchase. PDFs up to 40 pages.', cta:'Pay $25 for 100 pages'},
  ],
  cycles:{
    pro:{
      monthly:{plan:'pro',now:'$1',old:'$5',terms:'First month for new customers, then $5/month',cta:'Start Pro for $1',className:'btn-primary'},
      annual:{plan:'pro-annual',now:'$4.08',terms:'per month, billed $49 yearly. Saves $7 in the first year vs monthly billing with the $1 intro ($56).',cta:'Get Pro for $49/year',className:'btn-primary'},
    },
    studio:{
      monthly:{plan:'studio',now:'$12',terms:'per month',cta:'Get Studio for $12/month',className:'btn-ghost'},
      annual:{plan:'studio-annual',now:'$9.92',terms:'per month, billed $119 yearly. Saves $25 a year vs the regular $12/month billed monthly.',cta:'Get Studio for $119/year',className:'btn-ghost'},
    }
  }
};
