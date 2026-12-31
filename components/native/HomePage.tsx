import type { NativeRouteProps } from "./registry";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { Section, Cards, Closing, Faq } from "@/components/Layout";
import ConvertTool from "./ConvertTool";
import { Md } from "./Md";
import { uiStringsFor } from "@/lib/ui-strings";

type HomeSection = NativeRouteProps["content"]["sections"][number];
type FaqEntry = NonNullable<NativeRouteProps["content"]["faq"]>[number];

/* The sections render in the approved copy's order: the steps row with its
   picture, the local-processing prose, the questions, then the way back to
   the tool. Each section's id is its rendered anchor. */
/* Each step's approved copy runs two sentences; render the first as the step's
   lead line and the rest as its detail, so the grid stays scannable under the
   numbered heading — every word of the copy is kept, only the paragraphs split. */
function stepParts(body: string): [string, string | null] {
  const text = String(body ?? "").trim();
  const split = /^(.+?[.!?])\s+(?=[A-Z\[])([\s\S]+)$/.exec(text);
  return split ? [split[1], split[2]] : [text, null];
}

function SectionBody({ section }: { section: HomeSection }) {
  if (section.id === "how-it-works") {
    return (
      <ol className="ss-steps-grid">
        {(section.steps ?? []).map((s) => {
          const [lead, detail] = stepParts(s.body);
          return (
            <li key={s.title}>
              <h3>{s.title}</h3>
              <p className="ss-step-lead">
                <Md text={lead} />
              </p>
              {detail ? (
                <p className="ss-step-detail">
                  <Md text={detail} />
                </p>
              ) : null}
            </li>
          );
        })}
      </ol>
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
      <Cards>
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

        {sections.slice(0, sections.length - 1).map((section) => (
          <Section
            key={section.id}
            id={section.id}
            title={section.title}
            lead={section.body ? Md({ text: section.body }) : undefined}
          >
            <SectionBody section={section} />
          </Section>
        ))}

        <Closing
          id={closing?.id ?? "convert-now"}
          title={closing?.title ?? "Ready when you are"}
          line={closing?.body ? Md({ text: closing.body }) : undefined}
          action={
            <a className="ss-closing-link" href="#tool">{primaryCta?.label ?? "Convert my sheet music"}</a>
          }
        />

        {faq.length > 0 ? (
          <Section id="faq" title="Frequently asked questions">
            <Faq
              items={faq.map((entry: FaqEntry) => ({
                key: entry.question,
                question: entry.question,
                answer: entry.answer,
              }))}
            />
          </Section>
        ) : null}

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
