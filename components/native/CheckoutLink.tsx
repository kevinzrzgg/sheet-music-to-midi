"use client";

import { reportCheckoutStarted, reportCtaClick } from "@/lib/events";

// A paid plan's checkout link. The click records "clicked buy" (cta_click) and
// checkout_started, tagged with the paywall moment. The entry offer is named first.
// The pending plan is also stored so Google's callback can open checkout even when
// the return path is only the pricing page (account picker, then hosted checkout).
export function CheckoutLink({ plan, className, children, moment = "page", offer, variant, label, hidden }: { plan: string; className: string; children: React.ReactNode; moment?: string; offer?: string; variant?: string; label?: string; hidden?: boolean }) {
  const offerId = offer ?? (plan === "pro" ? "pro-intro" : plan);
  // The server reads the same refs the measurement kit decorates links with:
  // offer, moment, variant (kit's own names). Variant only when the card
  // really renders in a variant.
  const href = `/api/pay/checkout?plan=${encodeURIComponent(plan)}&offer=${encodeURIComponent(offerId)}&moment=${encodeURIComponent(moment)}${variant ? `&variant=${encodeURIComponent(variant)}` : ""}`;
  return (
    <a
      className={className}
      hidden={hidden || undefined}
      href={href}
      data-shipsite-paywall=""
      data-shipsite-moment={moment}
      data-shipsite-offer={offerId}
      data-shipsite-cta=""
      data-shipsite-checkout={plan}
      data-product={plan}
      {...(variant ? { "data-shipsite-variant": variant } : {})}
      {...(label ? { "aria-label": label } : {})}
      onClick={() => {
        reportCtaClick(moment, offerId, variant);
        reportCheckoutStarted(plan, moment, offerId);
      }}
    >
      {children}
    </a>
  );
}
