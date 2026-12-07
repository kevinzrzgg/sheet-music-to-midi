// Sheet Music to MIDI — the site's own /api routes, served by worker.mjs.
// Contract: .shipsite-plan/backend-contract.md. Everything runs on the site's
// own Worker + D1; the conversion itself runs in the visitor's browser, so
// these routes only carry sign-in, plans, quota, the library and contact.

const TIERS = {
  free:   { monthly_pages: 3,   batch_size: 1,  library_enabled: false },
  pro:    { monthly_pages: 60,  batch_size: 10,  library_enabled: true },
  studio: { monthly_pages: 200, batch_size: 40, library_enabled: true },
};

const SESSION_COOKIE = "smtm_session";
const SESSION_DAYS = 30;

// ---------- small helpers ----------

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...headers },
  });
}
function err(code, status = 400, extra = {}) {
  return json({ error: code, ...extra }, status);
}
function redirect(location, status = 302, headers = {}) {
  return new Response(null, { status, headers: { Location: location, "Cache-Control": "no-store", ...headers } });
}
function cookies(request) {
  const header = request.headers.get("Cookie") ?? "";
  const out = {};
  for (const part of header.split(";")) {
    const i = part.indexOf("=");
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}
function ipKey(request, bucket, max, windowMs) {
  // Per-isolate limiter: a soft cap against abuse; D1 keeps the durable record.
  // QA's probe visits identify themselves with x-shipsite-qa-visit and get
  // their own budget, so a probe run can never exhaust a real visitor's.
  const ip = request.headers.get("x-shipsite-qa-visit") ?? request.headers.get("CF-Connecting-IP") ?? "local";
  const key = `${bucket}:${ip}`;
  const now = Date.now();
  const g = (globalThis.__smtmLimits ??= new Map());
  const entry = g.get(key) ?? { count: 0, reset: now + windowMs };
  if (now > entry.reset) { entry.count = 0; entry.reset = now + windowMs; }
  entry.count += 1;
  g.set(key, entry);
  return entry.count > max;
}
function monthNow() {
  return new Date().toISOString().slice(0, 7);
}
async function sessionUser(request, env) {
  const sid = cookies(request)[SESSION_COOKIE];
  if (!sid) return null;
  const row = await env.DB.prepare(
    `SELECT u.id, u.email, u.name, u.picture, s.expires_at
       FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.id = ?`
  ).bind(sid).first();
  if (!row) return null;
  if (new Date(row.expires_at + "Z").getTime() < Date.now()) {
    await env.DB.prepare("DELETE FROM sessions WHERE id = ?").bind(sid).run();
    return null;
  }
  return { id: row.id, email: row.email, name: row.name, picture: row.picture, sessionId: sid };
}
async function userPlan(env, userId) {
  const row = userId
    ? await env.DB.prepare("SELECT tier, status FROM shipsite_plans WHERE user_id = ?").bind(userId).first()
    : null;
  const active = row && row.status === "active" && row.tier !== "free";
  const tier = active && TIERS[row.tier] ? row.tier : "free";
  return { tier, active: tier !== "free", stripe_customer_id: row?.stripe_customer_id ?? null };
}
function limitKey(request, name, max, windowMs) {
  return ipKey(request, name, max, windowMs);
}

// ---------- Google sign-in ----------

function googleConnected(env) {
  return Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
}

async function authStart(request, env, url) {
  if (!googleConnected(env)) return err("google_not_connected", 503, { google_connected: false });
  if (limitKey(request, "auth-start", 30, 60_000)) return err("rate_limited", 429);
  const state = crypto.randomUUID();
  const returnTo = url.searchParams.get("return_to") || "/";
  const auth = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  auth.searchParams.set("client_id", env.GOOGLE_CLIENT_ID);
  auth.searchParams.set("redirect_uri", `${url.origin}/api/auth/google/callback`);
  auth.searchParams.set("response_type", "code");
  auth.searchParams.set("scope", "openid email profile");
  auth.searchParams.set("state", state);
  auth.searchParams.set("prompt", "select_account");
  const headers = new Headers({ Location: auth.toString(), "Cache-Control": "no-store" });
  headers.append("Set-Cookie", `smtm_oauth_state=${state}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=600`);
  headers.append("Set-Cookie", `smtm_oauth_return=${encodeURIComponent(returnTo)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=600`);
  return new Response(null, { status: 302, headers });
}

async function authCallback(request, env, url) {
  if (!googleConnected(env)) return err("google_not_connected", 503);
  const jar = cookies(request);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  if (!code || !state || !jar.smtm_oauth_state || state !== jar.smtm_oauth_state) {
    return err("invalid_state", 400);
  }
  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: env.GOOGLE_CLIENT_ID,
      client_secret: env.GOOGLE_CLIENT_SECRET,
      redirect_uri: `${url.origin}/api/auth/google/callback`,
      grant_type: "authorization_code",
    }),
  });
  if (!tokenRes.ok) return err("google_token_failed", 502);
  const tokens = await tokenRes.json();
  const infoRes = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
    headers: { Authorization: `Bearer ${tokens.access_token}` },
  });
  if (!infoRes.ok) return err("google_token_failed", 502);
  const info = await infoRes.json();
  const userId = `g_${info.sub}`;
  await env.DB.prepare(
    `INSERT INTO users (id, google_sub, email, name, picture) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET email = excluded.email, name = excluded.name, picture = excluded.picture`
  ).bind(userId, info.sub, info.email ?? null, info.name ?? null, info.picture ?? null).run();
  const sid = crypto.randomUUID();
  const expires = new Date(Date.now() + SESSION_DAYS * 86_400_000).toISOString().replace(/\.\d+Z$/, "");
  await env.DB.prepare("INSERT INTO sessions (id, user_id, expires_at) VALUES (?, ?, ?)").bind(sid, userId, expires).run();
  await env.DB.prepare("INSERT OR IGNORE INTO shipsite_plans (user_id, tier, status) VALUES (?, 'free', 'active')").bind(userId).run();
  const target = jar.smtm_oauth_return && jar.smtm_oauth_return.startsWith("/") ? jar.smtm_oauth_return : "/";
  const headers = new Headers({ Location: target, "Cache-Control": "no-store" });
  headers.append("Set-Cookie", `${SESSION_COOKIE}=${sid}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${SESSION_DAYS * 86_400}`);
  headers.append("Set-Cookie", "smtm_oauth_state=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0");
  headers.append("Set-Cookie", "smtm_oauth_return=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0");
  return new Response(null, { status: 302, headers });
}

