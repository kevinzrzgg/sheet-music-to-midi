import type { NativeRouteProps } from "./registry";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { HeroTool, Section, Points, Cards, Closing } from "@/components/Layout";
import { Md } from "./Md";
import ConvertTool from "./ConvertTool";
import { uiStringsFor } from "@/lib/ui-strings";

const PATH = "/pdf-to-musicxml/";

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
          <Section id={converter.id === "how-to-convert" ? converter.id : "how-to-convert"} title={converter.title} lead={leadOf(converter.body)}>
            <Points
              ordered
              items={(converter.items ?? []).map((s) => ({ title: s.title, text: <Md text={s.body} /> }))}
            />
          </Section>
        ) : null}

        {edit ? (
          <Section id={edit.id === "what-is-musicxml" ? edit.id : "what-is-musicxml"} title={edit.title} lead={leadOf(edit.body)} />
        ) : null}

        {poor ? (
          <Section id={poor.id === "accuracy-tips" ? poor.id : "accuracy-tips"} title={poor.title} lead={leadOf(poor.body)}>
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

        <div className="ss-container">
          <p className="related-pages">
            After the MusicXML, want to hear the score too?{" "}
            <a href="/sheet-music-to-sound/">Sheet music to sound</a> plays the recognised notes on the page, before the same downloads.
          </p>
        </div>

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
