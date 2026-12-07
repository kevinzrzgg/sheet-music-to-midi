import { Container, Section, Closing } from "@/components/Layout";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { Md } from "./Md";
import type { NativeRouteProps } from "./registry";

type SectionShape = { id: string; title: string; body: string };

/** The refund policy: the questions a worried subscriber asks, numbered plainly. */
export default function RefundPolicyPage({
  content,
  config,
}: NativeRouteProps) {
  const last = content.sections[content.sections.length - 1];
  return (
    <>
      <SiteHeader config={config as never} currentPath="/refund-policy/" />
      <main id="main">
        <Container>
          <section className="page-hero">
            <h1>{content.h1}</h1>
            <p className="lead"><Md text={content.heroText} /></p>
          </section>
        </Container>
        {content.sections.map((section, index) => (
          <Section
            key={section.id}
            id={section.id}
            title={
              <>
                <span className="step-num">{index + 1}. </span>
                {section.title}
              </>
            }
            lead={Md({ text: section.body })}
            band={index % 2 === 1}
          />
        ))}
        <Closing
          id="ask"
          title="Ask for a refund"
          line="A refund request takes one message through the contact form — the receipt number makes it faster."
          action={
            <a className="btn-primary" href="/contact/">
              Contact us
            </a>
          }
        />
      </main>
      <SiteFooter config={config as never} />
    </>
  );
}
