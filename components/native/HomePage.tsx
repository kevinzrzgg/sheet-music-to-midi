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
function SectionBody({ section }: { section: HomeSection }) {
  if (section.id === "how-it-works") {
    return (
      <ol className="ss-steps-grid">
        {(section.steps ?? []).map((s, index) => (
          <li key={s.title}>
            <span className="ss-step-index" aria-hidden="true">{index + 1}</span>
            <div className="ss-step-copy">
              <h3>{s.title}</h3>
              <p>
                <Md text={s.body} />
              </p>
            </div>
          </li>
        ))}
      </ol>
    );
  }
  /* The direct-answer section ("How to convert sheet music to MIDI for free"):
     its numbered items are the three ordered steps, and the two unnumbered
     notes — what the free tier includes, then the worked example — follow as
     cards. The list supplies the step numbers, so the copied "1. " prefixes
     come off the headings. */
  if (section.id === "convert-free") {
    const items = section.items ?? [];
    const numbered = (title: string | undefined) =>
      Number.isFinite(Number.parseInt(title ?? "", 10));
    const steps = items.filter((item) => numbered(item.title));
    const notes = items.filter((item) => !numbered(item.title));
    return (
      <>
        {steps.length ? (
          <ol className="ss-steps-grid">
            {steps.map((s, index) => {
              const title = s.title ?? "";
              const dot = title.indexOf(". ");
              return (
                <li key={title}>
                  <span className="ss-step-index" aria-hidden="true">{index + 1}</span>
                  <div className="ss-step-copy">
                    <h3>{dot > 0 ? title.slice(dot + 2) : title}</h3>
                    <p>
                      <Md text={s.body} />
                    </p>
                  </div>
                </li>
              );
            })}
          </ol>
        ) : null}
        {notes.length ? (
          <Cards>
            {notes.map((item) => (
              <article key={item.title}>
                <h3>{item.title}</h3>
                <p>
                  <Md text={item.body} />
                </p>
              </article>
            ))}
          </Cards>
        ) : null}
      </>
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
          Last updated <time dateTime="2027-01-02">2 January 2027</time>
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
