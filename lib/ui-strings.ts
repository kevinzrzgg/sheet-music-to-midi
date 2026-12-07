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

/** Every string the site's code uses, in the primary language. */
const primary = {
  // Header / footer
  skipToContent: "Skip to content",
  navConvert: "Convert",
  navPricing: "Pricing",
  navContact: "Contact",
  menuOpen: "Open menu",
  menuClose: "Close menu",

  // Converter tool
  toolChooseFile: "Choose a page of music",
  toolDropNote: "A photo, scan or PDF of one printed page — read on your device, never uploaded.",
  toolDropHere: "Drop the page here",
  toolSampleLink: "Or load a sample page",
  toolSampleLoaded: "Sample page loaded: Bach chorale",
  toolStartIdle: "Add a page to convert",
  toolStartReady: "Convert page",
  toolStageFinding: "Finding the staves…",
  toolStageReading: "Reading the notes…",
  toolStageBuilding: "Building the MIDI and MusicXML…",
  toolResultKey: "Key",
  toolResultTime: "time",
  toolResultNotes: "notes",
  toolSeek: "Seek",
  toolPlay: "Play the converted score",
  toolPause: "Pause playback",
  toolDownloadMidi: "Download MIDI",
  toolDownloadMusicXml: "Download MusicXML",
  toolPrivacyLine: "3 free pages a month · no sign-up · your score never leaves your device",
  toolQuotaLeft: "{left} of 3 free pages left this month",
  toolQuotaUsed: "All 3 free pages used this month",
  toolErrorNoMusic: "No printed music found on this page.",
  toolErrorNoMusicFix: "Use a clear photo, scan or PDF of printed music. Handwritten pages and blank paper cannot be read.",
  toolErrorRead: "This page could not be read.",
  toolErrorReadFix: "Try a sharper photo in even light, with the whole staff on the page.",
  toolReset: "Convert another page",

  // Paywall / quota cards
  payLimitTitle: "You have used your 3 free pages",
  payLimitLine: "Pro gives you 60 pages a month and keeps every conversion in your library.",
  payLimitUnit: "pages a month",
  payProPlan: "Pro plan",
  payLimitWorkaround: "Free pages reset at the start of next month.",
  payOfferButton: "Try Pro — $1 for your first month",
  payOfferTerms: "Then $6/month. Cancel anytime.",
} satisfies Record<string, string>;

export type UiStringKey = keyof typeof primary;
export type UiStrings = Record<UiStringKey, string>;

/** Each secondary language, keyed by its locale code ("es", "pt"). Written
 * for that market, not translated word for word: its examples, units and
 * genres are the ones its visitors know. A key left out shows the primary
 * text, which QA reports on that locale's pages. */
const translations: Record<string, Partial<UiStrings>> = {
};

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
