import type { NativeRouteProps } from "./registry";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { HeroTool, Section, Points, Cards, Closing } from "@/components/Layout";
import { Md } from "./Md";
import ConvertTool from "./ConvertTool";
import { uiStringsFor } from "@/lib/ui-strings";

const PATH = "/pdf-to-musicxml/";

/* Code-drawn figures: each explanation below the first screen gets a picture
   the eye can land on, drawn from what the tool itself does. */
function ConvertDiagram() {
  const steps = [
    { label: "PDF of printed music", sub: "in" },
    { label: "Notes read on your device", sub: "read" },
    { label: "MusicXML · MIDI out", sub: "out" },
  ];
  return (
    <figure className="ss-diagram-figure">
      <svg
        viewBox="0 0 320 168"
        role="img"
        aria-label="The converter as a flow: a PDF of printed music goes in, the notes are read on your own device, and MusicXML and MIDI come out"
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
      <figcaption>The three steps, as the converter on this page runs them.</figcaption>
    </figure>
  );
}

function SourceQualityFigure() {
  const lines = [0, 8, 16, 24, 32];
  const heads = [
    { x: 45, y: 76 },
    { x: 80, y: 56 },
    { x: 115, y: 72 },
    { x: 150, y: 64 },
  ];
  return (
    <figure className="ss-diagram-figure">
      <svg
        viewBox="0 0 360 150"
        role="img"
        aria-label="Two source pages side by side: a clear, straight scan with straight staff lines and clear noteheads, and a skewed photo with wavy lines and faint noteheads"
      >
        <rect x="1" y="1" width="358" height="148" rx="10" fill="#fdfcf8" stroke="#ddd8c8" />
        <text x="95" y="26" textAnchor="middle" fontFamily="inherit" fontSize="12" fontWeight="600" fill="#0e5a48">Clear, straight scan</text>
        <text x="265" y="26" textAnchor="middle" fontFamily="inherit" fontSize="12" fontWeight="600" fill="#8a5a12">Skewed photo</text>
        <g>
          {lines.map((dy) => (
            <line key={dy} x1="20" y1={48 + dy} x2="170" y2={48 + dy} stroke="#0e5a48" strokeWidth="1" opacity="0.6" />
          ))}
          {heads.map((head) => (
            <ellipse key={head.x} cx={head.x} cy={head.y} rx="6" ry="4.5" fill="#0e5a48" />
          ))}
        </g>
        <g>
          {lines.map((dy) => (
            <path
              key={dy}
              d={`M190 ${48 + dy} q 19 -4 37 0 t 37 0 t 38 0 t 38 0`}
              stroke="#8a5a12"
              strokeWidth="1"
              fill="none"
              opacity="0.65"
            />
          ))}
          {heads.map((head) => (
            <ellipse key={head.x} cx={head.x + 170} cy={head.y + 2} rx="6" ry="4.5" fill="#8a5a12" opacity="0.5" />
          ))}
        </g>
      </svg>
      <figcaption>The source decides the read: straight lines and clear noteheads are read reliably; a skewed photo arrives blurred and tilted.</figcaption>
    </figure>
  );
}

// The page's own converter sits in the first screen. MusicXML is the primary
// download; playback and MIDI stay on the same result.
export default function PdfToMusicXmlPage({ content, config }: NativeRouteProps) {
  const byId = new Map(content.sections.map((s) => [s.id, s]));
  const converter = byId.get("the-converter") ?? byId.get("how-to-convert");
  const edit = byId.get("edit-in-notation") ?? byId.get("what-is-musicxml");
  const poor = byId.get("poor-source") ?? byId.get("accuracy-tips");
  // Required order ends with poor source, then Questions. Other explanatory
  // sections stay on the page, after that pair, so their copy is not dropped.
  const rest = content.sections.filter((s) => s !== converter && s !== edit && s !== poor);
  const faq = content.faq ?? [];
  const leadOf = (text?: string) => (text ? <Md text={text} /> : undefined);
  const strings = uiStringsFor(config.language ?? "en");

  return (
    <div className="ss-page">
      <SiteHeader config={config} currentPath={PATH} />
      <main id="main">
        <HeroTool
          id="tool"
          title={content.h1}
          lead={<p className="hero-lede">{strings.toolUnderHint}</p>}
        >
          <div id="converter" className="tool-slot">
            <ConvertTool strings={strings} primaryDownload="musicxml" />
          </div>
        </HeroTool>

        {converter ? (
          <Section id={converter.id === "how-to-convert" ? converter.id : "how-to-convert"} title={converter.title} lead={leadOf(converter.body)} aside={<ConvertDiagram />}>
            <Points
              ordered
              items={(converter.items ?? []).map((s) => ({ title: s.title, text: <Md text={s.body} /> }))}
            />
          </Section>
        ) : null}

        {edit ? (
          <Section id={edit.id === "what-is-musicxml" ? edit.id : "what-is-musicxml"} title={edit.title} lead={leadOf(edit.body)}>
            <table>
              <caption>What each export carries, and where it opens</caption>
              <thead>
                <tr>
                  <th scope="col">File</th>
                  <th scope="col">What it carries</th>
                  <th scope="col">Where it opens</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>MIDI</td>
                  <td>Which notes to play</td>
                  <td>Your DAW, a player, a practice app</td>
                </tr>
                <tr>
                  <td>MusicXML</td>
                  <td>The notation itself — staves, clefs, rests, beaming</td>
                  <td>MuseScore, Sibelius, Finale, Dorico, Flat, Notion</td>
                </tr>
              </tbody>
            </table>
          </Section>
        ) : null}

        {poor ? (
          <Section id={poor.id === "accuracy-tips" ? poor.id : "accuracy-tips"} title={poor.title} lead={leadOf(poor.body)} aside={<SourceQualityFigure />}>
            <Cards>
              {(poor.items ?? []).map((item) => (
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

        {faq.length ? (
          <Section id="questions" title="Questions">
            <div className="faq-list">
              {faq.map((entry) => (
                <details key={entry.question}>
                  <summary>{entry.question}</summary>
                  <p>
                    <Md text={entry.answer} />
                  </p>
                </details>
              ))}
            </div>
          </Section>
        ) : null}

        {rest.map((section) => (
          <Section key={section.id} id={section.id} title={section.title} lead={leadOf(section.body)} />
        ))}

        <p className="page-updated">
          Last updated <time dateTime="2026-12-08">8 December 2026</time>
        </p>

        <Closing
          id="closing"
          title="Choose a page of music"
          line="Downloaded? In MuseScore, File → Open reads the .musicxml file straight in."
          action={<a className="ss-closing-link" href="#convert">Choose a page of music</a>}
        />
      </main>
      <SiteFooter config={config} />
    </div>
  );
}
