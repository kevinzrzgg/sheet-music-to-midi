import type { NativeRouteProps } from "./registry";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { HeroTool, Section, Points, Faq, Closing } from "@/components/Layout";
import ConvertTool from "./ConvertTool";
import { Md } from "./Md";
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
    table?: {
      caption?: string;
      columns?: string[];
      rows?: { cells?: string[]; sourceUrl?: string; observedAt?: string }[];
      lastCheckedAt?: string;
    };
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

/** /pdf-to-midi/ — the converter first (with playback), then how a conversion goes,
 * what makes a clean result, how the other services compare (each service's own
 * page linked in the first column), the questions visitors ask, and the closing
 * action back to the tool at the top. Every section the copy ships renders. */
export default function PdfToMidiPage({ content, config, route }: NativeRouteProps) {
  const page = content as unknown as ToolContent;
  const sections = page.sections ?? [];
  const byId = new Map(sections.map((section) => [section.id, section]));
  const closing = byId.get("closing");
  const faq = page.faq ?? [];
  const ctas = page.ctas ?? [];
  const primaryCta = ctas.find((cta) => cta.primary) ?? ctas[0];
  const strings = uiStringsFor(config.language ?? "en");
  const updated = longDate(route?.lastModified);

  return (
    <>
      <SiteHeader config={config} />
      <main id="main">
        <HeroTool id="convert" title={page.h1} intro={page.heroText}>
          <ConvertTool strings={strings} />
        </HeroTool>

        {sections.map((section) => {
          if (section.id === "closing") return null;
          const table = section.table;
          return (
            <Section
              key={section.id}
              id={section.id}
              title={section.title}
              lead={section.body ? <Md text={section.body} /> : undefined}
              aside={undefined}
            >
              {table && table.columns?.length ? (
                <>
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
                              <td key={cellIndex}>
                                {cellIndex === 0 && row.sourceUrl ? (
                                  <a href={row.sourceUrl} target="_blank" rel="noopener noreferrer">{cell}</a>
                                ) : cell}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {(() => {
                    const checked = longDate(table.lastCheckedAt);
                    if (!checked) return null;
                    return (
                      <p className="guide-table-source">
                        Checked against each service's own page on{" "}
                        <time dateTime={checked.dateTime}>{checked.label}</time>.
                      </p>
                    );
                  })()}
                </>
              ) : null}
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
          );
        })}

        {faq.length ? (
          <Section id="faq" title="Questions about PDF to MIDI">
            <Faq items={faq.map((entry) => ({ key: entry.question, question: entry.question, answer: entry.answer }))} />
          </Section>
        ) : null}

        <p className="ss-container ss-cta-row">
          <a className="ss-secondary" href="/music-to-midi/">
            Starting from a scan, a photo or paper instead? The music to MIDI guide covers every source.
          </a>
        </p>

        {closing ? (
          <Closing
            id="closing"
            title={closing.title}
            line={closing.body}
            action={primaryCta ? <a className="btn-primary" href="#convert">{primaryCta.label}</a> : null}
          />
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
