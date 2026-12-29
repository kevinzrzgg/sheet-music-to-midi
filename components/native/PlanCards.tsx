"use client";

// The plan cards (Free, Pro, Studio). Pro and Studio carry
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

import { billingLabels as labels } from '@/lib/ui-strings';
const CARD_PRICING: Record<string, Record<Cycle, {plan:string;now:string;old?:string;terms:string;save?:string;cta:string;className:string}>> = labels.cycles;

// The pricing contract sells subscriptions only — no one-off credit pack
// (monetization/1.3 omits the credit pack; the free tier covers occasional use).

function planKeyFor(item: PlanItem): string | null {
  const t = item.title.toLowerCase();
  if (t.includes("studio")) return "studio";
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

function PlanCard({ item, free = false }: { item: PlanItem; free?: boolean }) {
  const [name, ...rest] = item.title.split(" · ");
  const key = planKeyFor(item);
  const [cycle, setCycle] = useState<Cycle>("monthly");
  const isFree = key === null;
  // Pro and Studio carry both billing variants in the markup at all times; the

  const switchable = key === "pro" || key === "studio";
  const variants: Cycle[] = switchable ? ["monthly", "annual"] : ["monthly"];

  return (
    <article
      className="plan-card"
      data-featured={key === "pro" ? "" : undefined}
      data-free={free ? "" : undefined}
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
  const cards = items.filter((item) => ["Free", "Pro", "Studio"].includes(item.title));
  // The paid pair first; Free last and visually weaker (pricing contract §9),
  // so the 2-column grid never leaves an orphan cell.
  const paid = cards.filter((item) => item.title !== "Free");
  const free = cards.find((item) => item.title === "Free");
  return (
    <div className="plans-grid">
      {paid.map((item) => (
        <PlanCard key={item.title} item={{...item,body:item.body.replace(/^\$[\d.]+ (a month|a year, billed yearly|once)\. /, "")}} />
      ))}
      {free ? (
        <PlanCard key={free.title} item={free} free />
      ) : null}
    </div>
  );
}
