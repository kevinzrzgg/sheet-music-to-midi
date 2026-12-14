import type { NativeRouteProps } from "./registry";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { HeroTool, Section, Points, Cards, Closing, Faq } from "@/components/Layout";
import ConvertTool from "./ConvertTool";
import { Md } from "./Md";
import { uiStringsFor } from "@/lib/ui-strings";

/* Code-drawn diagrams: every screen of the page's long text run gets a
   picture the eye can land on, drawn from what the tool itself shows. */
function PlaybackDiagram() {
  return (
    <figure className="ss-diagram-figure">
      <svg
        viewBox="0 0 320 168"
        role="img"
        aria-label="The result the tool draws: five staff lines with recognised note heads, and play and download controls beside them"
      >
        <rect x="1" y="1" width="318" height="166" rx="10" fill="#fdfcf8" stroke="#ddd8c8" />
        {[52, 66, 80, 94, 108].map((y) => (
          <line key={y} x1="26" y1={y} x2="192" y2={y} stroke="#b9b29a" strokeWidth="1" />
        ))}
        {/* recognised note heads with stems */}
        <g stroke="#0e5a48" strokeWidth="1.5">
          <line x1="46" y1="80" x2="46" y2="46" />
          <line x1="74" y1="66" x2="74" y2="32" />
          <line x1="102" y1="94" x2="102" y2="60" />
          <line x1="130" y1="80" x2="130" y2="46" />
          <line x1="158" y1="108" x2="158" y2="74" />
        </g>
        <g fill="#0e5a48">
          <ellipse cx="44" cy="80" rx="6.5" ry="5" />
          <ellipse cx="72" cy="66" rx="6.5" ry="5" />
          <ellipse cx="100" cy="94" rx="6.5" ry="5" />
          <ellipse cx="128" cy="80" rx="6.5" ry="5" />
          <ellipse cx="156" cy="108" rx="6.5" ry="5" />
        </g>
        {/* play control */}
        <circle cx="236" cy="56" r="18" fill="#0e5a48" />
        <path d="M231 47 L247 56 L231 65 Z" fill="#f4f2eb" />
        {/* download chips */}
        <g fontFamily="inherit" fontSize="12" fontWeight="600">
          <rect x="216" y="90" width="42" height="22" rx="6" fill="none" stroke="#0e5a48" />
          <text x="237" y="105" textAnchor="middle" fill="#0e5a48">MIDI</text>
          <rect x="216" y="120" width="42" height="22" rx="6" fill="none" stroke="#0e5a48" />
          <text x="237" y="135" textAnchor="middle" fill="#0e5a48">XML</text>
        </g>
      </svg>
      <figcaption>The result as the tool draws it back, with its play and download controls beside it.</figcaption>
    </figure>
  );
}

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
  const differs = byId.get("how-this-differs");
  const players = byId.get("differs-players");
  const midiTable = byId.get("midi-vs-musicxml");
  const localSection = byId.get("local-recognition");
  const playback = byId.get("same-page-playback");
  const questions = byId.get("questions");
  const howSection = byId.get("how-it-works");
  const sampleSection = byId.get("sample-output");
  const another = byId.get("convert-another");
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
              items={(howSection.steps ?? []).map((s) => ({ title: s.title, text: Md({ text: s.body }) }))}
            />
            <HowDiagram />
          </Section>
        ) : null}

        {sampleSection ? (
          <Section id={sampleSection.id} title={sampleSection.title} lead={Md({ text: sampleSection.body })}>
            <Cards>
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

        {playback ? (
          <Section id={playback.id} title={playback.title} lead={Md({ text: playback.body })} aside={<PlaybackDiagram />}>
          </Section>
        ) : null}

        {localSection ? <Section id={localSection.id} title={localSection.title} lead={Md({ text: localSection.body })} /> : null}

        {differs ? (
          <Section id={differs.id} title={differs.title} lead={Md({ text: differs.body })} />
        ) : null}

        {players ? (
          <Section id={players.id} title={players.title} lead={Md({ text: players.body })} />
        ) : null}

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

        {another ? <Section id={another.id} title={another.title} lead={Md({ text: another.body })} /> : null}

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
