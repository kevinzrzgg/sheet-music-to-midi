import type { NativeRouteProps } from "./registry";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { HeroTool, Section, Points, Cards, Faq, Closing } from "@/components/Layout";
import ConvertTool from "./ConvertTool";
import { Md } from "./Md";
import RelatedPages from "./RelatedPages";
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

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

function longDate(iso?: string): { dateTime: string; label: string } | null {
  if (!iso) return null;
  const [y, m, d] = iso.split("-").map((part) => Number.parseInt(part, 10));
  if (!y || !m || !d || m < 1 || m > 12) return null;
  return { dateTime: iso, label: `${d} ${MONTHS[m - 1]} ${y}` };
}

/** /melody-scanner/ — the scanner (the same engine, first screen) up top, then
 * how the scan works, the Ode to Joy worked example as equal-width cards, what
 * the result gives you, the melody-to-MIDI guide, the questions visitors ask,
 * the neighbouring pages, and the closing action back to the tool. Every
 * section the copy ships renders. */
export default function MelodyScannerPage({ content, config, route }: NativeRouteProps) {
  const page = content as unknown as ToolContent;
  const sections = page.sections ?? [];
  const closing = sections.length ? sections[sections.length - 1] : undefined;
  const faq = page.faq ?? [];
  const strings = uiStringsFor(config.language ?? "en");
  const updated = longDate(route?.lastModified);
  const navLabelFor = (path: string) =>
    config.routes?.find((r) => r.path === path)?.navLabel ?? path;
  const related = [
    { href: "/sheet-music-scanner/" },
    { href: "/sheet-music-recognition/" },
    { href: "/scanned-sheet-music-to-midi/" },
  ].map(({ href }) => ({ label: navLabelFor(href), href }));

  return (
    <>
      <SiteHeader config={config} />
      <main id="main">
        <HeroTool id="convert" title={page.h1} intro={page.heroText}>
          <ConvertTool strings={strings} />
        </HeroTool>

        {sections.slice(0, -1).map((section) => {
          return (
            <Section
              key={section.id}
              id={section.id}
              title={section.title}
              lead={section.body ? <Md text={section.body} /> : undefined}
            >
              {section.steps?.length ? (
                <Points
                  ordered
                  items={section.steps.map((step) => ({ key: step.title, title: step.title, text: <Md text={step.body} /> }))}
                />
              ) : null}
              {section.items?.length ? (
                <Cards className="cards-2up">
                  {section.items.map((item) => (
                    <article key={item.title}>
                      <h3>{item.title}</h3>
                      <p>
                        <Md text={item.body} />
                      </p>
                    </article>
                  ))}
                </Cards>
              ) : null}
            </Section>
          );
        })}

        {faq.length ? (
          <Section id="faq" title="Questions about the melody scanner">
            <Faq items={faq.map((entry) => ({ key: entry.question, question: entry.question, answer: entry.answer }))} />
          </Section>
        ) : null}

        <RelatedPages label={strings.relatedPages} links={related} />

        {closing ? (
          <Closing
            id="closing"
            title={closing.title}
            line={closing.body}
            action={<a className="btn-primary" href="#convert">{closing.title}</a>}
          />
        ) : null}

        {page.ctas?.length ? (
          <div className="hero-ctas ss-ctas-end ss-container">
            {page.ctas.map((cta) => (
              <a key={cta.href} className={cta.primary ? "btn-primary" : "btn-ghost"} href={cta.href}>
                {cta.label}
              </a>
            ))}
          </div>
        ) : null}

        {updated ? (
          <p className="page-updated ss-container">
            Last updated <time dateTime={updated.dateTime}>{updated.label}</time>
          </p>
        ) : null}
      </main>
      <SiteFooter config={config} />
    </>
  );
}
