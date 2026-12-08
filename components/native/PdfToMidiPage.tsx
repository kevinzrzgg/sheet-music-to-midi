import type { NativeRouteProps } from "./registry";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { Container, Section, Points, Cards, Closing } from "@/components/Layout";
import ConvertTool from "./ConvertTool";
import { Md } from "./Md";
import { uiStringsFor } from "@/lib/ui-strings";

const PATH = "/pdf-to-midi/";

// A tool_variant landing for visitors who arrive with a PDF in hand: the
// site's own converter first (no new tool), then the copy's sections, its
// questions, and a way back up to the tool and over to the plans.
export default function PdfToMidiPage({ content, config }: NativeRouteProps) {
  const sections = content.sections;
  const byId = new Map(sections.map((s) => [s.id, s]));
  const toolSection = byId.get("pdf-to-midi-tool");
  const howSection = byId.get("how-it-works");
  const sampleSection = byId.get("sample-output");
  const closing = byId.get("back-to-the-tool");
  const otherSections = sections.filter(
    (s) => s !== toolSection && s !== howSection && s !== sampleSection && s !== closing,
  );
  const faq = content.faq ?? [];
  const howItems = (howSection?.items ?? []).map((s) => ({ title: s.title, text: <Md text={s.body} /> }));
  const faqItems = faq.map((entry) => ({ key: entry.question, title: entry.question, text: entry.answer }));
  const leadOf = (text?: string) => (text ? <Md text={text} /> : undefined);

  return (
    <div className="ss-page">
      <SiteHeader config={config} currentPath={PATH} />
      <main id="main">
        <div className="hero-band">
          <Container>
            <div className="hero-grid">
              <div className="hero-copy">
                <h1>{content.h1}</h1>
                <p className="hero-lede">
                  <Md text={content.heroText} />
                </p>
              </div>
              <div className="tool-card">
                <ConvertTool strings={uiStringsFor(config.language ?? "en")} />
              </div>
            </div>
          </Container>
        </div>

        {toolSection ? (
          <Section id={toolSection.id} title={toolSection.title} lead={<Md text={toolSection.body} />} />
        ) : null}

        {howSection ? (
          <Section id={howSection.id} title={howSection.title} lead={leadOf(howSection.body)}>
            <Points
              ordered
              items={howItems}
            />
          </Section>
        ) : null}

        {sampleSection ? (
          <Section
            id={sampleSection.id}
            title={sampleSection.title}
            lead={<Md text={sampleSection.body} />}
            aside={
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
            }
          >
          </Section>
        ) : null}

        {otherSections.map((section) => (
          <Section
            key={section.id}
            id={section.id}
            title={section.title}
            lead={leadOf(section.body)}
          >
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

        {faq.length ? (
          <Section id="questions" title="Questions about PDF to MIDI">
            <Points
              items={faqItems}
            />
          </Section>
        ) : null}

        {closing ? (
          <Closing
            id={closing.id}
            title={closing.title}
            line={<Md text={closing.body} />}
            action={
              <div className="ss-closing-actions">
                <a className="ss-closing-link" href="#convert">Convert a PDF to MIDI</a>
                <a className="ss-closing-link" href="/pricing/">See plans and pricing</a>
              </div>
            }
          />
        ) : null}
      </main>
      <SiteFooter config={config} />
    </div>
  );
}