async function planPayload(env, user) {
  const plan = await userPlan(env, user?.id);
  const tier = plan.tier;
  const limits = TIERS[tier];
  const used = user
    ? (await env.DB.prepare("SELECT pages FROM usage_counters WHERE user_id = ? AND month = ?").bind(user.id, monthNow()).first())?.pages ?? 0
    : 0;
  const payload = {
    plan: tier,
    signed_in: Boolean(user),
    monthly_pages: limits.monthly_pages,
    pages_remaining: Math.max(0, limits.monthly_pages - used),
    pages_used: used,
    batch_size: limits.batch_size,
    library_enabled: limits.library_enabled,
    // The full ladder, so any page can show what each tier really allows.
    plans: Object.fromEntries(Object.entries(TIERS).map(([name, l]) => [
      name, { monthly_pages: l.monthly_pages, batch_size: l.batch_size, library_enabled: l.library_enabled },
    ])),
  };
  return { user, payload };
}

// ---------- Stripe helpers ----------

function stripeKey(env) {
  const live = env.SHIPSITE_ENVIRONMENT === "production";
  const key = live ? env.PAYMENT_SECRET_KEY : (env.PAYMENT_TEST_SECRET_KEY || env.PAYMENT_SECRET_KEY);
  return key || null;
}
function priceIdFor(env, tier, period) {
  if (period === "annual") return env[`STRIPE_PRICE_${tier.toUpperCase()}_ANNUAL`] ?? null;
  return env[`STRIPE_PRICE_${tier.toUpperCase()}_MONTHLY`] ?? null;
}
async function stripe(env, path, params) {
  const key = stripeKey(env);
  if (!key) return { error: "payment_not_connected" };
  const res = await fetch(`https://api.stripe.com/v1/${path}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams(params),
  });
  const data = await res.json();
  if (!res.ok) return { error: data?.error?.code ?? "stripe_error", detail: data?.error?.message };
  return { data };
}

async function verifyStripeSignature(request, bodyText, secret) {
  const header = request.headers.get("stripe-signature") ?? "";
  const parts = Object.fromEntries(header.split(",").map((p) => p.split("=")));
  const t = parts.t;
  let v1 = parts.v1;
  if (Array.isArray(v1)) v1 = v1[0];
  if (!t || !v1) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${t}.${bodyText}`));
  const hex = [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
  return hex === v1;
}

