"use client";

// The site's funnel-event reporter: one POST to the Worker's event route
// (backend/api.mjs, POST /api/_site/events → shipsite_events). Recorded in
// every environment: each one stores in its own database.
//
// Dedupe: one event per name + props per page load, so a card that re-renders
// reports its moment once.

const sent = new Set<string>();

export function isProductionBuild(): boolean {
  return process.env.NEXT_PUBLIC_BUILD_ENV === "production";
}

export function reportEvent(name: string, props: Record<string, unknown>): void {
  // Stored in every environment (each in that environment's own database), so
  // the preview shows the same funnel the live site records.
  if (typeof window === "undefined") return;
  const key = `${name}:${JSON.stringify(props)}`;
  if (sent.has(key)) return;
  sent.add(key);
  const body = JSON.stringify({ name, props, path: window.location.pathname });
  try {
    if (typeof navigator.sendBeacon === "function") {
      navigator.sendBeacon("/api/_site/events", new Blob([body], { type: "application/json" }));
      return;
    }
  } catch { /* fall through to fetch */ }
  void fetch("/api/_site/events", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body,
    keepalive: true,
  }).catch(() => { /* a lost event is not a broken page */ });
}

/** One paywall_shown per rendered card per page load: {where, reason: "limit"}. */
export function reportPaywallShown(moment: string, offerId: string): void {
  reportEvent("paywall_shown", { where: moment, reason: "limit", offer: offerId });
}

/** Prices shown to the visitor (the pricing page's cards): {where}. */
export function reportPriceView(where: string): void {
  reportEvent("price_view", { where });
}

/** A paid feature ran for the first time after paying: {plan}. */
export function reportFirstPaidUse(plan: string): void {
  if (!plan || plan === "free") return;
  try {
    if (sessionStorage.getItem("smt_first_paid_use") === plan) return;
    sessionStorage.setItem("smt_first_paid_use", plan);
  } catch { /* no storage: report anyway */ }
  reportEvent("first_paid_use", { plan });
}

/** One limit_reached per kind per page load: {kind: "pages" | "batch" | "library"}. */
export type LimitKind = "pages" | "batch" | "library";

export function reportLimitReached(kind: LimitKind): void {
  reportEvent("limit_reached", { kind });
}

const PENDING_KEY = "smt_checkout_pending";

/** Remember which paywall moment sent the visitor to checkout. */
export function markCheckoutStarted(moment: string, offerId: string): void {
  try {
    sessionStorage.setItem(PENDING_KEY, JSON.stringify({ moment, offer: offerId }));
  } catch { /* no storage: no completion attribution */ }
}

/**
 * The checkout's return trip lands on /?upgraded=<tier> (backend/pay.mjs
 * /api/pay/return). When it carries a moment we started, report it once as
 * checkout_completed and clear the marker.
 */
export function reportCheckoutCompleted(): void {
  if (typeof window === "undefined") return;
  const params = new URLSearchParams(window.location.search);
  if (!params.has("upgraded")) return;
  let pending: { moment?: string; offer?: string } | null = null;
  try {
    pending = JSON.parse(sessionStorage.getItem(PENDING_KEY) ?? "null");
    sessionStorage.removeItem(PENDING_KEY);
  } catch { pending = null; }
  const tier = (params.get("upgraded") ?? "").slice(0, 32);
  // The return trip is the proof of a completed checkout; the marker only
  // says which offer the visitor left from.
  reportEvent("checkout_completed", {
    moment: pending?.moment ?? "return",
    offer: pending?.offer ?? tier,
    plan: tier,
  });
}
