import type { NativeRouteProps } from "./registry";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { Container, Section, Points, Cards, Faq } from "@/components/Layout";
import { Md } from "./Md";

const PATH = "/musescore-pdf-to-midi/";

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

/** The two routes side by side, as the guide sets them out. */
function RoutesTable() {
  return (
    <div className="ss-scroll">
      <table>
        <caption>The two routes from a MuseScore PDF to a MIDI file</caption>
        <thead>
          <tr>
            <th scope="col">Route</th>
            <th scope="col">Where it runs</th>
            <th scope="col">What you get before the MIDI</th>
            <th scope="col">Best when</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>1. MuseScore Studio PDF import</td>
            <td>Desktop software you install</td>
            <td>An editable score to correct, then export as MIDI</td>
            <td>You want to fix the recognition by hand</td>
          </tr>
          <tr>
            <td>2. This site's converter</td>
            <td>Your browser, no sign-up</td>
            <td>A playback preview to check against the PDF</td>
            <td>You just need the MIDI file</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

// A guide in the /pricing/ family: the same header, footer, type, palette
// and section components. Content only — no tool, sign-in, upload or price;
// the hero's calls to action lead to the site's own converter and guides.
export default function MuseScorePdfToMidiPage({ content, config, route }: NativeRouteProps) {
  const sections = content.sections;
  const faq = content.faq ?? [];
  const updated = longDate(route.lastModified);
  const ctas = content.ctas ?? [];
  return (
    <div className="ss-page">
      <SiteHeader config={config} currentPath={PATH} />
      <main id="main">
        {/* The guide's hero: the two routes' table beside the prose, so the
            first screen never leaves an empty half (Section's aside). */}
        <Section
          level={1}
          className="page-hero"
          title={content.h1}
          aside={<RoutesTable />}
        >
          <p className="lead"><Md text={content.heroText} /></p>
          {ctas.length ? (
            <p className="lead">
              {ctas.map((cta, index) => (
                <span key={cta.href}>
                  {index ? " · " : ""}
                  <a className={cta.primary ? "ss-closing-link" : undefined} href={cta.href}>{cta.label}</a>
                </span>
              ))}
            </p>
          ) : null}
        </Section>

        {sections.map((section) => (
          <Section
            key={section.id}
            id={section.id}
            title={section.title}
            lead={section.body ? <Md text={section.body} /> : undefined}
          >
            {section.items?.length ? (
              section.id === "route-1-musescore-studio" ? (
                <Points
                  ordered
                  items={section.items.map((item) => ({ key: item.title, title: item.title, text: <Md text={item.body} /> }))}
                />
              ) : (
                <Cards>
                  {section.items.map((item) => (
                    <article key={item.title}>
                      <h3>{item.title}</h3>
                      <p><Md text={item.body} /></p>
                    </article>
                  ))}
                </Cards>
              )
            ) : null}
          </Section>
        ))}

        <div className="ss-container">
          <p className="related-pages">
            Related pages: the <a href="/">sheet music to MIDI converter</a> on the homepage runs Route 2,
            the <a href="/pdf-to-midi/">general PDF-to-MIDI guide</a> covers any score PDF, and
            the <a href="/piano-sheet-to-midi/">piano sheet to MIDI guide</a> helps with keyboard music.
          </p>
        </div>

        {faq.length ? (
          <Section id="questions" title="Questions about MuseScore PDF to MIDI">
            <Faq items={faq.map((entry) => ({ key: entry.question, question: entry.question, answer: entry.answer }))} />
          </Section>
        ) : null}

        {updated ? (
          <p className="page-updated">
            Last updated <time dateTime={updated.dateTime}>{updated.label}</time>
          </p>
        ) : null}
      </main>
      <SiteFooter config={config} />
    </div>
  );
}
