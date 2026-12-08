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

/** The methodology guide: the same contents-rail layout as the policy pages, so the guide reads like the rest of the site. */
export default function MethodPage({ content, config }: NativeRouteProps) {
  return (
    <>
      <SiteHeader config={config as never} currentPath="/method/" />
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
                lead={section.body ? <Md text={section.body} /> : undefined}
              >
                {section.items?.length ? (
                  <Points
                    items={section.items.map((item, index) => ({
                      title: item.title,
                      text: <Md text={item.body} />,
                      key: `m${index}`,
                    }))}
                  />
                ) : null}
              </Section>
            ))}
            {content.faq?.length ? (
              <Section id="faq" title="Questions about recognition">
                <div className="faq-list">
                  {content.faq.map((item) => (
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
          title="See it on your own score"
          line="Upload a page of printed music and watch the four stages run in your browser — the result plays back and downloads free, with no sign-up."
          action={
            <a className="btn-primary" href="/">
              Try it free
            </a>
          }
        />
      </main>
      <SiteFooter config={config as never} />
    </>
  );
}
