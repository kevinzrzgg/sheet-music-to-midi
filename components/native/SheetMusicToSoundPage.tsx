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
  const hearItNow = sections.find(section => section.id === "hear-it-now");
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

        {sections.filter(section => section !== hearItNow).map(section => {
          const [headers, ...rows] = section.scanGrid ?? [];
          const split = section.lead && section.body;
          const details = (
            <>
              {section.title && <h3>{section.title}</h3>}
              {section.body && <p><Md text={section.body} /></p>}
            </>
          );
          return (
            <Section key={section.id} id={section.id} title={section.heading} aside={split ? details : undefined}>
              {section.lead && <p><Md text={section.lead} /></p>}
              {section.id === "what-you-hear" && <p>{page.heroText}</p>}
              {headers && (
                <div className="ss-scroll">
                  <table aria-label={section.heading}>
                    <thead><tr>{headers.map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
                    <tbody>
                      {rows.map(([label, ...cells]) => (
                        <tr key={label}>
                          <th scope="row">{label}</th>
                          {cells.map((cell, index) => <td key={headers[index + 1]}>{cell}</td>)}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {!split && details}
              {section.items && <Points items={section.items.map(item => ({ key: item.title, title: item.title, text: item.body }))} />}
            </Section>
          );
        })}

        {faq.length ? (
          <Section id="faq" title={page.faqTitle}>
            <Faq
              items={faq.map((entry) => ({ key: entry.question, question: entry.question, answer: entry.answer }))}
            />
          </Section>
        ) : null}

        {hearItNow ? (
          <Closing
            id="hear-it-now"
            title={hearItNow.title}
            line={hearItNow.body}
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
