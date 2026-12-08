// Sheet Music to MIDI — the plan's tiers and Stripe payment routes.
// Contract: .shipsite/plan/backend-contract.md. Keys and price ids are picked
// by the environment ([env.preview] test, [env.production] live), never by
// which keys happen to be present.
import { json, err, getCookie, buyerCookie, buyerSetCookie, sessionUser, monthPeriod } from "./util.mjs";

export const PLANS = {
  free: {
    id: "free", tier: "free", name: "Free", price_usd: 0, period: "month",
    pages_limit: 3, batch_max: 1, library_autosave: false, midi_download: true,
    musicxml_download: true,
  },
  pro: {
    id: "pro", tier: "pro", name: "Pro", price_usd: 6, period: "month",
    pages_limit: 60, batch_max: 10, library_autosave: true, midi_download: true,
    musicxml_download: true, intro_price_usd: 1, intro_applies_to: "first month, new customers only",
  },
  "pro-annual": {
    id: "pro-annual", tier: "pro", name: "Pro annual", price_usd: 60, period: "year",
    pages_limit: 60, batch_max: 10, library_autosave: true, midi_download: true,
    musicxml_download: true,
  },
  studio: {
    id: "studio", tier: "studio", name: "Studio", price_usd: 15, period: "month",
    pages_limit: 200, batch_max: 40, library_autosave: true, midi_download: true,
    musicxml_download: true, intro_price_usd: 1, intro_applies_to: "first month, new customers only",
  },
  "studio-annual": {
    id: "studio-annual", tier: "studio", name: "Studio annual", price_usd: 150, period: "year",
    pages_limit: 200, batch_max: 40, library_autosave: true, midi_download: true,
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
export async function entitlement(db, request, user) {
  if (user) {
    const row = await db
      .prepare(`SELECT tier, stripe_customer_id FROM shipsite_plans WHERE user_id = ?`)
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
      .prepare(`SELECT tier, user_id FROM shipsite_plans WHERE stripe_customer_id = ?`)
      .bind(buyer)
      .first();
    if (row && row.tier !== "free" && PLANS[row.tier]) return { tier: row.tier, customerId: buyer, userId: row.user_id };
  }
  return { tier: "free", customerId: null, userId: null };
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
      plan: plan.id,
      signed_in: Boolean(user),
      monthly_pages: plan.pages_limit,
      pages_remaining: Math.max(0, plan.pages_limit - used),
      pages_used: used,
      batch_size: plan.batch_max ?? 1,
      library_enabled: Boolean(plan.library_autosave),
      plans: Object.values(PLANS).map((p) => ({ id: p.id, price_usd: p.price_usd, period: p.period })),
    });
  }

  if (path === "/pay/status") return json(payState(env));

  if (path === "/pay/checkout") {
    if (!payState(env).keysBound) return Response.redirect(`${url.origin}/pricing/`, 302);
    const planId = url.searchParams.get("plan") ?? "";
    const plan = PLANS[planId];
    if (!plan || plan.id === "free") return err("unknown_plan", 400);
    const priceId = env[PRICE_VAR[plan.id]];
    if (!priceId) return err("price_missing", 500, { detail: plan.id });
    const origin = url.origin;
    const params = {
      mode: "subscription",
      "line_items[0][price]": priceId,
      "line_items[0][quantity]": "1",
      success_url: `${origin}/api/pay/return?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/pricing/?canceled=1`,
      "metadata[shipsite_tier_id]": plan.id,
      "subscription_data[metadata][shipsite_tier_id]": plan.id,
    };
    if (user?.id) params.client_reference_id = user.id;
    if (user?.email) params.customer_email = user.email;
    // The intro price ($1 first month) rides a coupon restricted to a
    // customer's first transaction, so a returning buyer never gets it twice.
    if (plan.intro_price_usd && env.STRIPE_COUPON_FIRST_MONTH) {
      // First-time customers only: a customer that already has an invoice
      // (has paid before) is sent to checkout without the intro coupon.
      const customerId = await resolveCustomerId(db, request, user);
      let hasPaid = false;
      if (customerId) {
        try {
          const invoices = await stripe(env, `invoices?customer=${encodeURIComponent(customerId)}&limit=1`);
          hasPaid = invoices.data?.length > 0;
        } catch { hasPaid = false; }
      }
      if (!hasPaid) params["discounts[0][coupon]"] = env.STRIPE_COUPON_FIRST_MONTH;
    }
    const session = await stripe(env, "checkout/sessions", params);
    // The checkout link is an anchor the visitor navigates to, so the answer
    // is a redirect to Stripe's hosted page, not JSON.
    return new Response(null, {
      status: 302,
      headers: { Location: session.url },
    });
  }

  if (path === "/pay/return") {
    const sessionId = url.searchParams.get("session_id");
    if (!sessionId) return err("missing_session", 400);
    const session = await stripe(env, `checkout/sessions/${sessionId}`);
    if (session.payment_status !== "paid" && session.status !== "complete") {
      return err("checkout_incomplete", 402);
    }
    const planId = session.metadata?.shipsite_tier_id ?? session.subscription_details?.metadata?.shipsite_tier_id;
    const plan = PLANS[planId];
    if (!plan) return err("unknown_plan", 400);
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

  if (path === "/pay/portal") {
    if (!payState(env).keysBound) return Response.redirect(`${url.origin}/pricing/`, 302);
    const customerId = await resolveCustomerId(db, request, user);
    if (!customerId) return err("no_purchase", 401);
    const session = await stripe(env, "billing_portal/sessions", {
      customer: customerId,
      return_url: `${url.origin}/pricing/`,
    });
    return json({ url: session.url });
  }

  if (path === "/pay/webhook") return handleWebhook(request, env, db);

  return err("not_found", 404);
}

