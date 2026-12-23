import type { NativeRouteProps } from "./registry";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { Section, Cards, Closing, Faq } from "@/components/Layout";
import ConvertTool from "./ConvertTool";
import { Md } from "./Md";
import { uiStringsFor } from "@/lib/ui-strings";

type MsSection = NativeRouteProps["content"]["sections"][number];
type MsFaqEntry = NonNullable<NativeRouteProps["content"]["faq"]>[number];

function longDate(iso?: string): { dateTime: string; label: string } | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return {
    dateTime: iso.slice(0, 10),
    label: date.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }),
  };
}

function SectionBody({ section }: { section: MsSection }) {
  if (section.steps?.length) {
    return (
      <ol className="ss-steps">
        {section.steps.map((step) => (
          <li key={step.title}>
            <h3>{step.title}</h3>
            <p>
              <Md text={step.body} />
            </p>
          </li>
        ))}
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

export default function MuseScorePdfToMidiPage({ content, config, route }: NativeRouteProps) {
  const sections = content.sections;
  const faq = content.faq ?? [];
  const strings = uiStringsFor(config.language ?? "en");
  const closing = sections[sections.length - 1];
  const primaryCta = content.ctas?.find((cta) => cta.primary);
  const updated = longDate(route?.lastModified);

  return (
    <>
      <SiteHeader config={config} currentPath="/musescore-pdf-to-midi/" />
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

        {sections.slice(0, sections.length - 1).map((section) =>
          section.id === "faq" ? (
            <Section
              key={section.id}
              id={section.id}
              title={section.title}
              lead={section.body ? Md({ text: section.body }) : undefined}
            >
              <Faq
                items={faq.map((entry: MsFaqEntry) => ({
                  key: entry.question,
                  question: entry.question,
                  answer: entry.answer,
                }))}
              />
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
          title={closing?.title ?? "Convert your first page now"}
          line={closing?.body ? Md({ text: closing.body }) : undefined}
          action={
            <a className="ss-closing-link" href="#convert">{primaryCta?.label ?? "Convert a PDF now"}</a>
          }
        />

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
