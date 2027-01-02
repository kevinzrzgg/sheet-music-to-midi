// Sheet Music to MIDI — the plan's tiers and Waffo payment routes.
// Contract: .shipsite/plan/backend-contract.md. Keys and price ids are picked
// by the environment ([env.preview] test, [env.production] live), never by
// which keys happen to be present.
import { json, err, getCookie, buyerCookie, buyerSetCookie, sessionUser, monthPeriod, resetsAt, storeEvent } from "./util.mjs";
import { WaffoPancake, verifyWebhook } from "@waffo/pancake-ts";

export const PLANS = {
  free: {
    id: "free", tier: "free", name: "Free", price_usd: 0, period: "month",
    pages_limit: 3, max_pdf_pages_per_file: 1, batch_max: 1, library_autosave: false,
    priority_support: false, midi_download: true, musicxml_download: true,
  },
  pro: {
    id: "pro", tier: "pro", name: "Pro", price_usd: 9, period: "month",
    // First month $3 (owner-set intro, 2026-12-30): Waffo's 3.9% + $0.50 fee on
    // $3 leaves $2.38 against ~$1.50 of cloud recognition for 50 pages, so the
    // month does not sell at a loss. Renewals bill full price: the coupon is
    // duration once. Every surface shows the same $3 first month, then $9.
    intro_price_usd: 3,
    pages_limit: 50, max_pdf_pages_per_file: 10, batch_max: 1, library_autosave: true,
    priority_support: false, midi_download: true, musicxml_download: true,
  },
  "pro-annual": {
    id: "pro-annual", tier: "pro", name: "Pro annual", price_usd: 90, period: "year",
    pages_limit: 50, max_pdf_pages_per_file: 10, batch_max: 1, library_autosave: true,
    priority_support: false, midi_download: true, musicxml_download: true,
  },
  studio: {
    id: "studio", tier: "studio", name: "Studio", price_usd: 19, period: "month",
    pages_limit: 200, max_pdf_pages_per_file: 30, batch_max: 1, library_autosave: true,
    priority_support: true, midi_download: true, musicxml_download: true, commercial_license: true,
  },
  "studio-annual": {
    id: "studio-annual", tier: "studio", name: "Studio annual", price_usd: 190, period: "year",
    pages_limit: 200, max_pdf_pages_per_file: 30, batch_max: 1, library_autosave: true,
    priority_support: true, midi_download: true, musicxml_download: true, commercial_license: true,
  },
  // One-time page pack (owner decision B4, 2026-12-30): $6 buys 25 cloud pages
  // once — no subscription, no renewal. grantPlanRow routes a one_time plan
  // into pack_grants; the checkout verifies it against Waffo's onetimeOrders.
  "credit-pack": {
    id: "credit-pack", tier: "credit-pack", name: "Credit pack", price_usd: 6, period: "once",
    one_time: true, pages_limit: 25, max_pdf_pages_per_file: 10, batch_max: 1,
    library_autosave: true, priority_support: false, midi_download: true, musicxml_download: true,
  },
};

const PRICE_VAR = {
  pro: "WAFFO_PRICE_PRO",
  "pro-annual": "WAFFO_PRICE_PRO_ANNUAL",
  studio: "WAFFO_PRICE_STUDIO",
  "studio-annual": "WAFFO_PRICE_STUDIO_ANNUAL",
  // One-time page pack: grantPlanRow routes a one_time plan into pack_grants
  // and the checkout verifies it against Waffo's onetimeOrders.
  "credit-pack": "WAFFO_PRICE_CREDIT_PACK",
};

// Waffo: one merchant id for both modes, one private key per mode. The
// preview charges test buyers with PAYMENT_TEST_PRIVATE_KEY, production
// charges real buyers with PAYMENT_PRIVATE_KEY — picked by the environment,
// never by which keys happen to be present.
export function payCredentials(env) {
  const preview = env.SHIPSITE_ENVIRONMENT === "preview";
  const merchant = preview ? (env.PAYMENT_TEST_MERCHANT_ID ?? env.PAYMENT_MERCHANT_ID ?? "") : (env.PAYMENT_MERCHANT_ID ?? "");
  const pem = preview ? (env.PAYMENT_TEST_PRIVATE_KEY ?? "") : (env.PAYMENT_PRIVATE_KEY ?? "");
  const ready = Boolean(merchant && pem.includes("PRIVATE KEY"));
  return { merchant, pem, ready, mode: preview ? "test" : "live" };
}

export function payState(env) {
  const creds = payCredentials(env);
  // Public catalog: the tier → product id checkout charges with, read from the
  // environment the Worker runs in — no secret values here.
  const products = {};
  for (const [planId, varName] of Object.entries(PRICE_VAR)) {
    const id = env[varName] ?? "";
    if (id) products[planId] = id;
  }
  return { keysBound: creds.ready, mode: creds.mode, project: env.SHIPSITE_PROJECT_ID ?? "", products, provider: "waffo", livemode: creds.mode === "live" };
}

/** Safe checkout_error reason codes. Never a raw provider message, URL or secret. */
export function checkoutErrorReason(reason, detail = "") {
  const text = `${reason ?? ""} ${detail ?? ""}`.toLowerCase();
  if (/merchant.?not.?approved|store.?not.?approved|account.?not.?approved/.test(text)) return "merchant_not_approved";
  if (/promo|promotion|coupon/.test(text)) return "promotion_failed";
  if (reason === "price_missing") return "price_missing";
  if (reason === "signin_required") return "signin_required";
  if (reason === "unknown_plan") return "unknown_plan";
  return "checkout_unavailable";
}

export function isCheckoutProbe(request) {
  return request?.headers?.get("x-shipsite-probe") != null || request?.headers?.get("x-shipsite-qa-visit") != null;
}

/** Trusted-server checkout_error only. Browser writes are rejected by the events route. */
export async function recordCheckoutError(db, request, env, fields) {
  if (isCheckoutProbe(request)) return false;
  const state = payState(env);
  return storeEvent(db, request, "checkout_error", {
    provider: "waffo",
    mode: state.mode,
    site_version_id: env?.SHIPSITE_EVENT_VERSION ?? "",
    plan: fields.plan ?? "",
    reason: checkoutErrorReason(fields.reason, fields.detail),
    source: fields.source ?? "pay_checkout",
  });
}

