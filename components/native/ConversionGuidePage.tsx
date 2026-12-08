import { Container, Section, Points, Closing } from "@/components/Layout";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { Md } from "./Md";
import type { NativeRouteProps } from "./registry";

type SectionShape = {
  id: string;
  title: string;
  body?: string;
  items?: { title: string; body: string }[];
};

type FaqShape = { question: string; answer: string };

type CtaShape = { label: string; href: string; primary?: boolean };

/** Split a body into paragraphs; Md is inline-only, so \n\n starts a new <p>. */
function paragraphs(body: string): string[] {
  return body.split(/\n\n+/).filter((part) => part.length > 0);
}

/** The step-by-step conversion guide: the same contents-rail layout as /method/, so it reads like the rest of the site. */
export default function ConversionGuidePage({ content, config }: NativeRouteProps) {
  const cta = content.ctas?.[0] as CtaShape | undefined;
  return (
    <>
      <SiteHeader config={config as never} currentPath="/how-to-convert-sheet-music-to-midi/" />
      <main id="main">
        <Container>
          <section className="page-hero">
            <h1>{content.h1}</h1>
            <p className="lead">
              <Md text={content.heroText} />
            </p>
          </section>
        </Container>
        <Container>
          <div className="doc-layout">
            <nav className="toc" aria-label="On this page">
              <p className="toc-title">On this page</p>
              <ul>
                {content.sections.map((section: SectionShape) => (
                  <li key={section.id}>
                    <a className="toc-link" href={`#${section.id}`}>
                      {section.title}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
            <div className="doc-body">
              {content.sections.map((section: SectionShape) => (
                <Section
                  key={section.id}
                  id={section.id}
                  level={2}
                  title={section.title}
                  lead={
                    section.body ? (
                      <>
                        {paragraphs(section.body).map((paragraph, index) => (
                          <p key={index}>
                            <Md text={paragraph} />
                          </p>
                        ))}
                      </>
                    ) : undefined
                  }
                >
                  {section.items?.length ? (
                    <Points
                      items={section.items.map((item, index) => ({
                        title: item.title,
                        text: <Md text={item.body} />,
                        key: `g${index}`,
                      }))}
                    />
                  ) : null}
                </Section>
              ))}
              {content.faq?.length ? (
                <Section id="faq" title="Questions about converting">
                  <div className="faq-list">
                    {(content.faq as FaqShape[]).map((item) => (
                      <details key={item.question}>
                        <summary>{item.question}</summary>
                        <p>
                          <Md text={item.answer} />
                        </p>
                      </details>
                    ))}
                  </div>
                </Section>
              ) : null}
            </div>
          </div>
        </Container>
        <Closing
          id="try-it"
          title="Convert a page of music now"
          line="Upload a page of printed music and the recognition runs in your browser — play the result back and download the MIDI free, with no sign-up."
          action={
            cta ? (
              <a className="btn-primary" href={cta.href}>
                {cta.label}
              </a>
            ) : null
          }
        />
      </main>
      <SiteFooter config={config as never} />
    </>
  );
}
