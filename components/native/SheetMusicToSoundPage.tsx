import type { NativeRouteProps } from "./registry";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { HeroTool, Section, Points, Closing, Faq } from "@/components/Layout";
import ConvertTool from "./ConvertTool";
import { uiStringsFor } from "@/lib/ui-strings";
import { Md } from "./Md";

/** This page's content shape: the approved copy's fields, read defensively so the
 * renderer always compiles against the registry's shared PageContent type. */
type ToolContent = {
  h1?: string;
  heroText?: string;
  hint?: string;
  faqTitle?: string;
  ctas?: { label: string; href: string; primary?: boolean }[];
  sections?: {
    id: string;
    heading?: string;
    lead?: string;
    scanGrid?: string[][];
    title?: string;
    body?: string;
    items?: { title: string; body: string }[];
    steps?: { title: string; body: string }[];
  }[];
  faq?: { question: string; answer: string }[];
};

const PATH = "/sheet-music-to-sound/";

function longDate(iso?: string): { dateTime: string; label: string } | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return {
    dateTime: iso.slice(0, 10),
    label: date.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }),
  };
}

export default function SheetMusicToSoundPage({ content, config, route }: NativeRouteProps) {
  const page = content as unknown as ToolContent;
  const sections = page.sections ?? [];
  const hearItNow = sections.length ? sections[sections.length - 1] : null;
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
        <HeroTool id="convert" title={page.h1}>
          <p className="ss-hint">{page.hint}</p>
          <ConvertTool strings={strings} capability="smt-play" />
        </HeroTool>

        {sections.slice(0, hearItNow ? -1 : undefined).map(section => (
          <Section
            key={section.id}
            id={section.id}
            title={section.title}
            lead={section.body ? <Md text={section.body} /> : undefined}
          >
            {section.steps?.length ? (
              <Points
                ordered
                items={section.steps.map(step => ({ key: step.title, title: step.title, text: <Md text={step.body} /> }))}
              />
            ) : null}
            {section.items?.length ? (
              <Points
                items={section.items.map(item => ({ key: item.title, title: item.title, text: <Md text={item.body} /> }))}
              />
            ) : null}
          </Section>
        ))}

        {faq.length ? (
          <Section id="faq" title={page.faqTitle ?? "Questions about hearing a score"}>
            <Faq
              items={faq.map((entry) => ({ key: entry.question, question: entry.question, answer: entry.answer }))}
            />
          </Section>
        ) : null}

        {hearItNow ? (
          <Closing
            id="closing"
            title={hearItNow.title}
            line={<Md text={hearItNow.body ?? ""} />}
            action={
              <>
                {primaryCta ? (
                  <a className="ss-primary" href="#convert">{primaryCta.label}</a>
                ) : null}
                {secondaryCta ? (
                  <a className="ss-secondary" href={secondaryCta.href}>{secondaryCta.label}</a>
                ) : null}
              </>
            }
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
