import type { NativeRouteProps } from "./registry";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { Section, Points, Cards, Closing, Faq } from "@/components/Layout";
import ConvertTool from "./ConvertTool";
import { Md } from "./Md";
import { uiStringsFor } from "@/lib/ui-strings";

/* Code-drawn diagrams: every screen of the page's long text run gets a
   picture the eye can land on, drawn from what the tool itself shows. */
function HowDiagram() {
  const steps = [
    { label: "Photo · Scan · PDF", sub: "in" },
    { label: "Staff + notes", sub: "read" },
    { label: "Play · Download", sub: "out" },
  ];
  return (
    <figure className="ss-diagram-figure">
      <svg
        viewBox="0 0 320 168"
        role="img"
        aria-label="The flow as a diagram: a photo, scan or PDF goes in, the page reads staff and notes, and play and download come out"
      >
        <rect x="1" y="1" width="318" height="166" rx="10" fill="#fdfcf8" stroke="#ddd8c8" />
        <g fontFamily="inherit" fontSize="12" fontWeight="600" textAnchor="middle">
          {steps.map((step, index) => {
            const y = 26 + index * 46;
            return (
              <g key={step.sub}>
                <rect x="40" y={y} width="180" height="30" rx="8" fill="#f4f2eb" stroke="#0e5a48" />
                <text x="130" y={y + 20} fill="#0e5a48">{step.label}</text>
                <text x="256" y={y + 20} fill="#8a5a12">{step.sub}</text>
                {index < steps.length - 1 ? (
                  <path d={`M130 ${y + 34} L130 ${y + 42} M126 ${y + 39} L130 ${y + 43} L134 ${y + 39}`} stroke="#8a5a12" strokeWidth="1.5" fill="none" />
                ) : null}
              </g>
            );
          })}
        </g>
      </svg>
      <figcaption>From paper to playable: what goes in, what the page reads, and what comes out.</figcaption>
    </figure>
  );
}

export default function HomePage({ content, config }: NativeRouteProps) {
  const sections = content.sections;
  const byId = new Map(sections.map((s) => [s.id, s]));
  const midiTable = byId.get("midi-vs-musicxml");
  const localSection = byId.get("local-recognition");
  const questions = byId.get("questions");
  const howSection = byId.get("how-it-works");
  const sampleSection = byId.get("sample-output");
  const closing = byId.get("closing");
  const faq = content.faq ?? [];
  const strings = uiStringsFor(config.language ?? "en");

  return (
    <>
      <SiteHeader config={config} currentPath="/" />
      <main id="main">
        <section id="tool" aria-labelledby="tool-title" className="ss-hero ss-lines">
          <div className="ss-hero-head">
            <h1 id="tool-title">{content.h1}</h1>
            <p className="hero-lede">{renderCopy(content.heroText)}</p>
          </div>
          <div className="ss-hero-tool">
            <ConvertTool strings={strings} />
          </div>
          <div className="ss-hero-intro">
            <p className="hero-lede">{strings.toolUnderHint}</p>
          </div>
        </section>

        {howSection ? (
          <Section id={howSection.id} title={howSection.title} lead={Md({ text: howSection.body })}>
            <Points
              ordered
              className="points-2up"
              items={(howSection.steps ?? []).map((s) => ({ title: s.title, text: Md({ text: s.body }) }))}
            />
            <figure className="ss-sample-figure">
              <picture>
                <source
                  type="image/avif"
                  srcSet="/images/derived/scoring-a-page.w480.avif 480w, /images/derived/scoring-a-page.w960.avif 960w, /images/derived/scoring-a-page.w1440.avif 1440w"
                  sizes="(min-width: 720px) 640px, 90vw"
                />
                <source
                  type="image/webp"
                  srcSet="/images/derived/scoring-a-page.w480.webp 480w, /images/derived/scoring-a-page.w960.webp 960w, /images/derived/scoring-a-page.w1440.webp 1440w"
                  sizes="(min-width: 720px) 640px, 90vw"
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
            <HowDiagram />
          </Section>
        ) : null}

        {sampleSection ? (
          <Section id={sampleSection.id} title={sampleSection.title} lead={Md({ text: sampleSection.body })}>
            <Cards className="cards-2up">
              {(sampleSection.items ?? []).map((item) => (
                <article key={item.title}>
                  <h3>{item.title}</h3>
                  <p>
                    <Md text={item.body} />
                  </p>
                </article>
              ))}
            </Cards>
            <figure className="ss-sample-figure ss-sample-figure--portrait">
              <picture>
                <source
                  type="image/avif"
                  srcSet="/images/derived/score-at-the-piano.w480.avif 480w"
                  sizes="(min-width: 720px) 420px, 90vw"
                />
                <source
                  type="image/webp"
                  srcSet="/images/derived/score-at-the-piano.w480.webp 480w"
                  sizes="(min-width: 720px) 420px, 90vw"
                />
                <img
                  src="/images/score-at-the-piano.png"
                  alt="Open sheet music on a stand beside a piano, a hand turning a page"
                  width={868}
                  height={1300}
                  loading="lazy"
                />
              </picture>
              <figcaption>
                Printed scores like this one convert in a few seconds on the page. Photo: Galyna Lasaieva via Pexels.
              </figcaption>
            </figure>
          </Section>
        ) : null}

        {localSection ? <Section id={localSection.id} title={localSection.title} lead={Md({ text: localSection.body })} /> : null}

        {midiTable?.table ? (
          <Section id={midiTable.id} title={midiTable.title} lead={Md({ text: midiTable.body })}>
            <table>
              <thead>
                <tr>
                  {midiTable.table.columns.map((column) => (
                    <th key={column} scope="col">{column}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {midiTable.table.rows.map((row, index) => (
                  <tr key={index}>
                    {row.cells.map((cell, cellIndex) => (
                      <td key={cellIndex}>{cell}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </Section>
        ) : null}

        <Section
          id="questions"
          title={questions?.title ?? "Questions"}
          lead={questions?.body ? Md({ text: questions.body }) : undefined}
          aside={
            <table>
              <thead>
                <tr>
                  <th scope="col">Plan</th>
                  <th scope="col">Pages a month</th>
                </tr>
              </thead>
              <tbody>
                <tr><td>Free</td><td>3</td></tr>
                <tr><td>Pro</td><td>60</td></tr>
                <tr><td>Studio</td><td>200</td></tr>
                <tr><td>Credit pack</td><td>25 pages, one-time</td></tr>
              </tbody>
            </table>
          }
        >
          <Faq items={faq.map((entry) => ({ key: entry.question, question: entry.question, answer: entry.answer }))} />
        </Section>

        {closing ? (
          <Closing
            id={closing.id}
            title={closing.title}
            line={Md({ text: closing.body })}
            action={
              <a className="ss-closing-link" href="#convert">Choose a page of music</a>
            }
          />
        ) : null}

        <p className="page-updated">
          Last updated <time dateTime="2026-12-08">8 December 2026</time>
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
