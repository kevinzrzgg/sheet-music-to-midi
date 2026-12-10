import type { NativeRouteProps } from "./registry";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { Container, Section, Points, Cards } from "@/components/Layout";
import { Md } from "./Md";

const PATH = "/pdf-to-musicxml/";

// A guide page in the pricing page's family: the site's header, footer, type
// and section components, the copy's words as they are, and one way up to the
// converter. No tool, sign-in, upload or price lives here.
export default function PdfToMusicXmlPage({ content, config }: NativeRouteProps) {
  const byId = new Map(content.sections.map((s) => [s.id, s]));
  const how = byId.get("how-to-convert");
  const tips = byId.get("accuracy-tips");
  const prose = content.sections.filter((s) => s !== how && s !== tips);
  const faq = content.faq ?? [];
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
                <div className="ss-closing-action">
                  {(content.ctas ?? []).map((cta) => (
                    <a key={cta.href + cta.label} className={cta.primary ? "btn-primary" : "btn-ghost"} href={cta.href}>
                      {cta.label}
                    </a>
                  ))}
                </div>
              </div>
            </div>
          </Container>
        </div>

        {how ? (
          <Section id={how.id} title={how.title} lead={leadOf(how.body)}>
            <Points
              ordered
              items={(how.items ?? []).map((s) => ({ title: s.title, text: <Md text={s.body} /> }))}
            />
          </Section>
        ) : null}

        {prose.map((section) => (
          <Section key={section.id} id={section.id} title={section.title} lead={leadOf(section.body)} />
        ))}

        {tips ? (
          <Section id={tips.id} title={tips.title} lead={leadOf(tips.body)}>
            <Cards>
              {(tips.items ?? []).map((item) => (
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
          <Section id="questions" title="Questions about PDF to MusicXML">
            <Points items={faq.map((entry) => ({ key: entry.question, title: entry.question, text: entry.answer }))} />
          </Section>
        ) : null}
      </main>
      <SiteFooter config={config} />
    </div>
  );
}
