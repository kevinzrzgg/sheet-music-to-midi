import type { NativeRouteProps } from "./registry";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { HeroTool, Section, Points, Cards, Closing, Faq } from "@/components/Layout";
import ConvertTool from "./ConvertTool";
import { Md } from "./Md";
import { uiStringsFor } from "@/lib/ui-strings";

const PATH = "/pdf-to-midi/";

/** The fixed-point listening checks for the same-score export vs scan
 * comparison: specific bars and beats the visitor checks the play control
 * against, on both PDFs of the one score. Checks, not claimed results. */
function ListeningChecksTable() {
  return (
    <table>
      <caption>Bar and beat checks to run on each converted PDF, against the score you know</caption>
      <thead>
        <tr>
          <th scope="col">Where to listen</th>
          <th scope="col">What should happen</th>
          <th scope="col">If it does not</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>Bar 1, beat 1 — the downbeat</td>
          <td>The first note lands with the downbeat, not a beat late</td>
          <td>A scan that cut the pickup bar or the left margin shifts the start — rescan with the full page in frame</td>
        </tr>
        <tr>
          <td>Bar 4, the tied note</td>
          <td>The tie holds its written length and the note never re-strikes</td>
          <td>A re-strike mid-tie usually means the tie curve printed faint — an isolated edit, or rescan at higher contrast</td>
        </tr>
        <tr>
          <td>Bars 5–8, the repeated figure</td>
          <td>Every repeat of the same rhythm plays at the same speed</td>
          <td>One repeat rushing or dragging points at skew that moved that system’s staves — repeated, so rescan</td>
        </tr>
        <tr>
          <td>The final bar</td>
          <td>The last chord rings its written length and then stops</td>
          <td>Cut short or hanging on: check the bar was fully on the page, then convert again</td>
        </tr>
      </tbody>
    </table>
  );
}

// A tool_variant landing for visitors who arrive with a PDF in hand: the
// site's own converter first (no new tool), then the copy's sections, its
// questions, and a way back up to the tool and over to the plans.
export default function PdfToMidiPage({ content, config }: NativeRouteProps) {
  const sections = content.sections;
  const byId = new Map(sections.map((s) => [s.id, s]));
  const toolSection = byId.get("pdf-to-midi-tool");
  const howSection = byId.get("how-it-works");
  const closing = byId.get("back-to-the-tool");
  // The closing (back to the tool) sits between the content sections and the
  // questions: the questions come late, and the action right before them leads
  // back to the converter.
  // how-it-works is drawn once below, not again in this list.
  const otherSections = sections.filter((s) => s !== toolSection && s !== howSection && s !== closing);
  const faq = content.faq ?? [];
  const strings = uiStringsFor(config.language ?? "en");
  const sampleAside = (
    <figure className="ss-sample-figure">
      <a href="#convert" aria-label="Open the sample page in the converter">
        <img
          src="/examples/sample-page.png"
          alt="A page of printed sheet music: the sample score the converter reads."
          width={1400}
          height={648}
          loading="lazy"
        />
      </a>
      <figcaption>
        The sample score.{" "}
        <a className="ss-closing-link" href="#convert">
          Run it through the converter
        </a>{" "}
        to hear and download the MIDI it makes, right on this page.
      </figcaption>
    </figure>
  );
  const howItems = (howSection?.items ?? []).map((s) => ({ title: s.title, text: <Md text={s.body} /> }));
  const leadOf = (text?: string) => (text ? <Md text={text} /> : undefined);

  return (
    <div className="ss-page">
      <SiteHeader config={config} currentPath={PATH} />
      <main id="main">
        <HeroTool
          title={content.h1}
          lead={<p className="hero-lede">{strings.toolUnderHint}</p>}
        >
          <ConvertTool strings={uiStringsFor(config.language ?? "en")} />
        </HeroTool>

        {toolSection ? (
          <Section id={toolSection.id} title={toolSection.title} lead={leadOf(toolSection.body)} />
        ) : null}

        {howSection ? (
          <Section id={howSection.id} title={howSection.title} lead={leadOf(howSection.body)}>
            <Points ordered items={howItems} />
          </Section>
        ) : null}

        {otherSections.map((section) => (
          <Section
            key={section.id}
            id={section.id}
            title={section.title}
            lead={leadOf(section.body)}
            aside={section.id === "sample-output" ? sampleAside : undefined}
          >
            {section.id === "same-bars-two-pdfs" ? <ListeningChecksTable /> : null}
            {section.items?.length ? (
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
            ) : null}
          </Section>
        ))}

        <div className="ss-container">
          <p className="related-pages">
            Want to hear a page of music played before you save anything?{" "}
            <a href="/sheet-music-to-sound/">Sheet music to sound</a> runs the same converter here and plays the recognised notes on the page.
          </p>
        </div>

        {closing ? (
	          <Closing
	            id={closing.id}
	            title={closing.title}
	            line={<Md text={closing.body} />}
	            action={
	              <a className="ss-closing-link" href="#convert">Choose a page of music</a>
	            }
	          />
        ) : null}

        <p className="page-updated">
          Last updated <time dateTime="2026-12-15">15 December 2026</time>
        </p>

        {faq.length ? (
          <Section id="questions" title="Questions about PDF to MIDI">
            <Faq items={faq.map((entry) => ({ key: entry.question, question: entry.question, answer: entry.answer }))} />
          </Section>
        ) : null}
      </main>
      <SiteFooter config={config} />
    </div>
  );
}
