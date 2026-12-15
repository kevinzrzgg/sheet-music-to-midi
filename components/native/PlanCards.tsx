"use client";

// The four plan cards (Free, Pro, Studio, Credit pack). Pro and Studio carry
// their own Monthly | Annual switch in the card's top-right corner: toggling
// swaps which of that card's two rendered variants is visible (backend/pay.mjs
// PLANS — pro ↔ pro-annual, studio ↔ studio-annual); both variants stay in the
// markup, so annual is reachable only through the card's switch.
import { useEffect, useState } from "react";
import { Md } from "./Md";
import { CheckoutLink } from "./CheckoutLink";
import { reportPriceView } from "@/lib/events";

export type PlanItem = { title: string; body: string };
type Cycle = "monthly" | "annual";

// Contract prices, exactly as the pricing contract states them: the entry
// offer ($1 first month) leads the monthly Pro card; the annual terms carry
// the yearly total and its monthly equivalent.
const CARD_PRICING: Record<string, Record<Cycle, { plan: string; now: string; old?: string; terms: string; cta?: string; className: string }>> = {
  pro: {
    monthly: { plan: "pro", now: "$1", old: "$6", terms: "first month, then $6/month", cta: "Get Pro — $1 first month, then $6/month", className: "btn-primary" },
    annual: { plan: "pro-annual", now: "$60/year", terms: "billed yearly ($5/mo) — 2 months free", cta: "Get Pro yearly — $60/year", className: "btn-ghost" },
  },
  studio: {
    monthly: { plan: "studio", now: "$15", terms: "per month", cta: "Get Studio — $15/month", className: "btn-ghost" },
    annual: { plan: "studio-annual", now: "$150/year", terms: "billed yearly ($12.50/mo) — 2 months free", cta: "Get Studio yearly — $150/year", className: "btn-ghost" },
  },
  // The credit pack is displayed in the owner's four-card grid, but the pricing
  // contract omits it from selling (decisions: credit_pack omitted, tier_ids [],
  // ladder one_off_tier_ids []) — no checkout terms and no checkout anchor.
  "credit-pack": {
    monthly: { plan: "credit-pack", now: "$9", terms: "one-time", className: "btn-ghost" },
    annual: { plan: "credit-pack", now: "$9", terms: "one-time", className: "btn-ghost" },
  },
};

function planKeyFor(item: PlanItem): string | null {
  const t = item.title.toLowerCase();
  if (t.includes("studio")) return "studio";
  if (t.includes("credit")) return "credit-pack";
  if (t.includes("pro")) return "pro";
  return null; // Free
}

function CycleSwitch({ value, onChange, planName }: { value: Cycle; onChange: (next: Cycle) => void; planName: string }) {
  return (
    <div className="plan-cycle" role="group" aria-label={`${planName} billing cycle`}>
      <button
        type="button"
        className="plan-cycle-btn"
        aria-pressed={value === "monthly"}
        onClick={() => onChange("monthly")}
      >
        Monthly
      </button>
      <button
        type="button"
        className="plan-cycle-btn"
        aria-pressed={value === "annual"}
        onClick={() => onChange("annual")}
      >
        Annual
      </button>
    </div>
  );
}

function PlanCard({ item }: { item: PlanItem }) {
  const [name, ...rest] = item.title.split(" · ");
  const key = planKeyFor(item);
  const [cycle, setCycle] = useState<Cycle>("monthly");
  const isFree = key === null;
  // Pro and Studio carry both billing variants in the markup at all times; the
  // card's switch only hides the one that is not selected, so every variant's
  // price paragraph and checkout link stays in the served HTML. Free and the
  // credit pack have a single variant and render exactly as before.
  const switchable = key === "pro" || key === "studio";
  const variants: Cycle[] = switchable ? ["monthly", "annual"] : ["monthly"];

  return (
    <article className="plan-card" data-featured={key === "pro" ? "" : undefined}>
      <div className="plan-head">
        <h3 className="plan-name">{name}</h3>
        {switchable ? (
          <CycleSwitch value={cycle} onChange={setCycle} planName={name} />
        ) : null}
      </div>
      {isFree ? (
        <p className="plan-price" data-shipsite-plan-option="" data-product="free">
          $0
          <span className="plan-terms">free forever</span>
        </p>
      ) : (
        variants.map((variant) => {
          const price = CARD_PRICING[key as string][variant];
          return (
            <p
              key={price.plan}
              className="plan-price plan-variant"
              hidden={switchable && cycle !== variant ? true : undefined}
              data-shipsite-plan-option=""
              data-product={price.plan}
            >
              {price.now}
              {price.old ? <span className="plan-old">{price.old}</span> : null}
              <span className="plan-terms">{price.terms}</span>
            </p>
          );
        })
      )}
      {rest.length ? <p className="plan-body">{rest.join(" · ")}</p> : null}
      <p className="plan-body"><Md text={item.body} /></p>
      <div className="plan-cta">
        {isFree ? (
          <a className="btn-ghost" href="/">Convert free</a>
        ) : key === "credit-pack" ? (
          // Display-only card: no checkout control for an unsold plan.
          null
        ) : (
          variants.map((variant) => {
            const price = CARD_PRICING[key as string][variant];
            return (
              <CheckoutLink
                key={price.plan}
                plan={price.plan}
                className={price.className}
                moment="page"
                offer={price.plan === "pro" ? "pro-intro" : price.plan}
                hidden={switchable && cycle !== variant}
              >
                {price.cta}
              </CheckoutLink>
            );
          })
        )}
      </div>
    </article>
  );
}

export default function PlanCards({ items }: { items: PlanItem[] }) {
  // The plans are on screen with their prices: one price_view for the page.
  useEffect(() => {
    reportPriceView("pricing");
  }, []);
  return (
    <div className="plans-grid">
      {items.map((item) => (
        <PlanCard key={item.title} item={item} />
      ))}
    </div>
  );
}
