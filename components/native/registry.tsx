import type { ComponentType } from "react";

import type { Route, SiteConfig } from "../../lib/site-config";

import type { PageContent } from "../../lib/content";

import HomePage from "./HomePage";
import ContactPage from "./ContactPage";
import PricingPage from "./PricingPage";
import PdfToMidiPage from "./PdfToMidiPage";
import PdfToMusicXmlPage from "./PdfToMusicXmlPage";
import PianoSheetToMidiPage from "./PianoSheetToMidiPage";
import MuseScorePdfToMidiPage from "./MuseScorePdfToMidiPage";
import PrivacyPage from "./PrivacyPage";
import SheetMusicToSoundPage from "./SheetMusicToSoundPage";
import RefundPolicyPage from "./RefundPolicyPage";
import TermsPage from "./TermsPage";

// AUTO-COMPOSED by the per-route native authoring pass — entries are
// merged per route from each accepted patch; hand edits are overwritten.
// An unregistered route renders the deterministic composition.

export type NativeRouteProps = {
  route: Route;
  content: PageContent;
  config: SiteConfig;
};

export const nativeRoutes: Record<string, ComponentType<NativeRouteProps>> = {
  "/": HomePage,
  "/contact/": ContactPage,
  "/pdf-to-midi/": PdfToMidiPage,
  "/pdf-to-musicxml/": PdfToMusicXmlPage,
  "/piano-sheet-to-midi/": PianoSheetToMidiPage,
  "/musescore-pdf-to-midi/": MuseScorePdfToMidiPage,
  "/pricing/": PricingPage,
  "/privacy/": PrivacyPage,
  "/sheet-music-to-sound/": SheetMusicToSoundPage,
  "/refund-policy/": RefundPolicyPage,
  "/terms/": TermsPage,
};