// One merchant id for both modes; the private key differs by environment
// (preview charges test buyers, production charges real ones — picked by the
// environment, never by which keys happen to be present).
// Offline checkout harness only: a mock provider injected here replaces the
// real Waffo client so the mapping tests capture their requests with no
// network. Nothing in the Worker ever sets it.
let waffoClientForTests = null;
export function setWaffoClientForTests(client) {
  waffoClientForTests = client;
}

function waffoClient(env) {
  if (waffoClientForTests) return waffoClientForTests;
  const creds = payCredentials(env);
  if (!creds.ready) return null;
  return new WaffoPancake({
    merchantId: creds.merchant,
    privateKey: creds.pem,
    // No `environment` here: the gateway derives test/prod from the API key,
    // and a forced X-Environment on a live-store request misroutes hosted
    // checkout to the sandbox host. Webhook verification passes its own
    // explicit environment for the per-environment public keys.
  });
}

// The stable merchant-side identity every Waffo object for this account keys
// on: checkout sessions, portal links and webhook grants. A guest buyer has no
// account: their identity is the smt_buyer cookie (g_…), minted at checkout.
export function buyerIdentityOf(user) {
  return user?.id ? `u_${user.id}` : null;
}

async function resolveCustomerId(db, request, user) {
  if (user?.id) return buyerIdentityOf(user);
  const buyer = buyerCookie(request);
  if (buyer) return buyer;
  return null;
}

// Server-side verification: the paid state of the order a hosted checkout
// created, read from Waffo's own record by the merchant external reference.
// A redirect or a client message is never trusted on its own.
const PAID_STATUS = { subscription: "active", onetime: "completed" };

async function orderVerificationFor(env, orderRef) {
  const client = waffoClient(env);
  if (!client || !orderRef) return null;
  const fields = "id status orderMerchantExternalId merchantProvidedBuyerIdentity buyerEmail metadata";
  for (const root of ["subscriptionOrders", "onetimeOrders"]) {
    try {
      const res = await client.graphql.query({
        query: `query($s: String!, $ref: String!) { ${root}(storeId: $s, limit: 5, filter: { orderMerchantExternalId: { eq: $ref } }) { ${fields} } }`,
        variables: { s: env.WAFFO_STORE_ID, ref: orderRef },
      });
      const list = res?.data?.[root] ?? res?.[root];
      const order = Array.isArray(list) ? list[0] : null;
      if (order) return { kind: root === "onetimeOrders" ? "onetime" : "subscription", order };
    } catch {
      // A verification lookup that cannot run must not block the flow; the
      // signed webhook remains the source of the grant.
    }
  }
  return null;
}

function orderIsPaid(verification) {
  return Boolean(verification && verification.order?.status === PAID_STATUS[verification.kind]);
}

// The entitlement write, shared by the signed webhook and the return /
// read-back verification. A subscription upserts the account tier; a page
// pack never touches an active subscription — its pages land in pack_grants,
// idempotent on the store order, and the account's tier only falls back to
// the most recent pack tier while no subscription is active.
async function grantPlanRow(db, userId, plan, identity, orderRef = null) {
  const now = new Date().toISOString();
  if (plan.one_time) {
    await db
      .prepare(
        `INSERT INTO pack_grants (user_id, pack_tier, pages, order_ref, granted_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(order_ref) DO NOTHING`
      )
      .bind(userId, plan.tier, plan.pages_limit, orderRef ?? crypto.randomUUID(), now)
      .run();
  }
  await db
    .prepare(
      `INSERT INTO shipsite_plans (user_id, tier, status, stripe_customer_id, updated_at)
       VALUES (?, ?, 'active', ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET
         tier = CASE WHEN shipsite_plans.status = 'active'
                       AND shipsite_plans.tier IN ('pro', 'pro-annual', 'studio', 'studio-annual')
               THEN shipsite_plans.tier ELSE excluded.tier END,
         status = 'active',
         stripe_customer_id = COALESCE(excluded.stripe_customer_id, shipsite_plans.stripe_customer_id),
         updated_at = excluded.updated_at`
    )
    .bind(userId, plan.tier, identity ?? "", now)
    .run();
}

async function markSessionGranted(db, sessionId) {
  await db
    .prepare(`UPDATE checkout_sessions SET status = 'granted', granted_at = ? WHERE session_id = ? AND status = 'pending'`)
    .bind(new Date().toISOString(), sessionId)
    .run();
}

// The tier a caller holds: their account's active shipsite_plans row, else the
// plan a past checkout granted to the buyer cookie's payment-provider customer.
// What a plan allows, from the same numbers the Worker enforces. A page pack
// is one-time: its pages carry no monthly period, so it reads pages_total
// while subscriptions read pages_per_month.
export function limitsFor(plan) {
  const monthly = PLANS[plan.id.replace(/-annual$/, "")] ?? null;
  const annualSavingsUsd =
    monthly && plan.period === "year" ? monthly.price_usd * 12 - plan.price_usd : null;
  return {
    pages_per_month: plan.one_time ? null : plan.pages_limit,
    pages_total: plan.one_time ? plan.pages_limit : null,
    max_pdf_pages_per_file: plan.max_pdf_pages_per_file ?? 1,
    files_per_batch: plan.batch_max ?? 1,
    batch_size: plan.batch_max ?? 1,
    autosaved_library: Boolean(plan.library_autosave),
    priority_support: Boolean(plan.priority_support),
    commercial_license: Boolean(plan.commercial_license),
    library: Boolean(plan.library_autosave),
    midi_download: Boolean(plan.midi_download),
    musicxml_download: Boolean(plan.musicxml_download),
    // Recognition runs on the visitor's own device: the sheet music never leaves it.
    local_processing: true,
    // Full MIDI + MusicXML on every conversion: one download pair per recognised page.
    downloads_per_month: plan.pages_limit,
    watermark: false,
    // Annual claims, measured: "billed once a year", "everything in <tier>",
    // "two months free versus paying monthly".
    billed_once_per_year: plan.period === "year" ? true : null,
    same_limits_as: plan.id.endsWith("-annual") ? plan.id.replace(/-annual$/, "") : null,
    months_free_vs_monthly:
      annualSavingsUsd && monthly ? Math.round(annualSavingsUsd / monthly.price_usd) : null,
    annual_savings_usd: annualSavingsUsd,
    // One-time packs never renew; subscriptions do.
    renews: !plan.one_time,
    intro_price_usd: plan.intro_price_usd ?? null,
    intro_applies_to: plan.intro_applies_to ?? null,
  };
}

// The tier a user id holds (the session read-back uses it too).
async function entitlementForUser(db, userId) {
  const row = await db.prepare(`SELECT tier, status FROM shipsite_plans WHERE user_id = ?`).bind(userId).first();
  if (row && row.status === "active" && row.tier !== "free" && PLANS[row.tier]) return { tier: row.tier, userId };
  return { tier: "free", userId };
}

