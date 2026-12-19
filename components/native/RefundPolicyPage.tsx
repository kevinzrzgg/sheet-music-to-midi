import { Container, Section } from "@/components/Layout";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import type { NativeRouteProps } from "./registry";

type SectionShape = { id: string; title: string; body: string };

type RefundContent = {
  h1?: string;
  heroText?: string;
  sections?: SectionShape[];
};

/** /refund-policy/ — the policy the copy states, in its own order: the hero's
 * short version, then each clause as prose with its live links (the pricing
 * page, the contact form). The copy carries no closing action: the refund
 * clause already links to the contact form, where a refund request goes. */
export default function RefundPolicyPage({ content, config }: NativeRouteProps) {
  const page = content as unknown as RefundContent;
  const sections = page.sections ?? [];
  return (
    <>
      <SiteHeader config={config} currentPath="/refund-policy/" />
      <main id="main">
        <Container>
          <section className="page-hero">
            <h1>{page.h1}</h1>
            <p className="lead">{page.heroText}</p>
          </section>
        </Container>
        {sections.map((section) => (
          <Section key={section.id} id={section.id} title={section.title} lead={section.body} />
        ))}
      </main>
      <SiteFooter config={config} />
    </>
  );
}
