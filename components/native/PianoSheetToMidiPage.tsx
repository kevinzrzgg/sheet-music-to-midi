
import type { NativeRouteProps } from "./registry";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { HeroTool, Section, Points, Faq, Closing } from "@/components/Layout";
import ConvertTool from "./ConvertTool";
import { Md } from "./Md";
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
  const closing = sections.length ? sections[sections.length - 1] : null;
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
        {sections.slice(0, closing ? -1 : undefined).map((section) => (
          <Section
            key={section.id}
            id={section.id}
            title={section.title}
            lead={section.body ? <Md text={section.body} /> : undefined}
            aside={section.image ? <ScoreFigure image={section.image} /> : undefined}
          >
            {section.steps?.length ? (
              <Points
                ordered
                items={section.steps.map((step) => ({ key: step.title, title: step.title, text: <Md text={step.body} /> }))}
              />
            ) : null}
            {section.items?.length ? (
              <Points
                items={section.items.map((item) => ({ key: item.title, title: item.title, text: <Md text={item.body} /> }))}
              />
            ) : null}
          </Section>
        ))}

        {faq.length ? (
          <Section id="faq" title={page.faqTitle ?? "Questions about piano conversion"}>
            <Faq
              items={faq.map((entry) => ({ key: entry.question, question: entry.question, answer: entry.answer }))}
            />
          </Section>
        ) : null}

        {closing ? (
          <Closing
            id={closing.id || "start-now"}
            title={closing.title}
            line={closing.body}
            action={primaryCta ? <a className="btn-primary" href="#convert">{primaryCta.label}</a> : null}
          />
        ) : null}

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
