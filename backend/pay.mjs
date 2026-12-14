// Sheet Music to MIDI — the plan's tiers and Stripe payment routes.
// Contract: .shipsite/plan/backend-contract.md. Keys and price ids are picked
// by the environment ([env.preview] test, [env.production] live), never by
// which keys happen to be present.
import { json, err, getCookie, buyerCookie, buyerSetCookie, sessionUser, monthPeriod, resetsAt, storeEvent } from "./util.mjs";

export const PLANS = {
  free: {
    id: "free", tier: "free", name: "Free", price_usd: 0, period: "month",
    pages_limit: 3, batch_max: 1, library_autosave: false, priority_support: false, midi_download: true,
    musicxml_download: true,
  },
  pro: {
    id: "pro", tier: "pro", name: "Pro", price_usd: 6, period: "month",
    pages_limit: 60, batch_max: 10, library_autosave: true, priority_support: true, midi_download: true,
    musicxml_download: true, intro_price_usd: 1, intro_applies_to: "first month, new customers only",
  },
  "pro-annual": {
    id: "pro-annual", tier: "pro", name: "Pro annual", price_usd: 60, period: "year",
    pages_limit: 60, batch_max: 10, library_autosave: true, priority_support: true, midi_download: true,
    musicxml_download: true,
  },
  studio: {
    id: "studio", tier: "studio", name: "Studio", price_usd: 15, period: "month",
    pages_limit: 200, batch_max: 40, library_autosave: true, priority_support: true, midi_download: true,
    musicxml_download: true,
  },
  "studio-annual": {
    id: "studio-annual", tier: "studio", name: "Studio annual", price_usd: 150, period: "year",
    pages_limit: 200, batch_max: 40, library_autosave: true, priority_support: true, midi_download: true,
    musicxml_download: true,
  },
};

const PRICE_VAR = {
  pro: "STRIPE_PRICE_PRO",
  "pro-annual": "STRIPE_PRICE_PRO_ANNUAL",
  studio: "STRIPE_PRICE_STUDIO",
  "studio-annual": "STRIPE_PRICE_STUDIO_ANNUAL",
};

// The key the checkout charges with is picked by the environment: the preview
// Worker charges test cards with PAYMENT_TEST_SECRET_KEY, production charges
// real buyers with PAYMENT_SECRET_KEY — never by which keys happen to exist.
export function secretKey(env) {
  const test = env.PAYMENT_TEST_SECRET_KEY ?? "";
  const live = env.PAYMENT_SECRET_KEY ?? "";
  if (env.SHIPSITE_ENVIRONMENT === "preview") return test.startsWith("sk_") ? test : null;
  return live.startsWith("sk_") ? live : null;
}

export function payState(env) {
  const key = secretKey(env);
  return {
    keysBound: Boolean(key),
    mode: key?.startsWith("sk_live_") || key?.startsWith("rk_live_") ? "live" : "test",
  };
}

async function stripe(env, path, params) {
  const key = secretKey(env);
  if (!key) throw new Error("payment_not_connected");
  const body = new URLSearchParams(params ?? {});
  const res = await fetch(`https://api.stripe.com/v1/${path}`, {
    method: params ? "POST" : "GET",
    headers: {
      authorization: `Bearer ${key}`,
      "content-type": "application/x-www-form-urlencoded",
    },
    body: params ? body.toString() : undefined,
  });
  const data = await res.json();
  if (!res.ok) throw Object.assign(new Error(data?.error?.code ?? "stripe_error"), { stripe: data?.error });
  return data;
}

async function resolveCustomerId(db, request, user) {
  if (user) {
    const row = await db.prepare(`SELECT stripe_customer_id FROM shipsite_plans WHERE user_id = ?`).bind(user.id).first();
    if (row?.stripe_customer_id) return row.stripe_customer_id;
  }
  const buyer = buyerCookie(request);
  if (buyer) return buyer;
  return null;
}