export async function entitlement(db, request, user) {
  if (user) {
    const row = await db
      .prepare(`SELECT tier, status, stripe_customer_id FROM shipsite_plans WHERE user_id = ?`)
      .bind(user.id)
      .first();
    if (row && row.status === "active" && row.tier !== "free" && PLANS[row.tier]) {
      return { tier: row.tier, customerId: row.stripe_customer_id, userId: user.id };
    }
    return { tier: "free", customerId: row?.stripe_customer_id ?? null, userId: user.id };
  }
  const buyer = buyerCookie(request);
  if (buyer) {
    const row = await db
      .prepare(`SELECT tier, status, user_id FROM shipsite_plans WHERE stripe_customer_id = ?`)
      .bind(buyer)
      .first();
    if (row && row.status === "active" && row.tier !== "free" && PLANS[row.tier]) return { tier: row.tier, customerId: buyer, userId: row.user_id };
  }
  return { tier: "free", customerId: null, userId: null };
}

// A guest who paid without signing in owns the entitlement through the
// smt_buyer cookie (user_id = stripe_customer_id = g_…). At sign-in, the
// checkout row's buyer email (recorded by the signed webhook) moves that
// entitlement — and its sessions and pack grants — onto the account, so the
// plan follows the account when the cookie is gone.
export async function claimGuestEntitlement(db, user) {
  if (!user?.id || !user?.email) return;
  const own = await db.prepare(`SELECT tier FROM shipsite_plans WHERE user_id = ?`).bind(user.id).first();
  if (own) return;
  const guest = await db
    .prepare(
      `SELECT p.user_id AS guest_id FROM shipsite_plans p
       JOIN checkout_sessions c ON c.user_id = p.user_id
       WHERE c.email = ? AND p.stripe_customer_id = p.user_id AND p.user_id != ?
       LIMIT 1`
    )
    .bind(user.email, user.id)
    .first();
  if (!guest?.guest_id) return;
  await db.prepare(`UPDATE shipsite_plans SET user_id = ? WHERE user_id = ?`).bind(user.id, guest.guest_id).run();
  await db.prepare(`UPDATE checkout_sessions SET user_id = ? WHERE user_id = ?`).bind(user.id, guest.guest_id).run();
  await db.prepare(`UPDATE pack_grants SET user_id = ? WHERE user_id = ?`).bind(user.id, guest.guest_id).run();
}

// Two hours is the contract window for a hosted checkout (Waffo's default is
// 24 hours; the shorter window keeps the pricing-page recovery banner honest).
const CHECKOUT_TTL_SECONDS = 2 * 60 * 60;

function recoveryCookie(planId) {
  const exp = Date.now() + CHECKOUT_TTL_SECONDS * 1000;
  return `smt_recovery=${encodeURIComponent(planId)}:${exp}; Path=/; Max-Age=${CHECKOUT_TTL_SECONDS}; SameSite=Lax; Secure`;
}

export function clearRecoveryCookie() {
  return "smt_recovery=; Path=/; Max-Age=0; SameSite=Lax; Secure";
}

/** { plan, exp } from the recovery cookie, or null when missing, unknown or past its real expiry. */
export function readRecovery(request) {
  const raw = getCookie(request, "smt_recovery");
  if (!raw) return null;
  const decoded = decodeURIComponent(raw);
  const cut = decoded.lastIndexOf(":");
  if (cut < 1) return null;
  const plan = decoded.slice(0, cut);
  const exp = Number(decoded.slice(cut + 1));
  if (!PLANS[plan] || plan === "free" || !Number.isFinite(exp) || exp <= Date.now()) return null;
  return { plan, exp };
}

/** Create a Waffo checkout session for a buyer identity — a signed-in account
 * ({ identity: u_<id>, email, userId }) or a guest's smt_buyer cookie identity
 * ({ identity: g_… }, email unknown until the hosted page collects it).
 * Returns { ok, url } or { ok: false, reason }. */