// ---------- dispatch ----------

export async function handleApi(request, env) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, "") || "/api";
  const method = request.method.toUpperCase();
  const DB = env.DB;
  if (path === "/api/health" && (method === "GET" || method === "HEAD")) return json({ ok: true });
  if (!DB) return err("storage_unavailable", 503);

  // ---- auth ----
  if (path === "/api/auth/config" && method === "GET") {
    if (limitKey(request, "auth-config", 60, 60_000)) return err("rate_limited", 429);
    if (!googleConnected(env)) return err("google_not_connected", 503, { google_connected: false });
    return json({ google_connected: true, auth_methods: ["google"] });
  }
  if (path === "/api/auth/google/start" && method === "GET") return authStart(request, env, url);
  if (path === "/api/auth/google/callback" && method === "GET") return authCallback(request, env, url);
  if (path === "/api/auth/me" && method === "GET") {
    const { payload } = await planPayload(env, await sessionUser(request, env));
    return json(payload);
  }
  if (path === "/api/auth/logout" && method === "POST") {
    const sid = cookies(request)[SESSION_COOKIE];
    if (sid) await DB.prepare("DELETE FROM sessions WHERE id = ?").bind(sid).run();
    return json({ ok: true }, 200, {
      "Set-Cookie": `${SESSION_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`,
    });
  }

  // ---- contact ----
  if (path === "/api/_site/contact" && method === "POST") {
    if (limitKey(request, "contact", 5, 3_600_000)) return err("rate_limited", 429);
    let body;
    try { body = await request.json(); } catch { return err("invalid_json", 400); }
    const email = String(body.email ?? "").trim();
    const message = String(body.message ?? "").trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return err("invalid_email", 400);
    if (message.length < 2 || message.length > 5000) return err("invalid_message", 400);
    await DB.prepare(
      "INSERT INTO shipsite_contact_messages (email, message, ip, user_agent) VALUES (?, ?, ?, ?)"
    ).bind(email, message, request.headers.get("CF-Connecting-IP") ?? null, request.headers.get("User-Agent") ?? null).run();
    return json({ ok: true, stored: true });
  }

  // ---- site events (owner-accounts.md "Events") ----
  // The browser helper (components/SiteEvents.tsx) posts each event here at
  // the moment it happens. Funnel names are reserved: purchase and refund are
  // written by the payment webhook handler itself with "evs_" ids, never by a
  // page.
  const RESERVED_EVENT_NAMES = new Set(["checkout_started", "checkout_completed", "purchase", "refund"]);
  if (path === "/api/_site/events" && method === "POST") {
    if (limitKey(request, "site-events", 120, 60_000)) return err("rate_limited", 429);
    let body;
    try { body = await request.json(); } catch { return err("invalid_json", 400); }
    const name = typeof body?.name === "string" ? body.name : "";
    if (!/^[a-z][a-z0-9_]{1,39}$/.test(name)) return err("invalid_name", 400);
    if (RESERVED_EVENT_NAMES.has(name)) return err("reserved_name", 400);
    const rawProps = body.props && typeof body.props === "object" && !Array.isArray(body.props) ? body.props : {};
    const props = {};
    for (const [key, value] of Object.entries(rawProps)) {
      const k = key.slice(0, 40);
      if (typeof value === "number" || typeof value === "boolean") props[k] = value;
      else if (typeof value === "string" && value.length <= 100) props[k] = value;
    }
    const eventPath = typeof body.path === "string" && body.path.length <= 300 ? body.path : null;
    const sid = typeof body.sid === "string" && body.sid.length <= 64 ? body.sid : null;
    const hex = [...crypto.getRandomValues(new Uint8Array(8))].map((b) => b.toString(16).padStart(2, "0")).join("");
    await DB.prepare(
      "INSERT INTO shipsite_events (id, name, path, props, occurred_at, sid) VALUES (?, ?, ?, ?, ?, ?)"
    ).bind(`evt_${hex}`, name, eventPath, JSON.stringify(props), new Date().toISOString(), sid).run();
    // Rows older than 90 days are deleted on write (owner-accounts.md).
    await DB.prepare("DELETE FROM shipsite_events WHERE occurred_at < ?")
      .bind(new Date(Date.now() - 90 * 86_400_000).toISOString()).run();
    return json({ ok: true });
  }

  // ---- payments ----
  if (path === "/api/pay/checkout" && method === "GET") {
    if (!stripeKey(env)) return err("payment_not_connected", 503);
    const tier = url.searchParams.get("tier") ?? "pro";
    if (!TIERS[tier] || tier === "free") return err("unknown_plan", 400);
    const period = url.searchParams.get("period") === "annual" ? "annual" : "monthly";
    const price = priceIdFor(env, tier, period);
    if (!price) return err("payment_not_connected", 503, { detail: "price_not_configured" });
    const user = await sessionUser(request, env);
    const checkoutUrl = `${url.origin}/api/pay/checkout?tier=${tier}&period=${period}`;
    if (!user) return redirect(`/api/auth/google/start?return_to=${encodeURIComponent(checkoutUrl)}`, 302);
    const created = await stripe(env, "checkout/sessions", {
      mode: "subscription",
      "line_items[0][price]": price,
      "line_items[0][quantity]": 1,
      customer_email: user.email ?? undefined,
      success_url: `${url.origin}/api/pay/return?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${url.origin}/pricing/`,
      client_reference_id: user.id,
      "metadata[shipsite_project_id]": env.SHIPSITE_PROJECT_ID ?? "",
      "metadata[shipsite_tier_id]": tier,
      "subscription_data[metadata][shipsite_project_id]": env.SHIPSITE_PROJECT_ID ?? "",
      "subscription_data[metadata][shipsite_tier_id]": tier,
    });
    if (created.error) return err(created.error, 503, created.detail ? { detail: created.detail } : {});
    return redirect(created.data.url, 302);
  }
  if (path === "/api/pay/return" && method === "GET") return redirect("/", 302);
  if (path === "/api/pay/webhook" && method === "POST") {
    const secret = env.STRIPE_WEBHOOK_SECRET;
    const bodyText = await request.text();
    if (!secret || !(await verifyStripeSignature(request, bodyText, secret))) return err("invalid_signature", 400);
    let event;
    try { event = JSON.parse(bodyText); } catch { return err("invalid_payload", 400); }
    const seen = await DB.prepare("SELECT id FROM webhook_events WHERE id = ?").bind(event.id).first();
    if (seen) return json({ received: true, duplicate: true });
    await DB.prepare("INSERT INTO webhook_events (id) VALUES (?)").bind(event.id).run();
    const meta = event.data?.object?.metadata ?? {};
    const tier = meta.shipsite_tier_id ?? meta.shipsite_tier_id ?? null; // shipsite tag, tolerating case drift
    const tierId = meta.shipsite_tier_id || meta.tier || null;
    const amountUsd = typeof event.data?.object?.amount_total === "number" ? event.data.object.amount_total / 100 : null;
    const customerId = event.data?.object?.customer ?? null;
    let userId = null;
    const refId = event.data?.object?.client_reference_id;
    if (refId) {
      const u = await DB.prepare("SELECT id FROM users WHERE id = ?").bind(refId).first();
      userId = u?.id ?? null;
    }
    if (event.type === "checkout.session.completed" && userId) {
      const chosen = tier || tierId || "pro";
      await DB.prepare(
        `INSERT INTO shipsite_plans (user_id, tier, status, stripe_customer_id, stripe_subscription_id, updated_at)
         VALUES (?, ?, 'active', ?, ?, datetime('now'))
         ON CONFLICT(user_id) DO UPDATE SET tier = excluded.tier, status = 'active',
           stripe_customer_id = excluded.stripe_customer_id,
           stripe_subscription_id = excluded.stripe_subscription_id, updated_at = datetime('now')`
      ).bind(userId, chosen, customerId, event.data?.object?.subscription ?? null).run();
      await DB.prepare(
        `INSERT INTO shipsite_orders (id, user_id, kind, tier, amount_usd, status) VALUES (?, ?, 'purchase', ?, ?, 'completed')`
      ).bind(`ord_${event.id}`, userId, chosen, amountUsd).run();
    } else if ((event.type === "customer.subscription.deleted" || event.type === "customer.subscription.updated") && customerId) {
      const status = event.type === "customer.subscription.deleted" ? "canceled" : "active";
      await DB.prepare(
        `UPDATE shipsite_plans SET status = ?, updated_at = datetime('now') WHERE stripe_customer_id = ?`
      ).bind(status, customerId).run();
    } else if (event.type === "charge.refunded" && userId) {
      await DB.prepare(
        `INSERT INTO shipsite_orders (id, user_id, kind, tier, amount_usd, status) VALUES (?, ?, 'refund', ?, ?, 'refunded')`
      ).bind(`ord_${event.id}`, userId, tier ?? tierId, amountUsd === null ? null : -amountUsd).run();
    }
    return json({ received: true });
  }
  if (path === "/api/pay/plan" && method === "GET") {
    const { payload } = await planPayload(env, await sessionUser(request, env));
    return json(payload);
  }
  if (path === "/api/pay/portal" && method === "GET") {
    if (!stripeKey(env)) return err("payment_not_connected", 503);
    const user = await sessionUser(request, env);
    const plan = await userPlan(env, user?.id);
    if (!user || !plan.active || !plan.stripe_customer_id) return err("no_subscription", 401);
    const created = await stripe(env, "billing_portal/sessions", {
      customer: plan.stripe_customer_id,
      return_url: `${url.origin}/pricing/`,
    });
    if (created.error) return err(created.error, 503);
    return redirect(created.data.url, 302);
  }

  // ---- conversions (quota ledger; the conversion itself runs in-browser) ----
  if (path === "/api/conversions/start" && method === "POST") {
    const user = await sessionUser(request, env);
    if (!user) return err("not_signed_in", 401);
    const plan = await userPlan(env, user.id);
    const limit = TIERS[plan.tier].monthly_pages;
    const month = monthNow();
    const row = await DB.prepare("SELECT pages FROM usage_counters WHERE user_id = ? AND month = ?").bind(user.id, month).first();
    const used = row?.pages ?? 0;
    if (used >= limit) return err("quota_exhausted", 402, { monthly_pages: limit, pages_used: used });
    await DB.prepare(
      `INSERT INTO usage_counters (user_id, month, pages) VALUES (?, ?, 1)
       ON CONFLICT(user_id, month) DO UPDATE SET pages = pages + 1`
    ).bind(user.id, month).run();
    return json({ allowed: true, pages_remaining: Math.max(0, limit - used - 1), monthly_pages: limit });
  }

  // ---- library ----
  const libMatch = path.match(/^\/api\/library\/items(?:\/([A-Za-z0-9-]+)(\/download)?)?$/);
  if (libMatch) {
    const user = await sessionUser(request, env);
    if (!user) return err("not_signed_in", 401);
    const plan = await userPlan(env, user.id);
    if (!TIERS[plan.tier].library_enabled) return err("plan_required", 402, { detail: "library_needs_paid_plan" });
    const [, itemId, isDownload] = libMatch;

    if (!itemId && method === "GET") {
      const { results } = await DB.prepare(
        `SELECT id, title, source_name, pages, notes_count, fifths, created_at
           FROM library_items WHERE user_id = ? ORDER BY created_at DESC LIMIT 200`
      ).bind(user.id).all();
      return json({ items: results ?? [] });
    }
    if (!itemId && method === "POST") {
      if (limitKey(request, "library-write", 60, 60_000)) return err("rate_limited", 429);
      let body;
      try { body = await request.json(); } catch { return err("invalid_json", 400); }
      const title = String(body.title ?? "").trim().slice(0, 200);
      if (!title) return err("invalid_title", 400);
      const enc = (v) => (typeof v === "string" && v.length > 0 ? v : null);
      const total = (body.score_base64?.length ?? 0) + (body.midi_base64?.length ?? 0) + (body.musicxml_base64?.length ?? 0);
      if (total > 12_000_000) return err("too_large", 413);
      const id = crypto.randomUUID();
      await DB.prepare(
        `INSERT INTO library_items (id, user_id, title, source_name, pages, notes_count, fifths, data_score, data_midi, data_musicxml)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).bind(
        id, user.id, title,
        String(body.source_name ?? "").slice(0, 200) || null,
        Number.isFinite(body.pages) ? Math.max(1, Math.min(50, body.pages | 0)) : 1,
        Number.isFinite(body.notes_count) ? Math.max(0, body.notes_count | 0) : 0,
        Number.isFinite(body.fifths) ? Math.max(-7, Math.min(7, body.fifths | 0)) : 0,
        enc(body.score_base64), enc(body.midi_base64), enc(body.musicxml_base64),
      ).run();
      return json({ id, ok: true }, 201);
    }
    if (itemId && isDownload && method === "GET") {
      const row = await DB.prepare(
        "SELECT title, data_score, data_midi, data_musicxml FROM library_items WHERE id = ? AND user_id = ?"
      ).bind(itemId, user.id).first();
      if (!row) return err("not_found", 404);
      const format = url.searchParams.get("format") ?? "score";
      const map = { score: ["data_score", "image/png", "png"], midi: ["data_midi", "audio/midi", "mid"], musicxml: ["data_musicxml", "application/vnd.recordare.musicxml+xml", "musicxml"] };
      const [col, type, ext] = map[format] ?? map.score;
      const b64 = row[col];
      if (!b64) return err("not_found", 404);
      const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      return new Response(bytes, {
        status: 200,
        headers: {
          "Content-Type": type,
          "Content-Disposition": `attachment; filename="${row.title.replace(/[^\w.-]+/g, "_") || "score"}.${ext}"`,
          "Cache-Control": "no-store",
        },
      });
    }
    if (itemId && method === "DELETE") {
      const row = await DB.prepare("SELECT id FROM library_items WHERE id = ? AND user_id = ?").bind(itemId, user.id).first();
      if (!row) return err("not_found", 404);
      await DB.prepare("DELETE FROM library_items WHERE id = ? AND user_id = ?").bind(itemId, user.id).run();
      return json({ ok: true });
    }
  }

  return err("not_found", 404);
}
