import type { NativeRouteProps } from "./registry";
import type { PageContent } from "../../lib/content";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { Container, Section, Points, Cards, Closing } from "@/components/Layout";
import ConvertTool from "./ConvertTool";
import { Md } from "./Md";
import { uiStringsFor } from "@/lib/ui-strings";

/** Newest YYYY-MM-DD in the page copy, the same date JSON-LD uses as dateModified. */
function latestCheckedAt(content: NativeRouteProps["content"]): string | null {
  const found: string[] = [];
  const add = (value: unknown) => {
    if (typeof value === "string") {
      const match = value.match(/\d{4}-\d{2}-\d{2}/);
      if (match) found.push(match[0]);
    }
  };
  add(content.heroText);
  for (const section of content.sections ?? []) {
    add(section.body);
    add(section.table?.lastCheckedAt);
    for (const row of section.table?.rows ?? []) add(row.observedAt);
    for (const item of section.items ?? []) add(item.body);
  }
  const scan = (value: unknown): void => {
    if (Array.isArray(value)) { value.forEach(scan); return; }
    if (!value || typeof value !== "object") return;
    for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
      if (key === "dateModified" || key === "datePublished") add(child);
      scan(child);
    }
  };
  scan(content.schema);
  if (!found.length) return null;
  return found.sort().at(-1) ?? null;
}

export default function HomePage({ content, config }: NativeRouteProps) {
  const sections = content.sections;
  const byId = new Map(sections.map((s) => [s.id, s]));
  const toolSection = byId.get("tool");
  const howSection = byId.get("how-it-works");
  const sampleSection = byId.get("sample-output");
  const closing = byId.get("closing");
  const toolLead = toolSection ? <Md text={toolSection.body} /> : null;
  const lastChecked = latestCheckedAt(content);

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
                {lastChecked ? (
                  <p className="hero-updated">
                    Last updated <time dateTime={lastChecked}>{lastChecked}</time>
                  </p>
                ) : null}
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

        {content.faq?.length ? (
          <Section id="faq" title="Questions about converting">
            <div className="faq-list">
              {content.faq.map((item) => (
                <div className="faq-item" key={item.question}>
                  <h3>{item.question}</h3>
                  <p>
                    <Md text={item.answer} />
                  </p>
                </div>
              ))}
            </div>
          </Section>
        ) : null}

        {closing ? (
          <Closing
            id={closing.id}
            title={closing.title}
            line={Md({ text: closing.body })}
            action={
              <a className="ss-closing-link" href="#convert">
                Convert my score
              </a>
            }
          />
        ) : null}
      </main>
      <SiteFooter config={config} />
    </>
  );
}