export async function createCheckoutSession(env, origin, planId, buyer) {
  if (!payState(env).keysBound) return { ok: false, reason: "unavailable" };
  if (!env.WAFFO_STORE_ID) return { ok: false, reason: "unavailable", detail: "store_id_missing" };
  const plan = PLANS[planId];
  if (!plan || plan.id === "free") return { ok: false, reason: "unknown_plan" };
  // Guests pay without signing in: the identity is the smt_buyer cookie the
  // caller resolved (and minted when absent). A guest has no email yet — the
  // hosted page collects one and the signed webhook reads it back for the
  // grant — so only a missing identity stops here.
  const identity = buyer?.identity ?? null;
  if (!identity) return { ok: false, reason: "unavailable", detail: "identity_missing" };
  const productId = env[PRICE_VAR[plan.id]];
  if (!productId) return { ok: false, reason: "price_missing" };
  const client = waffoClient(env);
  if (!client) return { ok: false, reason: "unavailable" };
  // Unique per attempt: Waffo keys the order on it, and checkout_sessions
  // finds the order by it for server-side verification.
  const orderRef = `smt_${plan.id}_${identity}_${Date.now().toString(36)}`.slice(0, 128);
  const base = {
    // Store-scoped like every other Waffo call in this file: the order
    // verification passes storeId and the portal link passes storeId, and an
    // unscoped authenticated.create is rejected by the platform
    // (checkout=unavailable on live, 2026-12; the store is open).
    storeId: env.WAFFO_STORE_ID,
    productId,
    currency: "USD",
    // One stable merchant-side identity per buyer — the signed-in account or
    // the guest's buyer cookie: portal links and the webhook grant key on it,
    // so the buyer's plan survives an email change and a later sign-in.
    buyerIdentity: identity,
    // The email is locked only when the buyer's account gives it; a guest
    // picks theirs on Waffo's hosted page.
    ...(buyer.email ? { buyerEmail: buyer.email, lockBuyerEmail: true } : {}),
    successUrl: `${origin}/api/pay/return?plan=${plan.id}`,
    expiresInSeconds: CHECKOUT_TTL_SECONDS,
    // Rides the order onto every webhook delivery, so the grant knows the plan
    // and the account even when the buyer closed the tab after paying. A guest
    // checkout carries no account id — its grant keys on the buyer identity.
    metadata: {
      shipsite_project_id: env.SHIPSITE_PROJECT_ID ?? "",
      order_id: orderRef,
      shipsite_tier_id: plan.id,
      ...(buyer.userId ? { shipsite_user_id: buyer.userId } : {}),
    },
    orderMerchantExternalId: orderRef,
  };
  // The intro price ($3 first month on Pro monthly, new buyers once — pricing
  // decision 2026-12-30; the same $3 every surface shows) rides Waffo's
  // promotion code ($6.00 off the first invoice, then $9). Only monthly Pro
  // carries that intro. Annual Pro and Studio never receive the code, and a
  // guest uses the same call as a signed-in buyer. The displayed intro price
  // is the price the buyer pays: a missing or rejected code stops here — the
  // session is never retried plain, which would charge $9 on the first invoice.
  const introMonthly = plan.id === "pro" && plan.period === "month" && Boolean(plan.intro_price_usd);
  const promo = introMonthly ? String(env.WAFFO_INTRO_PROMO ?? "").trim() : "";
  if (introMonthly && !promo) {
    return { ok: false, reason: "promotion_failed", detail: "promo_missing" };
  }
  const params = promo ? { ...base, promotionCode: promo } : base;
  // checkout.authenticated.create is subscription billing. Its token call sends
  // productId + buyerIdentity, and Waffo rejects a one-time product id on that
  // call (the pack has no intro, so the failure is not a promotion). A credit
  // pack opens checkout.onetime.create instead: same store, the $6 product id,
  // no promotion code, and no subscription session. A missing store id fails
  // before any attempt. Never fall back from a one-time pack to subscription
  // billing, and never retry an intro plan at full price.
  if (!env.WAFFO_STORE_ID) return { ok: false, reason: "unavailable", detail: "store_id_missing" };
  const sessionParams = { ...params, storeId: env.WAFFO_STORE_ID };
  if (plan.one_time) delete sessionParams.promotionCode;
  if (plan.one_time && typeof client.checkout?.onetime?.create !== "function") {
    return { ok: false, reason: "unavailable", detail: "onetime_checkout_unavailable" };
  }
  let last = null;
  try {
    const session = plan.one_time
      ? await client.checkout.onetime.create(sessionParams)
      : await client.checkout.authenticated.create(sessionParams);
    const url = session?.checkoutUrl || (plan.one_time ? session?.url : null);
    if (url) {
      const exp = session.expiresAt ? Math.floor(new Date(session.expiresAt).getTime() / 1000) : 0;
      return {
        ok: true,
        url,
        plan: plan.id,
        sessionId: session.sessionId ?? null,
        externalId: orderRef,
        expiresAt: exp,
        discount: params.promotionCode ?? null,
      };
    }
    last = new Error("checkout_url_missing");
  } catch (e) {
    last = e;
  }
  // The reason stands (the buyer sees a pricing state, not an error page); the
  // detail goes only to the checkout_error event and JSON callers, so the
  // failure is diagnosable without exposing anything to the buyer's page. An
  // intro plan that failed its promotion reports promotion_failed — never a
  // full-price retry. A one-time pack is never retried as a subscription.
  return {
    ok: false,
    reason: promo ? "promotion_failed" : "unavailable",
    detail: last ? String(last?.message ?? last).slice(0, 200) : "",
  };
}

// Read-back for one hosted checkout session (?session_id=, or the merchant
// external reference). A pending session is verified against Waffo's own
// order record before anything is reported, so the buyer's tab, the pricing
// page and QA read the same verified state.
async function planForSession(db, request, env, user, sessionId) {
  const row = await db
    .prepare(`SELECT session_id, external_id, plan_id, user_id, status, granted_at FROM checkout_sessions WHERE session_id = ? OR external_id = ?`)
    .bind(sessionId, sessionId)
    .first();
  if (!row) return err("unknown_session", 404);
  let status = row.status;
  const sessionPlan = PLANS[row.plan_id] ?? null;
  if (status === "pending" && sessionPlan && row.user_id) {
    const verification = await orderVerificationFor(env, row.external_id);
    if (orderIsPaid(verification)) {
      await grantPlanRow(db, row.user_id, sessionPlan, verification.order?.merchantProvidedBuyerIdentity ?? null);
      await markSessionGranted(db, row.session_id);
      status = "granted";
    }
  }
  const ent = row.user_id ? await entitlementForUser(db, row.user_id) : { tier: "free" };
  const plan = PLANS[ent.tier] ?? PLANS.free;
  const subject = ent.userId ?? "";
  const used = subject
    ? ((await db.prepare(`SELECT pages_used FROM quota_counters WHERE subject = ? AND period = ?`).bind(subject, monthPeriod()).first())?.pages_used ?? 0)
    : 0;
  return json({
    session: {
      session_id: row.session_id,
      external_id: row.external_id,
      plan_id: row.plan_id,
      status,
      granted: status === "granted",
      granted_at: row.granted_at ?? null,
    },
    plan: plan.id,
    tier: plan.tier,
    name: plan.name,
    signed_in: Boolean(user),
    limits: limitsFor(plan),
    monthly_pages: plan.pages_limit,
    pages_remaining: Math.max(0, plan.pages_limit - used),
    pages_used: used,
    batch_size: plan.batch_max ?? 1,
    library_enabled: Boolean(plan.library_autosave),
    plans: Object.values(PLANS).map((p) => ({ id: p.id, tier: p.tier, price_usd: p.price_usd, period: p.period, limits: limitsFor(p) })),
  });
}

