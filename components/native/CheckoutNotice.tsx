"use client";

import { useEffect, useState } from "react";

const RETRY_PLANS = new Set(["pro", "pro-annual", "studio", "studio-annual"]);

const REASON_TEXT: Record<string, string> = {
  unavailable: "Checkout couldn't open because payments aren't available right now. Please try again shortly.",
  payment_not_connected: "Checkout couldn't open because payments aren't available right now. Please try again shortly.",
  price_missing: "This plan isn't open for sale right now. Please try again shortly or pick another plan.",
  unknown_plan: "That plan isn't available. Please pick a plan below.",
  signin_required: "Please sign in first — checkout opens right after.",
};

// The state behind /pricing/?checkout=<reason> (and optionally &plan=<plan>):
// a failed checkout never bounces silently — the visitor sees why, can retry
// the same plan, and can reach a person if it keeps failing. A cancelled
// hosted checkout states that nothing was charged.
export function CheckoutNotice() {
  const [state, setState] = useState<{ reason: string; plan: string } | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const reason = params.get("checkout");
    if (!reason) return;
    const plan = params.get("plan") ?? "";
    setState({ reason, plan: RETRY_PLANS.has(plan) ? plan : "" });
  }, []);

  if (!state) return null;

  const cancelled = state.reason === "cancelled";
  const retryHref = state.plan ? `/api/pay/checkout?plan=${state.plan}` : "";
  return (
    <div className="ss-container" role="region" aria-label="Checkout status">
      <div className="recovery-banner">
        <p>
          {cancelled
            ? "Checkout was cancelled — nothing was charged."
            : REASON_TEXT[state.reason] ?? "We couldn't open checkout just now. Please try again."}
        </p>
        {!cancelled && retryHref ? (
          <a className="manage-link" href={retryHref} data-shipsite-checkout={state.plan}>Try again</a>
        ) : null}
        {!cancelled ? (
          <a className="manage-link" href="/contact/">Contact us</a>
        ) : null}
      </div>
    </div>
  );
}
