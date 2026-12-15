import type { NativeRouteProps } from "./registry";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { HeroTool, Section, Points, Cards, Closing, Faq } from "@/components/Layout";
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
        aria-label="The three steps as a flow: a photo, scan or PDF goes in, the page reads staff and notes, and play and download come out"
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
      <figcaption>The three steps of this page, as the tool runs them.</figcaption>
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
        <HeroTool
          id="tool"
          title={content.h1}
          lead={<p className="hero-lede">{strings.toolUnderHint}</p>}
        >
          <ConvertTool strings={strings} />
        </HeroTool>

        {howSection ? (
          <Section id={howSection.id} title={howSection.title} lead={Md({ text: howSection.body })}>
            <Points
              ordered
              className="points-2up"
              items={(howSection.steps ?? []).map((s) => ({ title: s.title, text: Md({ text: s.body }) }))}
            />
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

        <Section id="questions" title={questions?.title ?? "Questions"} lead={questions?.body ? Md({ text: questions.body }) : undefined}>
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