export async function handlePay(path, request, env, db, user) {
  if (request.method === "OPTIONS") return json({ ok: true });
  const url = new URL(request.url);

  if (path === "/pay/plan" && request.method === "GET") {
    // Read-back for one hosted checkout session: /api/pay/plan?session_id=…
    // verifies that session's order server-side before it reports granted.
    const sessionParam = url.searchParams.get("session_id") ?? url.searchParams.get("sessionId");
    if (sessionParam) return planForSession(db, request, env, user, sessionParam);
    // Public read: a visitor with no verified session sees only the free plan
    // and the public limits. Buyer identity and private grants (tier, spent
    // pages) are shown to the verified session user alone — a bare cookie
    // never names a plan or its counters.
    const ent = user ? await entitlement(db, request, user) : { tier: "free", customerId: null, userId: null };
    const plan = PLANS[ent.tier] ?? PLANS.free;
    const subject = user ? ent.userId ?? user.id : "";
    const row = subject
      ? await db.prepare(`SELECT pages_used FROM quota_counters WHERE subject = ? AND period = ?`).bind(subject, monthPeriod()).first()
      : null;
    const used = row?.pages_used ?? 0;
    const publicPlan = {
      plan: plan.id, tier: plan.tier, name: plan.name,
      signed_in: Boolean(user),
      // The manifest's declared shape for this route, exactly these keys. A
      // bare cookie stays uncounted: an anonymous visitor reports 0 pages
      // used and the free allowance remaining, never named counters.
      monthly_pages: plan.pages_limit,
      pages_remaining: Math.max(0, plan.pages_limit - used),
      pages_used: used,
      batch_size: plan.batch_max ?? 1,
      library_enabled: Boolean(plan.library_autosave),
      limits: limitsFor(plan),
      plans: Object.values(PLANS).map((p) => ({ id: p.id, tier: p.tier, price_usd: p.price_usd, period: p.period, limits: limitsFor(p) })),
    };
    return json(publicPlan);
  }

  if (path === "/pay/status") { const s = payState(env); return json({ keysBound: s.keysBound, mode: s.mode, project: s.project, products: s.products }); }
  if (path === "/pay/checkout") {
    if (!payState(env).keysBound) return Response.redirect(`${url.origin}/pricing/`, 302);
    const planId = url.searchParams.get("item") ?? url.searchParams.get("plan") ?? "";
    const plan = PLANS[planId];
    if (!plan || plan.id === "free") return err("unknown_plan", 400);
    // Guests pay without signing in: the buyer identity is the smt_buyer
    // cookie, minted here when absent and kept for the return verification and
    // the webhook grant. A signed-in account keeps its u_<id> identity. A
    // later sign-in claims the guest entitlement by the checkout's buyer email
    // (claimGuestEntitlement).
    let identity = await resolveCustomerId(db, request, user);
    let freshBuyer = null;
    if (!identity) {
      identity = `g_${crypto.randomUUID().replace(/-/g, "").slice(0, 32)}`;
      freshBuyer = identity;
    }
    const priceId = env[PRICE_VAR[plan.id]];
    if (!priceId) {
      await recordCheckoutError(db, request, env, { plan: plan.id, reason: "price_missing" });
      const accept = request.headers.get("accept") || "";
      // A browser press lands on a clear pricing state with the reason, never
      // a raw JSON error page; JSON callers keep the error body.
      if (!accept.includes("application/json") || accept.includes("text/html")) {
        return Response.redirect(`${url.origin}/pricing/?checkout=price_missing&plan=${encodeURIComponent(plan.id)}`, 302);
      }
      return err("price_missing", 500, { detail: plan.id });
    }
    const checkout = await createCheckoutSession(env, url.origin, plan.id, { identity, email: user?.email ?? null, userId: user?.id ?? null });
    if (!checkout.ok) {
      await recordCheckoutError(db, request, env, { plan: plan.id, reason: checkout.reason, detail: checkout.detail ?? "" });
      const accept = request.headers.get("accept") || "";
      if (!accept.includes("application/json") || accept.includes("text/html")) {
        return Response.redirect(`${url.origin}/pricing/?checkout=${encodeURIComponent(checkout.reason)}&plan=${encodeURIComponent(plan.id)}`, 302);
      }
      return err(checkout.reason === "unavailable" ? "payment_not_connected" : checkout.reason, 500, { detail: String(checkout.detail || "").slice(0, 200) });
    }
    // The session map: the return endpoint and the read-back verify the order
    // by the merchant external reference recorded here; the signed webhook and
    // the verification mark it granted.
    const sessionKey = checkout.sessionId ?? checkout.externalId;
    await db
      .prepare(
        `INSERT INTO checkout_sessions (session_id, external_id, plan_id, user_id, email, status)
         VALUES (?, ?, ?, ?, ?, 'pending')
         ON CONFLICT(session_id) DO UPDATE SET external_id = excluded.external_id,
           plan_id = excluded.plan_id, user_id = excluded.user_id, email = excluded.email,
           status = 'pending'`
      )
      .bind(sessionKey, checkout.externalId, plan.id, identity, user?.email ?? "")
      .run();
    // Hosted page opened: counted here so a lost browser beacon still records it.
    await storeEvent(db, request, "checkout_opened", {
      plan: plan.id,
      session_id: checkout.sessionId,
      expires_at: checkout.expiresAt,
      recovery: checkout.recovery,
      source: "pay_checkout",
    });
    // Attribution for the start: the offer, the paywall moment and the variant
    // the measurement kit puts on the link's query (offer, moment, variant,
    // sfr — moment falls back to ref), plus the order this session opens, so a
    // checkout_started can be attributed and matched to its order.
    const tag = (p) => (url.searchParams.get(p) ?? "").slice(0, 64) || undefined;
    await storeEvent(db, request, "checkout_started", {
      plan: plan.id,
      source: "pay_checkout",
      offer: tag("offer"),
      moment: tag("moment") ?? tag("ref"),
      variant: tag("variant"),
      sfr: tag("sfr"),
      order_id: checkout.externalId,
    });
    const headers = new Headers({ location: checkout.url });
    if (freshBuyer) headers.append("Set-Cookie", buyerSetCookie(freshBuyer));
    headers.append("Set-Cookie", recoveryCookie(plan.id));
    return new Response(null, { status: 303, headers });
  }

  if (path === "/pay/recovery") {
    const offer = readRecovery(request);
    if (request.method === "POST") {
      if (offer) {
        await storeEvent(db, request, "checkout_recovery_dismissed", { plan: offer.plan, source: "recovery_banner" });
      }
      const headers = new Headers({ "content-type": "application/json; charset=utf-8" });
      headers.append("Set-Cookie", clearRecoveryCookie());
      return new Response(JSON.stringify({ ok: true, offer: null }), { status: 200, headers });
    }
    if (!offer) return json({ offer: null });
    const plan = PLANS[offer.plan];
    if (!plan || plan.id === "free") return json({ offer: null });
    // The banner reads this shape: the plan they left, its real expiry, and the
    // same checkout link. Nothing here invents a price or a second discount.
    return json({
      offer: {
        plan: plan.id,
        label: plan.name,
        exp: offer.exp,
        href: `/api/pay/checkout?plan=${plan.id}`,
        name: plan.name,
        price_usd: plan.price_usd,
        period: plan.period,
        intro_price_usd: plan.intro_price_usd ?? null,
        expires_at: offer.exp,
      },
    });
  }

  if (path === "/pay/return") {
    // Waffo's cashier redirects here after the buyer pays (or leaves). The
    // redirect itself grants nothing: every pending session for this account
    // and plan is verified against Waffo's own order record, and a paid order
    // grants here at once (the signed webhook marks the same session granted).
    const planId = url.searchParams.get("item") ?? url.searchParams.get("plan") ?? "";
    const plan = PLANS[planId];
    if (!plan || plan.id === "free") return err("unknown_plan", 400);
    await storeEvent(db, request, "checkout_returned", { plan: plan.id, source: "return" });
    const headers = new Headers({ location: `${url.origin}/?upgraded=${plan.tier}` });
    // The signed-in account or the guest's smt_buyer cookie — the same identity
    // the checkout created the order under; a guest gets the cookie set here.
    const identity = await resolveCustomerId(db, request, user);
    if (identity) headers.append("Set-Cookie", buyerSetCookie(identity));
    if (identity) {
      const pending = await db
        .prepare(`SELECT session_id, external_id FROM checkout_sessions WHERE user_id = ? AND plan_id = ? AND status = 'pending' ORDER BY created_at DESC LIMIT 5`)
        .bind(identity, plan.id)
        .all();
      for (const row of pending.results ?? []) {
        const verification = await orderVerificationFor(env, row.external_id);
        if (orderIsPaid(verification)) {
          await grantPlanRow(db, identity, plan, identity);
          await markSessionGranted(db, row.session_id);
          // One funnel completion per purchase: the signed webhook skips the
          // event when the return verification counted it first.
          await storeEvent(db, request, "checkout_completed", { plan: plan.id, source: "return_verify" });
          break;
        }
      }
    }
    return new Response(null, { status: 302, headers });
  }

  if (path === "/pay/cancel") {
    // Waffo's cashier has no cancel redirect; this route stays for old links.
    const planId = url.searchParams.get("item") ?? url.searchParams.get("plan") ?? "";
    await storeEvent(db, request, "checkout_cancelled", { plan: PLANS[planId]?.id ?? null, source: "cancel_url" });
    return Response.redirect(`${url.origin}/pricing/?canceled=1`, 302);
  }

  if (path === "/pay/restore") {
    // A guest buyer recovers a purchase by signing in: the server matches the
    // account's verified email to the buyer email the signed webhook recorded
    // on the checkout session. No return URL, no client claim and no marker
    // cookie ever grants here — only that server-side match, so the same
    // entitlement follows the account onto any other device. Free use and
    // guest checkout stay untouched: signing in is never required to buy.
    if (request.method !== "POST") return err("method_not_allowed", 405);
    if (!user) return json({ ok: false, signedIn: false }, 401);
    const before = await entitlement(db, request, user);
    if (before.tier !== "free" && PLANS[before.tier]) {
      return json({ ok: true, plan: before.tier, restored: false, already: true });
    }
    let claimed = false;
    try {
      await claimGuestEntitlement(db, user);
      claimed = true;
    } catch { /* ungranted: the visitor can retry */ }
    const after = claimed ? await entitlement(db, request, user) : before;
    const plan = PLANS[after.tier] ?? PLANS.free;
    return json({ ok: true, plan: plan.id, tier: plan.tier, restored: claimed && after.tier !== "free" });
  }

  if (path === "/pay/portal") {
    if (!payState(env).keysBound) return Response.redirect(`${url.origin}/pricing/`, 302);
    const identity = await resolveCustomerId(db, request, user);
    if (!identity) {
      if (!user) return Response.redirect(`${url.origin}/api/auth/google/start?returnTo=${encodeURIComponent("/api/pay/portal")}`, 302);
      if ((request.headers.get("accept") || "").includes("text/html")) return Response.redirect(`${url.origin}/pricing/?no_subscription=1`, 302);
      return err("no_purchase", 401);
    }
    let portalUrl = null;
    try {
      const link = await waffoClient(env).auth.createCustomerPortalLink({ storeId: env.WAFFO_STORE_ID, buyerIdentity: identity });
      portalUrl = link?.portalUrl ?? null;
    } catch {
      portalUrl = null;
    }
    if (!portalUrl) {
      await storeEvent(db, request, "portal_error", { source: "pay_portal" });
      if ((request.headers.get("accept") || "").includes("text/html")) return Response.redirect(`${url.origin}/pricing/?portal_error=1`, 302);
      return err("portal_unavailable", 502);
    }
    // A link on the pricing page and in the account menu: the browser goes on
    // to the hosted portal, never to a JSON body.
    if ((request.headers.get("accept") || "").includes("text/html")) return Response.redirect(portalUrl, 303);
    return json({ url: portalUrl });
  }

  if (path === "/pay/webhook") return handleStripeWebhook(request, env, db);

  return err("not_found", 404);
}

