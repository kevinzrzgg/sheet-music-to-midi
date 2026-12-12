import type { NativeRouteProps } from "./registry";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { HeroTool, Section, Points, Cards, Closing } from "@/components/Layout";
import ConvertTool from "./ConvertTool";
import { Md } from "./Md";
import { uiStringsFor } from "@/lib/ui-strings";

export default function HomePage({ content, config }: NativeRouteProps) {
  const sections = content.sections;
  const byId = new Map(sections.map((s) => [s.id, s]));
  const differs = byId.get("how-this-differs");
  const playback = byId.get("same-page-playback");
  const questions = byId.get("questions");
  const another = byId.get("convert-another");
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
          intro={<p className="hero-lede"><Md text={content.heroText} /></p>}
        >
          <ConvertTool strings={strings} />
        </HeroTool>

        {differs ? (
          <Section id={differs.id} title={differs.title} lead={Md({ text: differs.body })} />
        ) : null}

        {playback ? (
          <Section id={playback.id} title={playback.title} lead={Md({ text: playback.body })} />
        ) : null}

        <Section id="questions" title={questions?.title ?? "Questions"} lead={questions?.body ? Md({ text: questions.body }) : undefined}>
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

        {another ? (
          <Section id={another.id} title={another.title} lead={Md({ text: another.body })} />
        ) : null}

        {/* Existing how-it-works, sample and closing stay after the required four. */}
        {howSection ? (
          <Section id={howSection.id} title={howSection.title} lead={Md({ text: howSection.body })}>
            <Points
              ordered
              items={(howSection.steps ?? []).map((s) => ({ title: s.title, text: Md({ text: s.body }) }))}
            />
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

        {closing ? (
          <Closing
            id={closing.id}
            title={closing.title}
            line={Md({ text: closing.body })}
            action={
              <a className="ss-closing-link" href="#convert">
                Convert a page of music
              </a>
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
