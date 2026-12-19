import { ManageSubscription } from "@/components/ManageSubscription";
import { WeeklyResults } from "@/components/WeeklyResults";
import { Container, Section, Points, Closing, Faq } from "@/components/Layout";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { Md } from "./Md";
import type { NativeRouteProps } from "./registry";
import PlanCards from "./PlanCards";
import { ResumeCheckout } from "./ResumeCheckout";
import { CheckoutNotice } from "./CheckoutNotice";

type PlanItem = { title: string; body: string };
type TableRow = { cells: string[]; observedAt?: string };

// The free plan's quiet way in: a link back to the tool, not a checkout.
function freeCta() {
  return (
    <a className="btn-ghost" href="/">
      Convert free
    </a>
  );
}

function PricingBody({ content }: { content: NativeRouteProps["content"] }) {
  const byId = new Map(content.sections.map((section) => [section.id, section]));
  const plans = byId.get("plans");
  const comparison = byId.get("comparison");
  const trust = byId.get("trust");
  const faqSection = byId.get("faq");
  const rest = content.sections.filter((section) => !["plans", "comparison", "trust", "faq"].includes(section.id));

  return (
    <>
        <ResumeCheckout />
        <Container>
          <section className="page-hero">
            <h1>{content.h1}</h1>
            <p className="lead">{Md({ text: content.heroText })}</p>
          </section>
        </Container>
        <Section id="plans" className="ss-plans" title={plans?.title}>
          {plans ? (
            <PlanCards items={plans.items ?? []} />
          ) : null}
          <p className="offer-note">
            Cancel anytime; your plan runs to the end of the period you paid for. Charges made in error, duplicate charges and charges after a cancellation are refunded; other requests are decided case by case through the contact form. See the{" "}
            <a href="/refund-policy/">refund policy</a>.
          </p>
          <WeeklyResults />
        </Section>
        <ManageSubscription />
        {comparison ? (
          <Section id={comparison.id} title={comparison.title} lead={Md({ text: comparison.body ?? "" })} band>
            <div className="table-scroll">
              <table className="price-table">
                {comparison.table?.caption ? <caption>{comparison.table.caption}</caption> : null}
                <thead>
                  <tr>
                    <th scope="col">What changes</th>
                    {comparison.table?.columns.map((column) => (
                      <th key={column} scope="col">{column}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {comparison.table?.rows.map((row) => (
                    <tr key={row.cells[0]}>
                      <th scope="row">{row.cells[0]}</th>
                      {(comparison.table?.columns ?? []).map((column, index) => (
                        <td key={column}>{row.cells[index + 1] ?? "—"}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Section>
        ) : null}
        {rest.map((section) => (
          <Section key={section.id} id={section.id} title={section.title} lead={Md({ text: section.body ?? "" })}>
            {section.items?.length ? <Points items={section.items.map((item, index) => ({ title: item.title, text: Md({ text: item.body }), key: `p${index}` }))} /> : null}
          </Section>
        ))}
        {content.faq?.length ? (
          <Section
            id="faq"
            title={faqSection?.title ?? "Questions about plans"}
            lead={faqSection?.body ? Md({ text: faqSection.body }) : undefined}
            aside={
              <table>
                <thead>
                  <tr>
                    <th scope="col">Plan</th>
                    <th scope="col">Monthly</th>
                    <th scope="col">Annual</th>
                  </tr>
                </thead>
                <tbody>
                  <tr><td>Pro</td><td>$5/mo</td><td>$49/yr ($4.08/mo equivalent)</td></tr>
                  <tr><td>Studio</td><td>$12/mo</td><td>$119/yr ($9.92/mo equivalent)</td></tr>
                </tbody>
              </table>
            }
          >
            <Faq items={content.faq.map((item) => ({ key: item.question, question: item.question, answer: item.answer }))} />
          </Section>
        ) : null}
        {trust ? (
          <Section id={trust.id} title={trust.title} band>
            {trust.items?.length ? (
              <Points items={trust.items.map((item, index) => ({ title: item.title, text: Md({ text: item.body }), key: `t${index}` }))} />
            ) : (
              // Each fact once, as its own point; the closing no longer repeats it.
              <Points
                items={String(trust.body ?? "")
                  .split(" · ")
                  .map((part, index) => /\]\(/.test(part)
                    ? { text: Md({ text: part }), key: `t${index}` }
                    : { title: part, key: `t${index}` })}
              />
            )}
          </Section>
        ) : null}
        {trust ? (
          <Closing
            id="start"
            title="Start converting"
            action={freeCta()}
          />
        ) : null}
    </>
  );
}

export default function PricingPage({ content, config, route }: NativeRouteProps) {
  const iso = route?.lastModified;
  const parsed = iso ? new Date(iso) : null;
  const updated = iso && parsed && !Number.isNaN(parsed.getTime())
    ? {
        dateTime: iso.slice(0, 10),
        label: parsed.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }),
      }
    : null;
  return (
    <>
      <SiteHeader config={config as never} currentPath="/pricing/" />
      <ResumeCheckout />
      <CheckoutNotice />
      <main id="main">
        <PricingBody content={content} />
        {updated ? (
          <p className="page-updated">
            Last updated <time dateTime={updated.dateTime}>{updated.label}</time>
          </p>
        ) : null}
      </main>
      <SiteFooter config={config as never} />
    </>
  );
}
