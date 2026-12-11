"use client";

import { reportCheckoutStarted, reportCtaClick } from "@/lib/events";

// A paid plan's checkout link. The measurement kit is not in this tree, so the
// click itself records "clicked buy" (cta_click) and checkout_started, tagged
// with the paywall moment. The entry offer is always named first.
export function CheckoutLink({ plan, className, children, moment = "page", offer, label }: { plan: string; className: string; children: React.ReactNode; moment?: string; offer?: string; label?: string }) {
  const offerId = offer ?? (plan === "pro" ? "pro-intro" : plan);
  return (
    <form method="POST" action={`/api/pay/checkout?plan=${plan}`} className="checkout-form">
      <button
        type="submit"
        className={className}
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
      </button>
    </form>
  );
}
