import type { NativeRouteProps } from "./registry";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { Section, Cards, Closing, Faq } from "@/components/Layout";
import { Md } from "./Md";
import RelatedPages from "./RelatedPages";
import { uiStringsFor } from "@/lib/ui-strings";

type GuideSection = NativeRouteProps["content"]["sections"][number];
type GuideFaq = NonNullable<NativeRouteProps["content"]["faq"]>[number];

function longDate(iso?: string): { dateTime: string; label: string } | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return {
    dateTime: iso.slice(0, 10),
    label: date.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }),
  };
}

function SectionBody({ section }: { section: GuideSection }) {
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

export default function SheetMusicRecognitionPage({ content, config, route }: NativeRouteProps) {
  const sections = content.sections;
  const faq = content.faq ?? [];
  const faqSection = sections.find((section) => section.id === "faq");
  const closing = sections[sections.length - 1];
  const body = sections.filter((section) => section.id !== "faq" && section !== closing);
  const updated = longDate(route?.lastModified);
  const strings = uiStringsFor(config.language ?? "en");
  const navLabelFor = (path: string) =>
    config.routes?.find((r) => r.path === path)?.navLabel ?? path;
  const primary = content.ctas?.find((cta) => cta.primary) ?? content.ctas?.[0];

  return (
    <>
      <SiteHeader config={config} currentPath="/sheet-music-recognition/" />
      <main id="main">
        <section id="how-recognition-works" aria-labelledby="how-recognition-works-title" className="ss-hero ss-lines">
          <div className="ss-hero-head">
            <h1 id="how-recognition-works-title">{content.h1}</h1>
          </div>
          <div className="ss-hero-intro">
            <p>
              <Md text={content.heroText} />
            </p>
          </div>
        </section>

        {body.map((section) => (
          <Section
            key={section.id}
            id={section.id}
            title={section.title}
            lead={section.body ? Md({ text: section.body }) : undefined}
          >
            <SectionBody section={section} />
          </Section>
        ))}

        {faq.length ? (
          <Section
            id={faqSection?.id ?? "faq"}
            title={faqSection?.title ?? "Questions about sheet music recognition"}
            lead={faqSection?.body ? Md({ text: faqSection.body }) : undefined}
          >
            <Faq
              items={faq.map((entry: GuideFaq) => ({
                key: entry.question,
                question: entry.question,
                answer: Md({ text: entry.answer }),
              }))}
            />
          </Section>
        ) : null}

        <RelatedPages
          label={strings.relatedPages}
          links={[
            { label: navLabelFor("/melody-scanner/"), href: "/melody-scanner/" },
            { label: navLabelFor("/sheet-music-scanner/"), href: "/sheet-music-scanner/" },
          ]}
        />

        {closing ? (
          <Closing
            id={closing.id}
            title={closing.title}
            line={closing.body ? Md({ text: closing.body }) : undefined}
            action={primary ? <a className="ss-closing-link" href={primary.href}>{primary.label}</a> : null}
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