// Waffo signs each webhook delivery (X-Waffo-Signature: t=…,v1=…). The SDK
// verifies the signature against Waffo's own per-environment public keys, so a
// delivery that is not Waffo's is refused before anything is granted.
export async function handleWebhook(request, env, db) {
  const body = await request.text();
  const sig = request.headers.get("x-waffo-signature") ?? "";
  if (!sig) return err("bad_signature", 400);
  let event;
  try {
    event = verifyWebhook(body, sig, { environment: payCredentials(env).mode === "test" ? "test" : "prod" });
  } catch {
    return err("bad_signature", 400);
  }
  const eventType = typeof event?.eventType === "string" ? event.eventType : "";
  const eventId = typeof event?.eventId === "string" ? event.eventId : typeof event?.id === "string" ? event.id : "";
  const data = event?.data ?? {};
  const meta = data && typeof data.orderMetadata === "object" && data.orderMetadata ? data.orderMetadata : {};

  // A retried delivery is answered, never applied twice.
  if (eventId) {
    const seen = await db
      .prepare(`INSERT INTO webhook_events (id) VALUES (?) ON CONFLICT(id) DO NOTHING`)
      .bind(`${eventType}:${eventId}`)
      .run();
    if (!seen.meta.changes) return json({ received: true, duplicate: true });
  }

  const planId = typeof meta.shipsite_tier_id === "string" ? meta.shipsite_tier_id : "";
  const plan = PLANS[planId];
  const identity = typeof data.merchantProvidedBuyerIdentity === "string" ? data.merchantProvidedBuyerIdentity : null;
  const email = typeof data.buyerEmail === "string" ? data.buyerEmail : null;
  const amountUsd = Number(data.chargedAmount ?? data.amount);
  const externalId = typeof data.orderMerchantExternalId === "string" ? data.orderMerchantExternalId : null;

  // The buyer's account for this delivery: the account the checkout was made
  // for (checkout metadata), else an existing account with the paid email or
  // buyer identity. Nobody is created here.
  async function grantUser() {
    let userId = typeof meta.shipsite_user_id === "string" ? meta.shipsite_user_id : null;
    if (userId && !(await db.prepare(`SELECT id FROM users WHERE id = ?`).bind(userId).first())) userId = null;
    if (!userId && email) {
      const row = await db.prepare(`SELECT id FROM users WHERE email = ?`).bind(email).first();
      userId = row?.id ?? null;
    }
    if (!userId && identity) {
      const row = await db.prepare(`SELECT user_id FROM shipsite_plans WHERE stripe_customer_id = ?`).bind(identity).first();
      userId = row?.user_id ?? null;
    }
    // A guest buyer has no account row: the entitlement keys on the buyer
    // identity itself (user_id = stripe_customer_id = g_…), which entitlement()
    // already serves to the same smt_buyer cookie; a later sign-in claims it
    // by the checkout's buyer email (claimGuestEntitlement).
    if (!userId && identity) userId = identity;
    return userId;
  }

  if (eventType === "order.completed" || eventType === "subscription.activated" || eventType === "subscription.plan_changed") {
    if (plan) {
      const userId = await grantUser();
      if (userId) await grantPlanRow(db, userId, plan, identity);
      // The guest checkout's buyer email (Waffo's hosted page collected it):
      // recorded on the checkout row so a later sign-in can claim the
      // entitlement granted under the guest's buyer identity.
      if (identity && email && externalId) {
        await db
          .prepare(`UPDATE checkout_sessions SET email = ? WHERE external_id = ? AND (email IS NULL OR email = '')`)
          .bind(email, externalId)
          .run();
      }
      const usd = Number.isFinite(amountUsd) ? amountUsd : plan.price_usd;
      await db
        .prepare(
          `INSERT INTO shipsite_orders (id, user_id, stripe_event_id, kind, tier, amount_usd, status)
           VALUES (?, ?, ?, 'purchase', ?, ?, 'active')
           ON CONFLICT(stripe_event_id) DO NOTHING`
        )
        .bind(crypto.randomUUID(), userId ?? null, eventId ? `${eventType}:${eventId}` : crypto.randomUUID(), plan.tier, usd)
        .run();
      // A paid order always completes the funnel, even when the buyer closed
      // the tab before Waffo's redirect, and when no account could be matched.
      // The return endpoint's verification may already have granted and counted
      // this purchase: the ledger row is still written, the funnel event is not
      // counted twice.
      const preGranted = await db
        .prepare(`SELECT 1 AS seen FROM checkout_sessions WHERE external_id = ? AND status = 'granted' LIMIT 1`)
        .bind(externalId ?? "")
        .first();
      if (!preGranted) {
        await storeEvent(db, request, "checkout_completed", { plan: plan.id, amount_usd: usd, source: "webhook" });
      }
    } else {
      await storeEvent(db, request, "checkout_completed", { plan: planId || null, amount_usd: Number.isFinite(amountUsd) ? amountUsd : null, source: "webhook", reason: "plan_unmatched" });
    }
    return json({ ok: true });
  }

  if (eventType === "subscription.canceling" || eventType === "subscription.uncanceled") {
    await storeEvent(db, request, "checkout_cancel_request", { plan: planId || null, source: "webhook" });
    return json({ ok: true });
  }

  if (eventType === "subscription.canceled") {
    const userId = await grantUser();
    if (userId) {
      if (plan) {
        await db
          .prepare(`UPDATE shipsite_plans SET tier = 'free', status = 'canceled', updated_at = ? WHERE user_id = ? AND tier = ?`)
          .bind(new Date().toISOString(), userId, plan.tier)
          .run();
        await db
          .prepare(`UPDATE shipsite_orders SET status = 'canceled' WHERE kind = 'purchase' AND status = 'active' AND user_id = ? AND tier = ?`)
          .bind(userId, plan.tier)
          .run();
      }
    }
    await storeEvent(db, request, "checkout_cancelled", { plan: planId || null, source: "webhook" });
    return json({ ok: true });
  }

  if (eventType === "checkout.completed" || eventType === "checkout.expired") {
    // Session events carry no metadata and no payment: the row's status is
    // closed here (the purchase itself is granted by the order events above).
    const sid = typeof data.sessionId === "string" ? data.sessionId : null;
    if (sid) {
      await db
        .prepare(`UPDATE checkout_sessions SET status = ? WHERE session_id = ? AND status = 'pending'`)
        .bind(eventType === "checkout.completed" ? "completed" : "expired", sid)
        .run();
    }
    await storeEvent(db, request, eventType === "checkout.completed" ? "checkout_session_completed" : "checkout_abandoned", {
      session_id: sid,
      source: "webhook",
    });
    return json({ ok: true });
  }

  if (eventType === "refund.succeeded") {
    await storeEvent(db, request, "payment_refunded", { plan: planId || null, amount_usd: Number.isFinite(amountUsd) ? amountUsd : null, source: "webhook" });
    return json({ ok: true });
  }

  return json({ ok: true });
}

