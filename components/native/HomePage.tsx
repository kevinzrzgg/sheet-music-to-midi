import type { NativeRouteProps } from "./registry";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { Section, Points, Cards, Closing, Faq } from "@/components/Layout";
import ConvertTool from "./ConvertTool";
import { Md } from "./Md";
import { uiStringsFor } from "@/lib/ui-strings";

type HomeSection = NativeRouteProps["content"]["sections"][number];
type FaqEntry = NonNullable<NativeRouteProps["content"]["faq"]>[number];

/* The sections render in the approved copy's order: the steps row with its
   picture, the local-processing prose, the questions, then the way back to
   the tool. Each section's id is its rendered anchor. */
function SectionBody({ section }: { section: HomeSection }) {
  if (section.id === "how-it-works") {
    return (
      <div className="ss-how-row">
        <Points
          ordered
          items={(section.steps ?? []).map((s) => ({ title: s.title, text: Md({ text: s.body }) }))}
        />
        <figure className="ss-sample-figure ss-how-media">
          <picture>
            <source
              type="image/avif"
              srcSet="/images/derived/scoring-a-page.w480.avif 480w, /images/derived/scoring-a-page.w960.avif 960w, /images/derived/scoring-a-page.w1440.avif 1440w"
              sizes="(min-width: 720px) 420px, 90vw"
            />
            <source
              type="image/webp"
              srcSet="/images/derived/scoring-a-page.w480.webp 480w, /images/derived/scoring-a-page.w960.webp 960w, /images/derived/scoring-a-page.w1440.webp 1440w"
              sizes="(min-width: 720px) 420px, 90vw"
            />
            <img
              src="/images/scoring-a-page.png"
              alt="A keyboard player with printed sheet music on the stand and a phone mounted to photograph it"
              width={1880}
              height={1253}
              loading="lazy"
            />
          </picture>
          <figcaption>
            Printed scores like this one convert in a few seconds on the page. Photo: Tima Miroshnichenko via Pexels.
          </figcaption>
        </figure>
      </div>
    );
  }
  if (section.table?.columns?.length) {
    const table = section.table;
    return (
      <div className="ss-scroll">
        <table>
          {table.caption ? <caption>{table.caption}</caption> : null}
          <thead>
            <tr>
              {table.columns.map((column) => (
                <th key={column} scope="col">{column}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {(table.rows ?? []).map((row, index) => (
              <tr key={index}>
                {(row.cells ?? []).map((cell, cellIndex) => (
                  <td key={cellIndex}>{cell}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }
  if (section.items?.length) {
    return (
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
    );
  }
  return null;
}

export default function HomePage({ content, config }: NativeRouteProps) {
  const sections = content.sections;
  const faq = content.faq ?? [];
  const strings = uiStringsFor(config.language ?? "en");
  const closing = sections[sections.length - 1];
  const primaryCta = content.ctas?.find((cta) => cta.primary);

  return (
    <>
      <SiteHeader config={config} currentPath="/" />
      <main id="main">
        <section id="tool" aria-labelledby="tool-title" className="ss-hero ss-lines">
          <div className="ss-hero-head">
            <h1 id="tool-title">{content.h1}</h1>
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

        {sections.slice(0, sections.length - 1).map((section) =>
          section.id === "faq" ? (
            <Section
              key={section.id}
              id={section.id}
              title={section.title}
              lead={section.body ? Md({ text: section.body }) : undefined}
            >
              <Faq items={faq.map((entry: FaqEntry) => ({ key: entry.question, question: entry.question, answer: entry.answer }))} />
            </Section>
          ) : (
            <Section
              key={section.id}
              id={section.id}
              title={section.title}
              lead={section.body ? Md({ text: section.body }) : undefined}
            >
              <SectionBody section={section} />
            </Section>
          ),
        )}

        <Closing
          id={closing?.id ?? "convert-now"}
          title={closing?.title ?? "Ready when you are"}
          line={closing?.body ? Md({ text: closing.body }) : undefined}
          action={
            <a className="ss-closing-link" href="#tool">{primaryCta?.label ?? "Convert my sheet music"}</a>
          }
        />

        <p className="page-updated">
          Last updated <time dateTime="2026-12-22">22 December 2026</time>
        </p>
      </main>
      <SiteFooter config={config} />
    </>
  );
}

function renderCopy(value: string) {
  const text = String(value ?? "");
  const chunks = text.split(/(\*\*[^*]+\*\*|\[[^\]]+\]\([^)\s]+\))/g);
  return chunks.map((chunk, index) => {
    const bold = /^\*\*([^*]+)\*\*$/.exec(chunk);
    if (bold) return <strong key={index}>{bold[1]}</strong>;
    const link = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(chunk);
    if (!link) return chunk;
    const label = link[1];
    const href = link[2];
    if (href.startsWith("https://")) {
      return <a key={index} href={href} data-prose-link="" rel="nofollow noopener" target="_blank">{label}</a>;
    }
    return <a key={index} href={href} data-prose-link="">{label}</a>;
  });
}
