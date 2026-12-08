import { Container, Section, Points, Closing } from "@/components/Layout";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { Md } from "./Md";
import Link from "next/link";
import type { NativeRouteProps } from "./registry";
import PlanCycle from "./PlanCycle";

type PlanItem = { title: string; body: string };
type TableRow = { cells: string[]; observedAt?: string };
type SectionShape = {
  id: string;
  title: string;
  body: string;
  items?: PlanItem[];
  table?: { caption?: string; columns: string[]; rows: TableRow[] };
};

function PlanCard({ item, featured }: { item: PlanItem; featured?: boolean }) {
  const [name, ...rest] = item.title.split(" · ");
  return (
    <article className="plan-card" data-featured={featured ? "" : undefined}>
      <h3 className="plan-name">{name}</h3>
      <p className="plan-body">{rest.join(" · ")}</p>
      <p className="plan-body"><Md text={item.body} /></p>
    </article>
  );
}

function planCta(plan: string, _label: string, quiet?: boolean) {
  if (quiet) {
    return (
      <a className="btn-ghost" href="/">
        {_label}
      </a>
    );
  }
  // Free-first launch: nothing to buy today, so the paid card carries no
  // checkout control — the plan stays visible as "Coming soon".
  return (
    <button
      type="button"
      className="btn-primary"
      disabled
      aria-disabled="true"
      data-product={plan}
    >
      Coming soon
    </button>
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
            <PlanCard item={item} featured={!free && which === "monthly" && item.title.includes("Pro")} />
            <div className="plan-cta">
              {free
                ? planCta("", "Convert free", true)
                : planCta(
                    plan,
                    which === "annual"
                      ? "Start yearly"
                      : item.title.includes("Studio")
                        ? "Start Studio — $1 first month"
                        : "Start Pro — $1 first month",
                  )}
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
  const observed = comparison?.table?.rows.find((row) => row.observedAt)?.observedAt;

  return (
    <>
        <Container>
          <section className="page-hero">
            <h1>{content.h1}</h1>
            <p className="lead">{Md({ text: content.heroText })}</p>
          </section>
        </Container>
        <Section id="plans" title={plans?.title}>
          {plans ? (
            <PlanCycle monthly={cycleCards(plans.items ?? [], "monthly")} annual={cycleCards(plans.items ?? [], "annual")} />
          ) : null}
        </Section>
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
            {observed ? (
              <p className="small-note">
                Figures checked <time dateTime={observed}>{observed}</time> against the checkout.
              </p>
            ) : null}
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
        <p className="small-note" id="faq-method">
          Want the details behind accuracy and limits?{" "}
          <Link href="/method/">How sheet music recognition works</Link>.
        </p>
        {trust ? (
          <Closing
            id="start"
            title="Start converting"
            line={Md({ text: trust.body })}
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
      <main id="main"><PricingBody content={content} /></main>
      <SiteFooter config={config as never} />
    </>
  );
}
