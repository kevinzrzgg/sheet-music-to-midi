"use client";

// The site's funnel-event reporter: one POST to the Worker's event route
// (backend/api.mjs, POST /api/_site/events → shipsite_events). Recorded in
// every environment: each one stores in its own database.
//
// Dedupe per page load only for the moments (paywall_shown, limit_reached), so
// a card that re-renders reports once. The actions (tool_start, result,
// cta_click, checkout_started) are counted every time: a visitor may convert
// and click several times.

const DEDUPED = new Set(["paywall_shown", "limit_reached"]);
const sent = new Set<string>();

export function isProductionBuild(): boolean {
  return process.env.NEXT_PUBLIC_BUILD_ENV === "production";
}

export function reportEvent(name: string, props: Record<string, unknown>): void {
  // Stored in every environment (each in that environment's own database), so
  // the preview shows the same funnel the live site records.
  if (typeof window === "undefined") return;
  if (DEDUPED.has(name)) {
    const key = `${name}:${JSON.stringify(props)}`;
    if (sent.has(key)) return;
    sent.add(key);
  }
  // The analytics the page loads (production only): Clarity's recordings are
  // filtered in Studio by these custom events and by the funnel step.
  if (isProductionBuild()) {
    window.clarity?.("event", name);
    window.clarity?.("set", "funnel_step", name);
    if (window.gtag) window.gtag("event", name, props);
    window.plausible?.(name, props);
  }
  const body = JSON.stringify({ name, props, path: window.location.pathname });
  try {
    if (typeof navigator.sendBeacon === "function") {
      // A CORS-safelisted type: a JSON blob makes the browser preflight the beacon
      // and Chrome drops it on a click that starts a download or a navigation.
      // The Worker reads the body as JSON whatever the content type says.
      const queued = navigator.sendBeacon("/api/_site/events", new Blob([body], { type: "text/plain;charset=UTF-8" }));
      if (queued) return;
    }
  } catch { /* fall through to fetch */ }
  void fetch("/api/_site/events", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body,
    keepalive: true,
  }).catch(() => { /* a lost event is not a broken page */ });
}

/** One paywall_shown per rendered card per page load: tagged {moment, offer_id} like the measurement kit reports, plus the site's older {where, offer, reason?}; reason is "limit" when a free limit raised the card. */
export function reportPaywallShown(moment: string, offerId: string, reason: "limit" | null = null, where?: string): void {
  reportEvent("paywall_shown", {
    where: where ?? moment,
    moment,
    offer: offerId,
    offer_id: offerId,
    ...(reason ? { reason } : {}),
  });
}

/**
 * A page view, once per page load. The first one of a tab carries
 * entrance: true, which is the "visit" the site's funnel counts.
 */
export function reportPageView(): void {
  const KEY = "smt_entrance_seen";
  let entrance = false;
  try {
    if (!sessionStorage.getItem(KEY)) {
      entrance = true;
      sessionStorage.setItem(KEY, "1");
    }
  } catch {
    entrance = true; // no storage: count every load as an entrance
  }
  reportEvent("page_view", { entrance });
}

// One id and one start time per tool run, shared by task_start and task_complete.
let attemptSeq = 0;
let attempt = { id: "", startedAt: 0 };

/** A click on the tool's convert button, before the conversion begins. */
export function reportToolStart(inputType?: string): void {
  attemptSeq += 1;
  attempt = { id: `a${Date.now().toString(36)}-${attemptSeq}`, startedAt: Date.now() };
  reportEvent("tool_start", {});
  reportEvent("task_start", { attempt_id: attempt.id, ...(inputType ? { input_type: inputType } : {}) });
}

/** A conversion finished and shows its result: {ok: true}. */
export function reportResult(): void {
  reportEvent("result", { ok: true });
  reportEvent("task_complete", {
    attempt_id: attempt.id,
    ok: true,
    duration_ms: attempt.startedAt ? Date.now() - attempt.startedAt : undefined,
    engine: "browser-omr",
  });
}

/** A download of a finished conversion: {format: "midi" | "musicxml"}. */
export function reportExport(format: "midi" | "musicxml"): void {
  reportEvent("export", { format, attempt_id: attempt.id });
}

/** A click on a paywall or result-offer buy button: tagged {moment, offer_id} plus the older {offer}; variant only when the card really renders in a variant. */
export function reportCtaClick(moment: string, offer: string, variant: string | null | undefined): void {
  reportEvent("cta_click", { moment, offer, offer_id: offer, ...(variant ? { variant } : {}) });
}

/** A click on a buy button that opens /api/pay/checkout: tagged {plan, moment, offer_id} plus the older {offer}; also the marker the return trip reads. */
export function reportCheckoutStarted(plan: string, moment: string, offer: string): void {
  reportEvent("checkout_started", { plan, moment, offer, offer_id: offer });
  reportEvent("checkout", { plan, moment, offer, offer_id: offer });
  markCheckoutStarted(moment, offer);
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
  reportEvent("limit_reached", { kind, where: kind });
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
  // The return trip's marker: our Worker's /?upgraded=<tier>, or a plain
  // hosted-page return (?session_id=, ?success=true) when that was lost.
  const returned =
    params.has("upgraded") ||
    (params.has("session_id") && params.get("session_id") !== "") ||
    params.get("success") === "true";
  if (!returned) return;
  let pending: { moment?: string; offer?: string } | null = null;
  try {
    pending = JSON.parse(sessionStorage.getItem(PENDING_KEY) ?? "null");
    sessionStorage.removeItem(PENDING_KEY);
  } catch { pending = null; }
  const tier = (params.get("upgraded") ?? "").slice(0, 32);
  // The return trip is the proof of a completed checkout; the marker only
  // says which offer the visitor left from.
  // source "page" tells this row from the Worker's own (/api/pay/return,
  // source "return"), so the two stores can be told apart when counting.
  reportEvent("checkout_completed", {
    moment: pending?.moment ?? "return",
    offer: pending?.offer ?? tier,
    plan: tier || undefined,
    session_id: (params.get("session_id") ?? "").slice(0, 128) || undefined,
    source: "page",
  });
}