async function handleWebhook(request, env, db) {
  const secret = env.PAYMENT_WEBHOOK_SECRET;
  const body = await request.text();
  if (secret) {
    const sig = request.headers.get("stripe-signature") ?? "";
    const parts = Object.fromEntries(sig.split(",").map((p) => p.split("=")));
    const signed = `${parts.t ?? ""}.${body}`;
    const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(signed));
    const hex = [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, "0")).join("");
    if (hex !== parts.v1) return err("bad_signature", 400);
  }
  let event;
  try { event = JSON.parse(body); } catch { return err("bad_payload", 400); }
  const type = event?.type ?? "";
  const obj = event?.data?.object ?? {};

  if (type === "checkout.session.completed") {
    if (event?.id) {
      await db.prepare(`INSERT INTO webhook_events (id) VALUES (?) ON CONFLICT(id) DO NOTHING`).bind(event.id).run();
    }
    const planId = obj.metadata?.shipsite_tier_id;
    const plan = PLANS[planId];
    const customerId = typeof obj.customer === "string" ? obj.customer : obj.customer?.id;
    if (plan && customerId) {
      // Find or create the buyer's account by the checkout email, then grant
      // the tier on their shipsite_plans row (a signed-out buyer keeps their
      // plan through the smt_buyer cookie and this same row).
      let userId = null;
      const email = obj.customer_details?.email ?? null;
      if (email) {
        let row = await db.prepare(`SELECT id FROM users WHERE email = ?`).bind(email).first();
        if (!row) {
          const id = crypto.randomUUID();
          await db.prepare(`INSERT INTO users (id, email) VALUES (?, ?)`).bind(id, email).run();
          row = { id };
        }
        userId = row.id;
        await db
          .prepare(
            `INSERT INTO shipsite_plans (user_id, tier, status, stripe_customer_id, updated_at)
             VALUES (?, ?, 'active', ?, ?)
             ON CONFLICT(user_id) DO UPDATE SET tier = excluded.tier, status = 'active',
               stripe_customer_id = COALESCE(excluded.stripe_customer_id, shipsite_plans.stripe_customer_id),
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
        .bind(crypto.randomUUID(), userId, event?.id ?? obj.id ?? crypto.randomUUID(), plan.tier, (obj.amount_total ?? plan.price_usd * 100) / 100)
        .run();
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
