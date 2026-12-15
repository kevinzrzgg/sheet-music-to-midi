"use client";

import { reportCheckoutStarted, reportCtaClick } from "@/lib/events";

// A paid plan's checkout link. The click records "clicked buy" (cta_click) and
// checkout_started, tagged with the paywall moment. The entry offer is named first.
// The pending plan is also stored so Google's callback can open checkout even when
// the return path is only the pricing page (account picker, then hosted checkout).
export function CheckoutLink({ plan, className, children, moment = "page", offer, label, hidden }: { plan: string; className: string; children: React.ReactNode; moment?: string; offer?: string; label?: string; hidden?: boolean }) {
  const offerId = offer ?? (plan === "pro" ? "pro-intro" : plan);
  return (
    <a
      className={className}
      hidden={hidden || undefined}
      href={`/api/pay/checkout?plan=${plan}`}
      data-shipsite-paywall=""
      data-shipsite-moment={moment}
      data-shipsite-offer={offerId}
      data-shipsite-cta=""
      data-shipsite-checkout={plan}
      data-product={plan}
      {...(label ? { "aria-label": label } : {})}
      onClick={() => {
        reportCtaClick(moment, offerId, "card");
        reportCheckoutStarted(plan, moment, offerId);
      }}
    >
      {children}
    </a>
  );
}
