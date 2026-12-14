import { ManageSubscription } from "@/components/ManageSubscription";
import { WeeklyResults } from "@/components/WeeklyResults";
import { Container, Section, Points, Closing } from "@/components/Layout";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { Md } from "./Md";
import type { NativeRouteProps } from "./registry";
import PlanCycle from "./PlanCycle";
import { CheckoutLink } from "./CheckoutLink";
import { ResumeCheckout } from "./ResumeCheckout";
import { CheckoutNotice } from "./CheckoutNotice";

type PlanItem = { title: string; body: string };
type TableRow = { cells: string[]; observedAt?: string };
type SectionShape = {
  id: string;
  title: string;
  body: string;
  items?: PlanItem[];
  table?: { caption?: string; columns: string[]; rows: TableRow[] };
};

// Prices as the pricing contract states them; the card shows the big price
// and its billing period, the body lists what the plan includes.
const PLAN_PRICE: Record<string, { now: string; old?: string; terms: string }> = {
  free: { now: "$0", terms: "free forever" },
  pro: { now: "$1", old: "$6", terms: "first month, then $6/month" },
  "pro-annual": { now: "$60/year", terms: "billed yearly ($5/month)" },
  studio: { now: "$15", terms: "per month" },
  "studio-annual": { now: "$150/year", terms: "billed yearly ($12.50/month)" },
};

function PlanCard({ item, plan, featured }: { item: PlanItem; plan: string; featured?: boolean }) {
  const [name, ...rest] = item.title.split(" · ");
  const price = PLAN_PRICE[plan] ?? { now: "", terms: "" };
  return (
    <article className="plan-card" data-featured={featured ? "" : undefined}>
      <h3 className="plan-name">{name}</h3>
      <p className="plan-price" data-shipsite-plan-option="" data-product={plan}>
        {price.now}
        {price.old ? <span className="plan-old">{price.old}</span> : null}
        <span className="plan-terms">{price.terms}</span>
      </p>
      <p className="plan-body">{rest.join(" · ")}</p>
      <p className="plan-body"><Md text={item.body} /></p>
    </article>
  );
}

const ENTRY_LABEL = "Get Pro — $1 first month, then $6/month";

/** Contract prices. The entry offer is Pro's first month; every other button names its own plan. */
const PLAN_LABEL: Record<string, string> = {
  pro: ENTRY_LABEL,
  "pro-annual": "Get Pro yearly — $60/year",
  studio: "Get Studio — $15/month",
  "studio-annual": "Get Studio yearly — $150/year",
};

function planCta(plan: string, label: string, quiet?: boolean) {
  if (quiet) {
    return (
      <a className="btn-ghost" href="/">
        {label}
      </a>
    );
  }
  const entry = plan === "pro";
  // Every paid button leads with the entry offer, then this plan's own contract price.
  const words = entry ? ENTRY_LABEL : `${ENTRY_LABEL}. ${PLAN_LABEL[plan] ?? label}`;
  return (
    <CheckoutLink plan={plan} className={entry ? "btn-primary" : "btn-ghost"} moment="page" offer={entry ? "pro-intro" : plan} label={words}>
      {words}
    </CheckoutLink>
  );
}

function cycleCards(items: PlanItem[], which: "monthly" | "annual") {
  const isYearly = (item: PlanItem) => item.title.toLowerCase().includes("yearly");
  const chosen = items.filter((item) => (which === "annual" ? isYearly(item) : !isYearly(item)));
  return (
    <div className="plans-grid">
      {chosen.map((item) => {
        const isStudio = item.title.toLowerCase().includes("studio");
        const plan = isStudio
          ? which === "annual"
            ? "studio-annual"
            : "studio"
          : which === "annual"
            ? "pro-annual"
            : "pro";
        const free = item.title.includes("Free");
        return (
          <div key={item.title} className="plan-card-wrap">
            <PlanCard
              item={item}
              plan={free ? "free" : plan}
              featured={!free && which === "monthly" && item.title.includes("Pro")}
            />
            <div className="plan-cta">
              {free
                ? planCta("", "Convert free", true)
                : planCta(plan, PLAN_LABEL[plan] ?? ENTRY_LABEL)}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function PricingBody({ content }: { content: NativeRouteProps["content"] }) {
  const byId = new Map(content.sections.map((section) => [section.id, section]));
  const plans = byId.get("plans");
  const comparison = byId.get("comparison");
  const trust = byId.get("trust");
  const rest = content.sections.filter((section) => !["plans", "comparison", "trust"].includes(section.id));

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
            <PlanCycle monthly={cycleCards(plans.items ?? [], "monthly")} annual={cycleCards(plans.items ?? [], "annual")} />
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
          <Section id="faq" title="Questions about plans">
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
            action={planCta("", "Convert free", true)}
          />
        ) : null}
    </>
  );
}

export default function PricingPage({ content, config }: NativeRouteProps) {
  return (
    <>
      <SiteHeader config={config as never} currentPath="/pricing/" />
      <ResumeCheckout />
      <CheckoutNotice />
      <main id="main"><PricingBody content={content} /></main>
      <SiteFooter config={config as never} />
    </>
  );
}
