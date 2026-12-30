"use client";

// The plan cards (Free, Pro, Studio, Credit pack), as the owner asked: four
// fixed tiers. Pro and Studio carry their own Monthly | Annual switch in the
// card's top-right corner: toggling swaps which of that card's two rendered
// variants is visible (backend/pay.mjs PLANS — pro ↔ pro-annual, studio ↔
// studio-annual); both variants stay in the markup. Credit pack is a one-off
// purchase (25 cloud pages), so it has no switch. Prices come from
// lib/ui-strings (billingLabels.cycles / pack), which state the contract once.
import { useEffect, useState } from "react";
import { Md } from "./Md";
import { CheckoutLink } from "./CheckoutLink";
import { reportPriceView } from "@/lib/events";

export type PlanItem = { title: string; body: string };
type Cycle = "monthly" | "annual";

import { billingLabels as labels } from '@/lib/ui-strings';
const CARD_PRICING: Record<string, Record<Cycle, {plan:string;now:string;old?:string;terms:string;save?:string;cta:string;className:string}>> = labels.cycles;
const PACK = labels.pack;

function planKeyFor(item: PlanItem): "studio" | "pro" | "free" | "credit-pack" {
  const t = item.title.toLowerCase();
  if (t.includes("studio")) return "studio";
  if (t.includes("pro")) return "pro";
  if (t.includes("credit")) return "credit-pack";
  return "free";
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
  const isFree = key === "free";
  const isPack = key === "credit-pack";
  const switchable = key === "pro" || key === "studio";
  const variants: Cycle[] = switchable ? ["monthly", "annual"] : ["monthly"];

  return (
    <article
      className="plan-card"
      data-featured={key === "pro" ? "" : undefined}
      data-free={isFree ? "" : undefined}
      data-pack={isPack ? "" : undefined}
      data-shipsite-plan-card={key}
    >
      <div className="plan-head">
        <h3 className="plan-name">{name}</h3>
        {switchable ? (
          <CycleSwitch value={cycle} onChange={setCycle} planName={name} />
        ) : null}
      </div>
      {isFree ? (
        <p className="plan-price" data-shipsite-plan-option="" data-product="free">
          $0
          <span className="plan-terms">free, no account</span>
        </p>
      ) : isPack ? (
        <p className="plan-price" data-shipsite-plan-option="" data-product={PACK.plan}>
          {PACK.now}
          <span className="plan-terms">{PACK.terms}</span>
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
              {price.old ? <span className="plan-old">{price.old}</span> : null}
              {price.now}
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
        ) : isPack ? (
          <CheckoutLink plan={PACK.plan} className="btn-primary" moment="page" offer={PACK.plan}>
            {PACK.cta}
          </CheckoutLink>
        ) : (
          variants.map((variant) => {
            const price = CARD_PRICING[key as string][variant];
            return (
              <span key={price.plan} className="plan-cta-slot" hidden={switchable && cycle !== variant}>
                <CheckoutLink
                  plan={price.plan}
                  className={price.className}
                  moment="page"
                  offer={price.plan}
                >
                  {price.cta}
                </CheckoutLink>
                {price.save ? <span className="plan-save">{price.save}</span> : null}
              </span>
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
  const order = ["pro", "studio", "credit-pack", "free"];
  const cards = items
    .filter((item) => ["Free", "Pro", "Studio"].includes(item.title) || /credit/i.test(item.title))
    // Paid cards first; Free last and visually weaker (pricing contract §9).
    .sort((a, b) => order.indexOf(planKeyFor(a)) - order.indexOf(planKeyFor(b)));
  return (
    <div className="plans-grid">
      {cards.map((item) => (
        <PlanCard key={item.title} item={{...item,body:item.body.replace(/^\$[\d.]+ (a month|a year|once)[^.]*\. /, "")}} />
      ))}
    </div>
  );
}