// ---- Stripe-shaped fulfillment, shared by the site's webhook surface and
// the platform's signed relay (/api/pay/relay, lib/shipsite-relay.mjs) ----
// The site's /api/pay/webhook verifies STRIPE_WEBHOOK_SECRET (Stripe's own
// t=…,v1=… HMAC over "timestamp.body") before handing the parsed event to
// fulfillStripeEvent; the relay verifies its OWNER_RELAY_SECRET signature and
// passes the event to the same fulfill callback. fulfillStripeEvent therefore
// only ever receives an already-verified event.

async function verifyStripeEvent(body, header, secret) {
  if (!header || !secret) throw new Error("bad_signature");
  const parts = Object.fromEntries(header.split(",").map((p) => {
    const eq = p.indexOf("=");
    return eq > 0 ? [p.slice(0, eq).trim(), p.slice(eq + 1).trim()] : ["", ""];
  }));
  const timestamp = parts.t ?? "";
  const v1 = parts.v1 ?? "";
  if (!/^\d+$/.test(timestamp) || !v1) throw new Error("bad_signature");
  if (Math.abs(Date.now() / 1000 - Number(timestamp)) > 300) throw new Error("stale_timestamp");
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${timestamp}.${body}`));
  const expected = [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, "0")).join("");
  const a = expected.match(/../g)?.map((h) => parseInt(h, 16)) ?? [];
  const b = v1.match(/../g)?.map((h) => parseInt(h, 16)) ?? [];
  if (a.length !== b.length || a.some((v, i) => v !== b[i])) throw new Error("bad_signature");
}

// The site's own webhook route: Waffo's signed deliveries keep their handler
// unchanged; when STRIPE_WEBHOOK_SECRET is bound, Stripe-shaped deliveries of
// this signature scheme are verified and fulfilled here instead.
export async function handleStripeWebhook(request, env, db) {
  if (!env.STRIPE_WEBHOOK_SECRET) return handleWebhook(request, env, db);
  const body = await request.text();
  let event;
  try {
    await verifyStripeEvent(body, request.headers.get("stripe-signature") ?? "", env.STRIPE_WEBHOOK_SECRET);
    event = JSON.parse(body);
  } catch {
    return err("bad_signature", 400);
  }
  try {
    return await fulfillStripeEvent(event, { ...env, DB: db });
  } catch {
    return err("fulfillment_exception", 503);
  }
}

// Grants a verified Stripe-shaped checkout event exactly once, deduplicated by
// the provider's event id and the business effect (one shipsite_orders row per
// event, the second delivery finds it). checkout.session.completed and
// checkout.session.async_payment_succeeded with payment_status=paid grant;
// an unpaid or unconfirmed session stays pending and grants nothing. The
// { received: true } answer is returned only after the database writes commit.
// storeEvent only reads a URL path and a cookie header off its request; the
// webhook has no browser request, so it gets a hostless stub (no network).
const webhookEventRequest = { url: "webhook", headers: new Headers() };

export async function fulfillStripeEvent(event, env) {
  const db = env?.DB;
  if (!db) return { received: false };
  const eventType = typeof event?.type === "string" ? event.type : "";
  const eventId = typeof event?.id === "string" ? event.id : "";
  // Unrelated notifications are acknowledged without side effects.
  if (eventType !== "checkout.session.completed" && eventType !== "checkout.session.async_payment_succeeded") {
    return { received: true };
  }
  const data = event?.data?.object && typeof event.data.object === "object" ? event.data.object : {};
  const meta = data.metadata && typeof data.metadata === "object" ? data.metadata : {};
  const sessionId = typeof data.id === "string" ? data.id : "";
  // Unpaid and unconfirmed sessions stay pending: nothing is granted yet.
  if (data.payment_status !== "paid") {
    if (sessionId) {
      await db
        .prepare(`UPDATE checkout_sessions SET status = 'pending' WHERE external_id = ? AND status = 'pending'`)
        .bind(sessionId)
        .run();
    }
    return { received: true, pending: true };
  }
  // One grant per provider event: a retried delivery carries the same id.
  if (eventId) {
    const seen = await db
      .prepare(`INSERT INTO webhook_events (id) VALUES (?) ON CONFLICT(id) DO NOTHING`)
      .bind(`stripe:${eventId}`)
      .run();
    if (!seen.meta.changes) return { received: true, duplicate: true };
  }
  const planId = typeof meta.shipsite_tier_id === "string" ? meta.shipsite_tier_id : "";
  const plan = PLANS[planId];
  const orderId = typeof meta.order_id === "string" && meta.order_id ? meta.order_id : sessionId;
  const email = typeof data.customer_details?.email === "string" && data.customer_details.email
    ? data.customer_details.email
    : typeof data.customer_email === "string" ? data.customer_email : null;
  const identity = typeof data.customer === "string" && data.customer ? data.customer : null;
  const amountUsd = Number.isFinite(Number(data.amount_total)) ? Number(data.amount_total) / 100 : NaN;
  // The buyer's account for this delivery: the account the checkout was made
  // for (checkout metadata), else an existing account with the paid email or
  // buyer identity; a guest buyer keys on the buyer identity itself. Nobody
  // is created here — the same resolution order the provider webhook uses.
  let userId = typeof meta.shipsite_user_id === "string" && meta.shipsite_user_id ? meta.shipsite_user_id : null;
  if (userId && !(await db.prepare(`SELECT id FROM users WHERE id = ?`).bind(userId).first())) userId = null;
  if (!userId && email) {
    const row = await db.prepare(`SELECT id FROM users WHERE email = ?`).bind(email).first();
    userId = row?.id ?? null;
  }
  if (!userId && identity) {
    const row = await db.prepare(`SELECT user_id FROM shipsite_plans WHERE stripe_customer_id = ?`).bind(identity).first();
    userId = row?.user_id ?? null;
  }
  if (!userId && identity) userId = identity;
  if (plan) {
    if (userId) await grantPlanRow(db, userId, plan, identity);
    // The guest checkout's buyer email: recorded on the checkout row so a
    // later sign-in can claim the entitlement granted under the guest identity.
    if (identity && email && orderId) {
      await db
        .prepare(`UPDATE checkout_sessions SET email = ? WHERE external_id = ? AND (email IS NULL OR email = '')`)
        .bind(email, orderId)
        .run();
    }
    await db
      .prepare(
        `INSERT INTO shipsite_orders (id, user_id, stripe_event_id, kind, tier, amount_usd, status)
         VALUES (?, ?, ?, 'purchase', ?, ?, 'active')
         ON CONFLICT(stripe_event_id) DO NOTHING`
      )
      .bind(crypto.randomUUID(), userId ?? null, eventId ? `stripe:${eventId}` : crypto.randomUUID(), plan.tier, Number.isFinite(amountUsd) ? amountUsd : plan.price_usd)
      .run();
    let granted = false;
    if (orderId) {
      const row = await db.prepare(`SELECT session_id FROM checkout_sessions WHERE external_id = ? LIMIT 1`).bind(orderId).first();
      if (row?.session_id) {
        await markSessionGranted(db, row.session_id);
        granted = true;
      }
    }
    // One funnel completion per purchase: when the session was already marked
    // granted the return verification counted it, so only the ledger row is
    // written again. The event goes to the synthetic request of this delivery.
    if (!granted) {
      await storeEvent(db, webhookEventRequest, "checkout_completed", {
        plan: plan.id,
        amount_usd: Number.isFinite(amountUsd) ? amountUsd : plan.price_usd,
        source: "webhook",
      });
    }
  } else {
    await storeEvent(db, webhookEventRequest, "checkout_completed", {
      plan: planId || null,
      amount_usd: Number.isFinite(amountUsd) ? amountUsd : null,
      source: "webhook",
      reason: "plan_unmatched",
    });
  }
  return { received: true };
}

export async function buyerSession(db, request, env) {
  return sessionUser(db, request);
}

export function buyerCookieName(request) {
  return getCookie(request, "smt_buyer") ? "smt_buyer" : null;
}


