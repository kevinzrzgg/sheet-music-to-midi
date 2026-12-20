import { Container, Section, Closing } from "@/components/Layout";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { Md } from "./Md";
import type { NativeRouteProps } from "./registry";

type SectionShape = { id: string; title: string; body: string };

/** The terms: plain prose, one clause per section, nothing else. */
export default function TermsPage({
  content,
  config,
  route,
}: NativeRouteProps) {
  const updated = route?.lastModified?.slice(0, 10);
  return (
    <>
      <SiteHeader config={config as never} currentPath="/terms/" />
      <main id="main">
        <Container>
          <section className="page-hero">
            <h1>{content.h1}</h1>
            <p className="lead"><Md text={content.heroText} /></p>
            {updated && (
              <p className="page-updated">
                Last updated <time dateTime={updated}>{new Date(updated).toLocaleDateString("en-GB", {
                  day: "numeric", month: "long", year: "numeric", timeZone: "UTC",
                })}</time>
              </p>
            )}
          </section>
        </Container>
        <div className="doc-narrow">
          {content.sections.map((section) => {
            // One clause per section; a body may carry "- " bullet lines
            // under its opening sentence so a long clause stays scannable.
            // sanitizeProse collapses newlines, so match both the raw
            // "\n- " marker and the sanitized " - " form.
            const [leadLine, ...items] = section.body.split(/\n- | - /);
            if (!items.length) {
              return <Section key={section.id} id={section.id} title={section.title} lead={Md({ text: section.body })} />;
            }
            return (
              <Section key={section.id} id={section.id} title={section.title} lead={Md({ text: leadLine })}>
                <ul>
                  {items.map((item, i) => (
                    <li key={i}><Md text={item} /></li>
                  ))}
                </ul>
              </Section>
            );
          })}
        </div>
        <Closing
          id="convert"
          title="Use the tool"
          line="These terms are what you agree to by converting; the converter itself is the fastest way to see what the service does."
          action={
            <a className="btn-primary" href="/">
              Convert a page free
            </a>
          }
        />
      </main>
      <SiteFooter config={config as never} />
    </>
  );
}
