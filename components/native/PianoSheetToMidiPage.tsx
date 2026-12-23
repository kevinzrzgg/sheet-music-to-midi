
import type { NativeRouteProps } from "./registry";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { HeroTool, Section, Points, Faq } from "@/components/Layout";
import ConvertTool from "./ConvertTool";
import { uiStringsFor } from "@/lib/ui-strings";

type ContentImage = { src?: string; alt?: string; credit?: string; sourceUrl?: string };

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
    image?: ContentImage;
  }[];
  faqTitle?: string;
  faq?: { question: string; answer: string }[];
};

const PATH = "/piano-sheet-to-midi/";

function longDate(iso?: string): { dateTime: string; label: string } | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return {
    dateTime: iso.slice(0, 10),
    label: date.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }),
  };
}

/** The plan's page picture: the score at the piano, beside the limits it illustrates. */
function ScoreFigure({ image }: { image: ContentImage }) {
  if (!image.src) return null;
  return (
    <figure className="page-figure">
      <picture>
        <source
          type="image/avif"
          srcSet="/images/derived/score-at-the-piano.w480.avif 480w"
          sizes="(min-width: 720px) 420px, 90vw"
        />
        <source
          type="image/webp"
          srcSet="/images/derived/score-at-the-piano.w480.webp 480w"
          sizes="(min-width: 720px) 420px, 90vw"
        />
        <img src={image.src} alt={image.alt ?? ""} loading="lazy" decoding="async" />
      </picture>
      {image.credit ? (
        <figcaption>
          <a href={image.sourceUrl ?? "#"} target="_blank" rel="noopener noreferrer">{image.credit}</a>
        </figcaption>
      ) : null}
    </figure>
  );
}

/** /piano-sheet-to-midi/ — the converter first (with playback), then what a
 * piano page gives, the tips for a clean reading (with the page's picture),
 * the closing, and the questions. */
export default function PianoSheetToMidiPage({ content, config, route }: NativeRouteProps) {
  const page = content as unknown as ToolContent;
  const sections = page.sections ?? [];
  const byId = new Map(sections.map((section) => [section.id, section]));
  const whatYouGet = byId.get("what-you-get");
  const tips = byId.get("piano-tips");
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
        {whatYouGet ? (
          <Section
            id={whatYouGet.id}
            title={whatYouGet.title}
            lead={whatYouGet.body}
            aside={whatYouGet.image ? <ScoreFigure image={whatYouGet.image} /> : undefined}
          >
            <Points items={(whatYouGet.items ?? []).map((item) => ({ key: item.title, title: item.title, text: item.body }))} />
          </Section>
        ) : null}

        {tips ? (
          <Section id={tips.id} title={tips.title} lead={tips.body}>
            <Points items={(tips.items ?? []).map((item) => ({ key: item.title, title: item.title, text: item.body }))} />
          </Section>
        ) : null}

        {closing ? <Section id={closing.id} title={closing.title} lead={closing.body} /> : null}

        {faq.length ? (
          <Section id="faq" title={page.faqTitle}>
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
