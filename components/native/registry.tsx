import type { ComponentType } from "react";

import type { Route, SiteConfig } from "../../lib/site-config";

import type { PageContent } from "../../lib/content";

import HomePage from "./HomePage";
import ContactPage from "./ContactPage";
import CookiesPage from "./CookiesPage";
import MelodyScannerPage from "./MelodyScannerPage";
import MuseScorePdfToMidiPage from "./MuseScorePdfToMidiPage";
import MusicToMidiPage from "./MusicToMidiPage";
import PdfToMidiPage from "./PdfToMidiPage";
import PdfToMusicXmlPage from "./PdfToMusicXmlPage";
import PianoSheetToMidiPage from "./PianoSheetToMidiPage";
import PricingPage from "./PricingPage";
import PrivacyPage from "./PrivacyPage";
import RefundPolicyPage from "./RefundPolicyPage";
import RefundPage from "./RefundPage";
import ScannedSheetMusicToMidiPage from "./ScannedSheetMusicToMidiPage";
import SheetMusicRecognitionPage from "./SheetMusicRecognitionPage";
import SheetMusicScannerPage from "./SheetMusicScannerPage";
import SheetMusicToSoundPage from "./SheetMusicToSoundPage";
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
  "/cookies/": CookiesPage,
  "/melody-scanner/": MelodyScannerPage,
  "/musescore-pdf-to-midi/": MuseScorePdfToMidiPage,
  "/music-to-midi/": MusicToMidiPage,
  "/pdf-to-midi/": PdfToMidiPage,
  "/pdf-to-musicxml/": PdfToMusicXmlPage,
  "/piano-sheet-to-midi/": PianoSheetToMidiPage,
  "/pricing/": PricingPage,
  "/privacy/": PrivacyPage,
  "/refund-policy/": RefundPolicyPage,
  "/refund/": RefundPage,
  "/scanned-sheet-music-to-midi/": ScannedSheetMusicToMidiPage,
  "/sheet-music-recognition/": SheetMusicRecognitionPage,
  "/sheet-music-scanner/": SheetMusicScannerPage,
  "/sheet-music-to-sound/": SheetMusicToSoundPage,
  "/terms/": TermsPage,
};