// The tier a caller holds: their account's active shipsite_plans row, else the
// plan a past checkout granted to the buyer cookie's Stripe customer.
// What a plan allows, from the same numbers the Worker enforces.
export function limitsFor(plan) {
  return {
    pages_per_month: plan.pages_limit,
    files_per_batch: plan.batch_max ?? 1,
    batch_size: plan.batch_max ?? 1,
    autosaved_library: Boolean(plan.library_autosave),
    priority_support: Boolean(plan.priority_support),
    library: Boolean(plan.library_autosave),
    midi_download: Boolean(plan.midi_download),
    musicxml_download: Boolean(plan.musicxml_download),
    watermark: false,
  };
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

// Stripe requires expires_at for after_expiration.recovery. Two hours is the
// contract window (Stripe's least is 30 minutes). A country that still rejects
// recovery is retried without it so the paid button never dies on that field.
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

function sessionParams(origin, plan, user, priceId, { recovery, consent }) {
  const params = {
    mode: "subscription",
    "line_items[0][price]": priceId,
    "line_items[0][quantity]": "1",
    success_url: `${origin}/api/pay/return?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${origin}/api/pay/cancel?session_id={CHECKOUT_SESSION_ID}`,
    "metadata[shipsite_tier_id]": plan.id,
    "subscription_data[metadata][shipsite_tier_id]": plan.id,
    client_reference_id: user.id,
    expires_at: String(Math.floor(Date.now() / 1000) + CHECKOUT_TTL_SECONDS),
  };
  if (recovery) params["after_expiration[recovery][enabled]"] = "true";
  // "auto" asks the buyer once whether a reminder may be sent. A country that
  // rejects the field is retried without it so the paid button still opens.
  if (consent) params["consent_collection[promotions]"] = "auto";
  if (user.email) params.customer_email = user.email;
  return params;
}

/** Create a Stripe Checkout session for a signed-in user. Returns { ok, url } or { ok: false, reason }. */
export async function createCheckoutSession(env, origin, planId, user) {
  if (!payState(env).keysBound) return { ok: false, reason: "unavailable" };
  const plan = PLANS[planId];
  if (!plan || plan.id === "free") return { ok: false, reason: "unknown_plan" };
  if (!user?.id) return { ok: false, reason: "signin_required" };
  const priceId = env[PRICE_VAR[plan.id]];
  if (!priceId) return { ok: false, reason: "price_missing" };
  // The intro price ($1 first month) rides a promotion code on a first-period
  // coupon; the code is restricted to a customer's first transaction. A rejected
  // code must not strand the visitor: Stripe's page still offers the code field.
  // Recovery is asked for first; a country that rejects it still gets a session.
  const promo = plan.intro_price_usd ? env.STRIPE_PROMO_FIRST_MONTH : "";
  // consent_collection.promotions is not available in this account's country
  // (Stripe 400). Sending it first is what made the paid button fail, so it is
  // never the first attempt. Recovery stays on; a rejected recovery is retried off.
  const bases = [
    sessionParams(origin, plan, user, priceId, { recovery: true, consent: false }),
    sessionParams(origin, plan, user, priceId, { recovery: false, consent: false }),
  ];
  const attempts = [];
  for (const base of bases) {
    if (promo) attempts.push({ ...base, "discounts[0][promotion_code]": promo });
    attempts.push({ ...base, allow_promotion_codes: "true" });
  }
  let last = null;
  for (const attempt of attempts) {
    try {
      const session = await stripe(env, "checkout/sessions", attempt);
      if (session?.url) {
        return {
          ok: true,
          url: session.url,
          plan: plan.id,
          sessionId: session.id ?? null,
          expiresAt: Number(session.expires_at) || Number(attempt.expires_at),
          recovery: attempt["after_expiration[recovery][enabled]"] === "true",
          discount: attempt["discounts[0][promotion_code]"] ?? null,
        };
      }
    } catch (e) {
      last = e;
      if (e?.message === "payment_not_connected") return { ok: false, reason: "unavailable" };
    }
  }
  return { ok: false, reason: last?.message && last.message !== "stripe_error" ? last.message : "unavailable" };
}

export async function handlePay(path, request, env, db, user) {
  if (request.method === "OPTIONS") return json({ ok: true });
  const url = new URL(request.url);

  if (path === "/pay/plan" && request.method === "GET") {
    const ent = await entitlement(db, request, user);
    const plan = PLANS[ent.tier] ?? PLANS.free;
    const subject = ent.userId ?? ent.customerId ?? "";
    const row = subject
      ? await db.prepare(`SELECT pages_used FROM quota_counters WHERE subject = ? AND period = ?`).bind(subject, monthPeriod()).first()
      : null;
    const used = row?.pages_used ?? 0;
    return json({
      plan: plan.id, tier: plan.tier, name: plan.name,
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

  if (path === "/pay/status") return json(payState(env));

  if (path === "/pay/checkout") {
    if (!payState(env).keysBound) return Response.redirect(`${url.origin}/pricing/`, 302);
    const planId = url.searchParams.get("plan") ?? "";
    const plan = PLANS[planId];
    if (!plan || plan.id === "free") return err("unknown_plan", 400);
    // A purchase belongs to an account: a signed-out visitor signs in first
    // (Google's page names the account) and is taken on to this same checkout.
    if (!user) {
      const again = `/api/auth/google/start?returnTo=${encodeURIComponent(`/api/pay/checkout?plan=${plan.id}`)}`;
      await storeEvent(db, request, "signin_required", { plan: plan.id, source: "pay_checkout" });
      const accept = request.headers.get("accept") || "";
      // A link pressed in a browser goes on to Google's page whatever its
      // Accept header; only an explicit JSON caller gets the 401. The plan they
      // left is stored either way, so a return visit still sees that offer.
      const headers = new Headers();
      headers.append("Set-Cookie", recoveryCookie(plan.id));
      if (!accept.includes("application/json") || accept.includes("text/html")) {
        headers.set("location", `${url.origin}${again}`);
        return new Response(null, { status: 302, headers });
      }
      headers.set("content-type", "application/json; charset=utf-8");
      return new Response(JSON.stringify({ error: "signin_required", sign_in_url: again }), { status: 401, headers });
    }
    const priceId = env[PRICE_VAR[plan.id]];
    if (!priceId) {
      await storeEvent(db, request, "checkout_error", { plan: plan.id, reason: "price_missing" });
      const accept = request.headers.get("accept") || "";
      // A browser press lands on a clear pricing state with the reason, never
      // a raw JSON error page; JSON callers keep the error body.
      if (!accept.includes("application/json") || accept.includes("text/html")) {
        return Response.redirect(`${url.origin}/pricing/?checkout=price_missing&plan=${encodeURIComponent(plan.id)}`, 302);
      }
      return err("price_missing", 500, { detail: plan.id });
    }
    const checkout = await createCheckoutSession(env, url.origin, plan.id, user);
    if (!checkout.ok) {
      await storeEvent(db, request, "checkout_error", { plan: plan.id, reason: checkout.reason });
      const accept = request.headers.get("accept") || "";
      if (!accept.includes("application/json") || accept.includes("text/html")) {
        return Response.redirect(`${url.origin}/pricing/?checkout=${encodeURIComponent(checkout.reason)}&plan=${encodeURIComponent(plan.id)}`, 302);
      }
      return err(checkout.reason === "unavailable" ? "payment_not_connected" : checkout.reason, 500);
    }
    // Hosted page opened: counted here so a lost browser beacon still records it.
    await storeEvent(db, request, "checkout_opened", {
      plan: plan.id,
      session_id: checkout.sessionId,
      expires_at: checkout.expiresAt,
      recovery: checkout.recovery,
      source: "pay_checkout",
    });
    await storeEvent(db, request, "checkout_started", { plan: plan.id, source: "pay_checkout" });
    const headers = new Headers({ location: checkout.url });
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
    const sessionId = url.searchParams.get("session_id");
    if (!sessionId) {
      // A return whose session id was lost (?success=true or ?canceled=1):
      // still the end of a checkout attempt, so it is recorded, not dropped.
      const back = `${url.origin}/pricing/`;
      if (url.searchParams.get("success") === "true") {
        await storeEvent(db, request, "checkout_completed", { plan: null, source: "return", reason: "session_id_missing" });
        return Response.redirect(`${url.origin}/?upgraded=1`, 302);
      }
      if (url.searchParams.get("canceled") === "1") {
        await storeEvent(db, request, "checkout_cancelled", { plan: null, source: "return", reason: "session_id_missing" });
        return Response.redirect(`${back}?canceled=1`, 302);
      }
      return err("missing_session", 400);
    }
    let session = null;
    try {
      session = await stripe(env, `checkout/sessions/${sessionId}`);
    } catch {
      session = null; // an unreadable or foreign session id: recorded, never a 5xx
    }
    const planId = session?.metadata?.shipsite_tier_id ?? session?.subscription_details?.metadata?.shipsite_tier_id ?? null;
    const plan = PLANS[planId ?? ""];
    if (!session || (session.payment_status !== "paid" && session.status !== "complete")) {
      // The visitor came back without paying (an expired or unpaid session):
      // still a finished checkout attempt, cancelled from the funnel's view.
      await storeEvent(db, request, "checkout_cancelled", { plan: planId ?? null, session_id: sessionId, source: "return", ...(session ? {} : { reason: "session_unreadable" }) });
      return Response.redirect(`${url.origin}/pricing/?canceled=1`, 302);
    }
    if (!plan) return err("unknown_plan", 400);
    // The return from the hosted page: recorded here whatever the landing
    // page's marker (/?upgraded=) did, so no completed checkout is lost.
    await storeEvent(db, request, "checkout_completed", { plan: plan.id, amount_usd: session.amount_total != null ? session.amount_total / 100 : plan.price_usd, session_id: sessionId, source: "return" });
    const customerId = typeof session.customer === "string" ? session.customer : session.customer?.id;
    const amountUsd = session.amount_total != null ? session.amount_total / 100 : plan.price_usd;
    // Idempotent: the unique stripe_event_id keeps a retried return from
    // recording the purchase twice.
    await db
      .prepare(
        `INSERT INTO shipsite_orders (id, user_id, stripe_event_id, kind, tier, amount_usd, status)
         VALUES (?, ?, ?, 'purchase', ?, ?, 'active')
         ON CONFLICT(stripe_event_id) DO NOTHING`
      )
      .bind(crypto.randomUUID(), user?.id ?? null, sessionId, plan.tier, amountUsd)
      .run();
    const setHeaders = new Headers({ location: `/?upgraded=${plan.tier}` });
    if (customerId) setHeaders.append("Set-Cookie", buyerSetCookie(customerId));
    if (user) {
      await db
        .prepare(
          `INSERT INTO shipsite_plans (user_id, tier, status, stripe_customer_id, updated_at)
           VALUES (?, ?, 'active', ?, ?)
           ON CONFLICT(user_id) DO UPDATE SET tier = excluded.tier, status = 'active',
             stripe_customer_id = COALESCE(excluded.stripe_customer_id, shipsite_plans.stripe_customer_id),
             updated_at = excluded.updated_at`
        )
        .bind(user.id, plan.tier, customerId ?? "", new Date().toISOString())
        .run();
    }
    return new Response(null, { status: 302, headers: setHeaders });
  }

  if (path === "/pay/cancel") {
    // Stripe's cancel_url: the visitor left the hosted page without paying.
    const sessionId = url.searchParams.get("session_id") ?? "";
    let planId = null;
    let status = null;
    if (sessionId) {
      try {
        const session = await stripe(env, `checkout/sessions/${sessionId}`);
        planId = session.metadata?.shipsite_tier_id ?? session.subscription_details?.metadata?.shipsite_tier_id ?? null;
        status = session.status ?? null;
        // A session that was in fact paid completes, it does not cancel.
        if (session.payment_status === "paid" || session.status === "complete") {
          return Response.redirect(`${url.origin}/api/pay/return?session_id=${encodeURIComponent(sessionId)}`, 302);
        }
      } catch {
        planId = null;
      }
    }
    await storeEvent(db, request, "checkout_cancelled", { plan: planId, session_id: sessionId, status, source: "cancel_url" });
    return Response.redirect(`${url.origin}/pricing/?canceled=1`, 302);
  }

  if (path === "/pay/portal") {
    if (!payState(env).keysBound) return Response.redirect(`${url.origin}/pricing/`, 302);
    const customerId = await resolveCustomerId(db, request, user);
    if (!customerId) {
      if (!user) return Response.redirect(`${url.origin}/api/auth/google/start?returnTo=${encodeURIComponent("/api/pay/portal")}`, 302);
      if ((request.headers.get("accept") || "").includes("text/html")) return Response.redirect(`${url.origin}/pricing/?no_subscription=1`, 302);
      return err("no_purchase", 401);
    }
    const session = await stripe(env, "billing_portal/sessions", {
      customer: customerId,
      return_url: `${url.origin}/pricing/`,
    });
    // A link on the pricing page and in the account menu: the browser goes on
    // to the hosted portal, never to a JSON body.
    if ((request.headers.get("accept") || "").includes("text/html")) return Response.redirect(session.url, 303);
    return json({ url: session.url });
  }

  if (path === "/pay/webhook") return handleWebhook(request, env, db);

  return err("not_found", 404);
}

// Stripe signs each webhook delivery; a delivery whose signature is not the
// endpoint's own is refused before anything is granted.
export async function verifyStripeSignature(request, env, body) {
  const secret = env.STRIPE_WEBHOOK_SECRET || env.PAYMENT_WEBHOOK_SECRET || "";
  if (!secret) return "webhook_secret_missing";
  const sig = request.headers.get("stripe-signature") ?? "";
  let parts = {};
  try { parts = Object.fromEntries(sig.split(",").map((p) => p.split("="))); } catch { parts = {}; }
  const v1 = parts.v1 ?? "";
  if (!/^([0-9a-f]{64})$/.test(v1)) return "bad_signature";
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${parts.t ?? ""}.${body}`)));
  const got = [...mac].map((x) => x.toString(16).padStart(2, "0")).join("");
  let diff = 0;
  for (let i = 0; i < 64; i += 1) diff |= got.charCodeAt(i) ^ v1.charCodeAt(i);
  return diff === 0 ? null : "bad_signature";
}

async function handleWebhook(request, env, db) {
  const body = await request.text();
  const bad = await verifyStripeSignature(request, env, body);
  if (bad) return err(bad, 400);
  let event;
  try { event = JSON.parse(body); } catch { return err("bad_payload", 400); }
  const type = event?.type ?? "";
  const obj = event?.data?.object ?? {};
  const eventId = typeof event.id === "string" ? event.id : "";

  // A retried delivery is answered, never applied twice.
  if (eventId) {
    const seen = await db.prepare(`INSERT INTO webhook_events (id) VALUES (?) ON CONFLICT(id) DO NOTHING`).bind(eventId).run();
    if (!seen.meta.changes) return json({ received: true, duplicate: true });
  }

  if (type === "checkout.session.completed") {
    const planId = obj.metadata?.shipsite_tier_id ?? obj.subscription_details?.metadata?.shipsite_tier_id;
    const plan = PLANS[planId];
    const customerId = typeof obj.customer === "string" ? obj.customer : obj.customer?.id;
    if (plan && customerId) {
      // The buyer's account: the signed-in user the checkout was made for,
      // else an existing account with the paid email. Nobody is created here.
      let userId = typeof obj.client_reference_id === "string" ? obj.client_reference_id : null;
      if (userId && !(await db.prepare(`SELECT id FROM users WHERE id = ?`).bind(userId).first())) userId = null;
      const email = obj.customer_details?.email ?? null;
      if (!userId && email) {
        const row = await db.prepare(`SELECT id FROM users WHERE email = ?`).bind(email).first();
        userId = row?.id ?? null;
      }
      if (userId) {
        await db
          .prepare(
            `INSERT INTO shipsite_plans (user_id, tier, status, stripe_customer_id, updated_at)
             VALUES (?, ?, 'active', ?, ?)
             ON CONFLICT(user_id) DO UPDATE SET tier = excluded.tier, status = 'active',
               stripe_customer_id = excluded.stripe_customer_id,
               updated_at = excluded.updated_at`
          )
          .bind(userId, plan.tier, customerId, new Date().toISOString())
          .run();
      }
      await db
        .prepare(
          `INSERT INTO shipsite_orders (id, user_id, stripe_event_id, kind, tier, amount_usd, status)
           VALUES (?, ?, ?, 'purchase', ?, ?, 'active')
           ON CONFLICT(stripe_event_id) DO NOTHING`
        )
        .bind(crypto.randomUUID(), userId, eventId || obj.id || crypto.randomUUID(), plan.tier, (obj.amount_total ?? plan.price_usd * 100) / 100)
        .run();
      // A real paid session always completes the funnel, even when the buyer
      // closed the tab before Stripe's return URL, and also when no account
      // could be matched above.
      await storeEvent(db, request, "checkout_completed", { plan: plan.id, amount_usd: (obj.amount_total ?? plan.price_usd * 100) / 100, source: "webhook" });
    } else if (planId || obj.id) {
      await storeEvent(db, request, "checkout_completed", { plan: planId ?? null, amount_usd: obj.amount_total != null ? obj.amount_total / 100 : null, source: "webhook" });
    }
  }

  if (type === "checkout.session.expired") {
    const planId = obj.metadata?.shipsite_tier_id ?? obj.subscription_details?.metadata?.shipsite_tier_id ?? null;
    const recoveryUrl = obj.after_expiration?.recovery?.url ?? null;
    const consented = Boolean(recoveryUrl);
    // One recovery record per abandoned session. The URL exists only when the
    // buyer consented to promotions on Stripe's page; we never email it.
    await storeEvent(db, request, "checkout_abandoned", {
      plan: planId,
      session_id: obj.id ?? null,
      recovery_url: recoveryUrl,
      consented,
      expires_at: obj.expires_at ?? null,
      source: "webhook",
    });
    if (consented) {
      await storeEvent(db, request, "checkout_recovery", {
        plan: planId,
        session_id: obj.id ?? null,
        recovery_url: recoveryUrl,
        source: "webhook",
      });
    }
  }

  if (type === "customer.subscription.deleted") {
    const customerId = typeof obj.customer === "string" ? obj.customer : obj.customer?.id;
    if (customerId) {
      await db.prepare(`UPDATE shipsite_plans SET tier = 'free', status = 'canceled' WHERE stripe_customer_id = ?`).bind(customerId).run();
      await db
        .prepare(
          `UPDATE shipsite_orders SET status = 'canceled'
           WHERE kind = 'purchase' AND status = 'active'
             AND user_id IN (SELECT user_id FROM shipsite_plans WHERE stripe_customer_id = ?)`
        )
        .bind(customerId)
        .run();
    }
  }

  return json({ ok: true });
}

export async function buyerSession(db, request, env) {
  return sessionUser(db, request);
}

export function buyerCookieName(request) {
  return getCookie(request, "smt_buyer") ? "smt_buyer" : null;
}
