"use client";

// A paid plan's checkout link: reports the funnel events (cta_click,
// checkout_started) from the site, then follows the Worker's checkout route.
import { reportCtaClick, reportCheckoutStarted } from "@/lib/events";

export function CheckoutLink({ plan, className, children }: { plan: string; className: string; children: React.ReactNode }) {
  return (
    <a
      className={className}
      href={`/api/pay/checkout?plan=${plan}`}
      data-shipsite-checkout={plan}
      data-product={plan}
      onClick={() => {
        reportCtaClick("pricing", plan, "card");
        reportCheckoutStarted(plan, "pricing", plan);
      }}
    >
      {children}
    </a>
  );
}
