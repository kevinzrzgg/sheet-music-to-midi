import type { NativeRouteProps } from "./registry";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { Section, Cards, Closing, Faq } from "@/components/Layout";
import ConvertTool from "./ConvertTool";
import { Md } from "./Md";
import { uiStringsFor } from "@/lib/ui-strings";

const PATH = "/music-to-midi/";

type M2mSection = NativeRouteProps["content"]["sections"][number];
type M2mFaqEntry = NonNullable<NativeRouteProps["content"]["faq"]>[number];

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

/** /music-to-midi/ — the umbrella "turn written music into a MIDI file" guide,
 * in the same family as /musescore-pdf-to-midi/ and /scanned-sheet-music-to-midi/:
 * the site's own converter sits in the hero (the copy walks the visitor through
 * it — "Upload it below", "Scroll to the tool at the top of this page"), the
 * sections carry the route picking and the worked example, and the FAQ answers
 * what remains. No new tool, sign-in or upload: it is the site's existing one. */
export default function MusicToMidiPage({ content, config, route }: NativeRouteProps) {
  const sections = content.sections ?? [];
  const faq = content.faq ?? [];
  const strings = uiStringsFor(config.language ?? "en");
  const closing = sections[sections.length - 1];
  const pageCta = content.ctas?.[0];
  const updated = longDate(route.lastModified);

  return (
    <>
      <SiteHeader config={config} currentPath={PATH} />
      <main id="main">
        <section id="convert" aria-labelledby="convert-title" className="ss-hero ss-lines">
          <div className="ss-hero-head">
            <h1 id="convert-title">{content.h1}</h1>
          </div>
          <div className="ss-hero-tool">
            <ConvertTool strings={strings} />
          </div>
          <div className="ss-hero-intro">
            <p>
              <Md text={content.heroText} />
            </p>
          </div>
        </section>

        {sections.slice(0, sections.length - 1).map((section: M2mSection) => (
          <Section
            key={section.id}
            id={section.id}
            title={section.title}
            lead={section.body ? <Md text={section.body} /> : undefined}
          >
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
        ))}

        {faq.length ? (
          <Section id="faq" title="Music to MIDI questions">
            <Faq
              items={faq.map((entry: M2mFaqEntry) => ({
                key: entry.question,
                question: entry.question,
                answer: entry.answer,
              }))}
            />
          </Section>
        ) : null}

        <Closing
          id={closing?.id ?? "convert-now"}
          title={closing?.title ?? "Convert your first page now"}
          line={closing?.body ? <Md text={closing.body} /> : undefined}
          action={
            pageCta ? (
              <a className="ss-closing-link" href={pageCta.href}>{pageCta.label}</a>
            ) : undefined
          }
        />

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
