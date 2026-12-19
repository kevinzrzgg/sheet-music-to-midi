import type { NativeRouteProps } from "./registry";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { Section, Points, Faq, Closing } from "@/components/Layout";
import { Md } from "./Md";

const PATH = "/musescore-pdf-to-midi/";

type MuseScoreContent = {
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

/** /musescore-pdf-to-midi/ — a guide page in the site's own system: the hero
 * states the job and hands the visitor to the converter, the four steps carry
 * the how-to, the table settles what each file does inside MuseScore (with the
 * handbook as its source), the FAQ answers what remains, and the page ends
 * back at the tool. No tool on the page: a guide links, it does not embed. */
export default function MuseScorePdfToMidiPage({ content, config, route }: NativeRouteProps) {
  const page = content as unknown as MuseScoreContent;
  const sections = page.sections ?? [];
  const faq = page.faq ?? [];
  const ctas = page.ctas ?? [];
  const primaryCta = ctas.find((cta) => cta.primary) ?? ctas[0];
  const updated = longDate(route.lastModified);

  return (
    <>
      <SiteHeader config={config} currentPath={PATH} />
      <main id="main">
        <Section level={1} className="page-hero" title={page.h1}>
          <p className="lead"><Md text={page.heroText ?? ""} /></p>
          {primaryCta ? (
            <p className="ss-cta-row">
              {ctas.map((cta) => (
                <a key={cta.href} className={cta.primary ? "btn-primary" : "ss-secondary"} href={cta.href}>
                  {cta.label}
                </a>
              ))}
            </p>
          ) : null}
        </Section>

        {sections.map((section) => {
          if (section.id === "next-step" && primaryCta) {
            return (
              <Closing
                key={section.id}
                id={section.id}
                title={section.title}
                line={section.body}
                action={<a className="btn-primary" href={primaryCta.href}>{primaryCta.label}</a>}
              />
            );
          }
          const table = section.table;
          return (
            <Section
              key={section.id}
              id={section.id}
              title={section.title}
              lead={section.body ? <Md text={section.body} /> : undefined}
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
                              <td key={cellIndex}>{cell}</td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {(() => {
                    const checked = longDate(table.lastCheckedAt);
                    const source = (table.rows ?? []).find((row) => row.sourceUrl)?.sourceUrl;
                    if (!checked && !source) return null;
                    return (
                      <p className="guide-table-source">
                        {source ? (
                          <>Checked against the <a href={source} rel="noopener">MuseScore handbook</a></>
                        ) : "Checked"}
                        {checked ? <> on <time dateTime={checked.dateTime}>{checked.label}</time></> : null}.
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
              {section.id === "faq" && faq.length ? (
                <Faq items={faq.map((entry) => ({ key: entry.question, question: entry.question, answer: entry.answer }))} />
              ) : null}
            </Section>
          );
        })}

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
