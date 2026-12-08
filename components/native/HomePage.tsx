import type { NativeRouteProps } from "./registry";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { Container, Section, Points, Cards, Closing } from "@/components/Layout";
import ConvertTool from "./ConvertTool";
import Link from "next/link";
import { Md } from "./Md";
import { uiStringsFor } from "@/lib/ui-strings";

export default function HomePage({ content, config }: NativeRouteProps) {
  const sections = content.sections;
  const byId = new Map(sections.map((s) => [s.id, s]));
  const toolSection = byId.get("tool");
  const howSection = byId.get("how-it-works");
  const sampleSection = byId.get("sample-output");
  const closing = byId.get("closing");
  const toolLead = toolSection ? <Md text={toolSection.body} /> : null;

  return (
    <>
      <SiteHeader config={config} currentPath="/" />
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
          <Section id={toolSection.id} title={toolSection.title} lead={toolLead} />
        ) : null}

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

        <Section id="method" title="How it works under the hood">
          <p className="small-note">
            Curious what the engine actually does to your page?{" "}
            <Link href="/method/">Read how sheet music recognition works</Link>.
          </p>
        </Section>

        {closing ? (
          <Closing
            id={closing.id}
            title={closing.title}
            line={Md({ text: closing.body })}
            action={
              <a className="ss-closing-link" href="#convert">
                Back to the converter
              </a>
            }
          />
        ) : null}
      </main>
      <SiteFooter config={config} />
    </>
  );
}
