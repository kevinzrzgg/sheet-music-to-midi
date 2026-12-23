import type { NativeRouteProps } from "./registry";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { HeroTool, Section, Points, Faq } from "@/components/Layout";
import ConvertTool from "./ConvertTool";
import { uiStringsFor } from "@/lib/ui-strings";

/** This page's content shape: the approved copy's fields, read defensively so the
 * renderer always compiles against the registry's shared PageContent type. */
type ToolContent = {
  h1?: string;
  heroText?: string;
  ctas?: { label: string; href: string; primary?: boolean }[];
  sections?: {
    id: string;
    title?: string;
    body?: string;
    steps?: { title: string; body: string }[];
    items?: { title: string; body: string }[];
  }[];
  faq?: { question: string; answer: string }[];
};

const PATH = "/pdf-to-musicxml/";

function longDate(iso?: string): { dateTime: string; label: string } | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return {
    dateTime: iso.slice(0, 10),
    label: date.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }),
  };
}

/** /pdf-to-musicxml/ — the converter first (with playback), then why MusicXML,
 * MusicXML vs MIDI, the closing, and the questions. */
export default function PdfToMusicXmlPage({ content, config, route }: NativeRouteProps) {
  const page = content as unknown as ToolContent;
  const sections = page.sections ?? [];
  const byId = new Map(sections.map((section) => [section.id, section]));
  const why = byId.get("why-musicxml");
  const compare = byId.get("musicxml-or-midi");
  const closing = byId.get("closing");
  const faq = page.faq ?? [];
  const ctas = page.ctas ?? [];
  const primaryCta = ctas.find((cta) => cta.primary) ?? ctas[0];
  const secondaryCta = ctas.find((cta) => cta !== primaryCta);
  const strings = uiStringsFor(config.language ?? "en");
  const updated = longDate(route?.lastModified);

  return (
    <>
      <SiteHeader config={config} />
      <main id="main">
        <HeroTool id="convert" title={page.h1} intro={page.heroText}>
          <ConvertTool strings={strings} />
        </HeroTool>
        {why ? (
          <Section id={why.id} title={why.title} lead={why.body}>
            <Points items={(why.items ?? []).map((item) => ({ key: item.title, title: item.title, text: item.body }))} />
          </Section>
        ) : null}

        {compare ? <Section id={compare.id} title={compare.title} lead={compare.body} /> : null}

        {closing ? <Section id={closing.id} title={closing.title} lead={closing.body} /> : null}

        {faq.length ? (
          <Section id="faq">
            <Faq
              items={faq.map((entry) => ({ key: entry.question, question: entry.question, answer: entry.answer }))}
            />
          </Section>
        ) : null}

        <div className="ss-container">
          <div className="hero-ctas ss-ctas-end">
            {primaryCta ? (
              <a className="ss-primary" href="#convert">{primaryCta.label}</a>
            ) : null}
            {secondaryCta ? (
              <a className="ss-secondary" href={secondaryCta.href}>{secondaryCta.label}</a>
            ) : null}
          </div>
        </div>

        {updated ? (
          <p className="page-updated">
            Last updated <time dateTime={updated.dateTime}>{updated.label}</time>
          </p>
        ) : null}
      </main>
      <SiteFooter config={config} />
    </>
  );
}
