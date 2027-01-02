// Sheet Music to MIDI — the site's own /api routes, served by worker.mjs.
// Contract: .shipsite/plan/backend-contract.md. The conversion itself runs in
// the visitor's browser (WASM OMR); these routes meter pages per month, keep
// the paid library, handle Google sign-in, the contact form and Waffo.
import { json, err, getCookie, rateLimit, monthPeriod, resetsAt, anonSubject, anonSetCookie, sessionUser, storeEvent } from "./util.mjs";
import { PLANS, payState, entitlement, handlePay, limitsFor, createCheckoutSession, recordCheckoutError, buyerIdentityOf, claimGuestEntitlement } from "./pay.mjs";
import { settleTrialTask, stableJobIdFromBody } from "./trial-task.mjs";

async function pagesUsed(db, subject) {
  const row = await db
    .prepare(`SELECT pages_used FROM quota_counters WHERE subject = ? AND period = ?`)
    .bind(subject, monthPeriod())
    .first();
  return row?.pages_used ?? 0;
}

// Page-pack accounting: packs credit pages to the signed-in buyer and are
// spent only after that month's plan allowance runs out (never expires).
async function packPagesRemaining(db, userId) {
  if (!db || !userId) return 0;
  const granted = await db
    .prepare(`SELECT COALESCE(SUM(pages), 0) AS pages FROM pack_grants WHERE user_id = ?`)
    .bind(userId)
    .first();
  const used = await db
    .prepare(`SELECT COALESCE(pages_used, 0) AS pages FROM pack_usage WHERE user_id = ?`)
    .bind(userId)
    .first();
  return Math.max(0, (granted?.pages ?? 0) - (used?.pages ?? 0));
}

function subjectFor(request, user, setCookie) {
  if (user?.id) return user.id;
  return anonSubject(request, setCookie);
}

function cookieHeader(setCookie) {
  return setCookie.value ? { "Set-Cookie": anonSetCookie(setCookie.value) } : {};
}

const CHECKOUT_PLANS = new Set(Object.keys(PLANS).filter(id => id !== "free"));

function pendingCheckoutPlan(request, returnTo) {
  const fromPath = String(returnTo || "").match(/[?&]plan=([a-z0-9-]+)/i);
  const fromCookie = getCookie(request, "smt_pending_checkout");
  const plan = fromPath?.[1] || fromCookie || "";
  return CHECKOUT_PLANS.has(plan) ? plan : "";
}

// Where sign-in returns: a same-site path only, never another origin or the
// sign-in's own routes.
function safeReturnTo(value) {
  return typeof value === "string" && /^\/(?!\/)[^\\\s]*$/.test(value) && !value.startsWith("/api/auth/") ? value : "";
}

/** Google callback success: both cookies on the redirect, appended so neither replaces the other. */
export function finishGoogleSignIn(sid, next) {
  const cookieHeaders = new Headers({ location: next || "/" });
  cookieHeaders.append("Set-Cookie", `smt_session=${sid}; Path=/; Max-Age=2592000; SameSite=Lax; Secure; HttpOnly`);
  cookieHeaders.append("Set-Cookie", "shipsite_session_hint=1; Path=/; Max-Age=2592000; SameSite=Lax; Secure");
  cookieHeaders.append("Set-Cookie", "smt_oauth_state=; Path=/; Max-Age=0; SameSite=Lax; Secure; HttpOnly");
  cookieHeaders.append("Set-Cookie", "smt_oauth_return=; Path=/; Max-Age=0; SameSite=Lax; Secure; HttpOnly");
  cookieHeaders.append("Set-Cookie", "smt_pending_checkout=; Path=/; Max-Age=0; SameSite=Lax; Secure");
  return new Response(null, { status: 302, headers: cookieHeaders });
}

// POST /api/quota — the contract's metering surface: a signed-in visitor
// spends the pages a page has already been read for. Anonymous browsers
// meter their free pages locally (localStorage) and get 401 here. Errors:
// 401 unauthorized, 422 invalid_pages, 402 quota_exhausted. Not idempotent
// by design: each call spends the pages it names.
async function quotaPost(request, env, db, user) {
  if (!rateLimit("quota-post", 30, 60_000)) return err("rate_limited", 429);
  if (!user) return err("unauthorized", 401);
  let body = {};
  try { body = await request.json(); } catch { body = {}; }
  const pages = Number(body?.pages);
  if (!Number.isInteger(pages) || pages < 1 || pages > 50) {
    return err("invalid_pages", 422, { detail: "pages must be an integer from 1 to 50" });
  }
  const ent = await entitlement(db, request, user);
  const plan = PLANS[ent.tier] ?? PLANS.free;
  const subject = ent.userId ?? user.id;
  const used = await pagesUsed(db, subject);
  const monthlyAvailable = Math.max(0, plan.pages_limit - used);
  const packRemaining = await packPagesRemaining(db, ent.userId);
  // The tool's own sample replay (body.sample, sample-page.png) is a demo, not
  // a customer job: report the current counters unchanged so the sample's
  // result and its exports never land in a customer's totals.
  if (body?.sample === true) {
    return json({
      ok: true,
      allowed: true,
      pages_used: used,
      pages_limit: plan.pages_limit,
      pages_remaining: Math.max(0, plan.pages_limit - used) + packRemaining,
      limit_reached: used >= plan.pages_limit,
    });
  }
  if (pages > monthlyAvailable + packRemaining) {
    return json(
      {
        allowed: false,
        pages_used: used,
        pages_limit: plan.pages_limit,
        pages_remaining: monthlyAvailable + packRemaining,
        pack_pages_remaining: packRemaining,
        limit_reached: true,
      },
      402
    );
  }
  // Monthly allowance first; page packs cover the rest (packs spend after
  // the monthly pages, and never expire).
  const fromMonthly = Math.min(monthlyAvailable, pages);
  const fromPack = pages - fromMonthly;
  if (fromMonthly > 0) {
    await db
      .prepare(
        `INSERT INTO quota_counters (subject, period, pages_used) VALUES (?, ?, ?)
         ON CONFLICT(subject, period) DO UPDATE SET pages_used = excluded.pages_used`
      )
      .bind(subject, monthPeriod(), used + fromMonthly)
      .run();
  }
  if (fromPack > 0) {
    await db
      .prepare(
        `INSERT INTO pack_usage (user_id, pages_used, updated_at) VALUES (?, ?, ?)
         ON CONFLICT(user_id) DO UPDATE SET
           pages_used = pack_usage.pages_used + excluded.pages_used,
           updated_at = excluded.updated_at`
      )
      .bind(ent.userId, fromPack, new Date().toISOString())
      .run();
  }
  const now = used + fromMonthly;
  const packLeft = Math.max(0, packRemaining - fromPack);
  // Production measurement: one server-only trial_task row per logical job
  // (backend/trial-task.mjs). Excluded: platform probes and QA visits
  // (x-shipsite-probe / x-shipsite-qa-visit), the tool's own sample page,
  // and a job id the client did not send. The settlement never blocks or
  // changes the delivery.
  const isProbe =
    request.headers.get("x-shipsite-probe") !== null ||
    request.headers.get("x-shipsite-qa-visit") !== null;
  const jobId = isProbe || body?.sample === true ? null : stableJobIdFromBody(body?.job_id, null);
  if (db && jobId) {
    try {
      await settleTrialTask(db, env, {
        stableJobId: jobId,
        subject,
        path: new URL(request.url).pathname,
        access: ent.tier === "free" ? "free" : "paid",
        outcome: "ok",
        costMicros: 0,
        allowance: ent.tier === "free" ? PLANS.free.pages_limit : null,
        hit: ent.tier === "free" && now >= plan.pages_limit ? 1 : 0,
        coveredFrom: null,
      });
    } catch {
      // measurement never breaks delivery
    }
  }
  return json({
    ok: true,
    allowed: true,
    pages_used: now,
    pages_limit: plan.pages_limit,
    pages_remaining: Math.max(0, plan.pages_limit - now) + packLeft,
    limit_reached: now >= plan.pages_limit,
  });
}

export async function handleApi(request, env) {
  const url = new URL(request.url);
  const path = (url.pathname.replace(/\/+$/, "") || "/api");
  const db = env.DB;

  try {
    // Health and sign-in readiness need no database.
    if (path === "/api" || path === "/api/health") return json({ ok: true });

    let user = null;
    if (db) { try { user = await sessionUser(db, request); } catch { user = null; } }
    // ---- quota (free 3 pages/month; a paid tier's own pages_limit) ----
    if (path === "/api/quota" && request.method !== "POST") {
      // Contract: quota sync is for signed-in visitors. An unsigned browser
      // meters its free pages locally (localStorage) and gets 401 here.
      if (!rateLimit("quota-get", 60, 60_000)) return err("rate_limited", 429);
      if (!user) return err("unauthorized", 401);
      const ent = await entitlement(db, request, user);
      const plan = PLANS[ent.tier] ?? PLANS.free;
      const subject = ent.userId ?? user.id;
      const used = await pagesUsed(db, subject);
      // Packs sit on top of the monthly allowance: remaining = plan pages
      // left + unused pack pages (packs never expire).
      const packRemaining = await packPagesRemaining(db, ent.userId);
      return json({
        plan: ent.tier,
        tier: plan.tier,
        pages_limit: plan.pages_limit,
        pages_used: used,
        pages_remaining: Math.max(0, plan.pages_limit - used) + packRemaining,
        period_reset: resetsAt(),
        resets_at: resetsAt(),
      });
    }

    // The contract's metering surface: POST /api/quota (the old client
    // path /api/quota/spend stays as an alias with the same semantics).
    if (path === "/api/quota" && request.method === "POST") return quotaPost(request, env, db, user);
    if (path === "/api/quota/spend" && request.method === "POST") return quotaPost(request, env, db, user);

    // ---- the contract's counter + cloud surfaces ----
  if (path === "/api/quota/consume" && request.method === "POST") return consumeQuotaPost(request, env, db, user);
  if (path === "/api/convert/cloud" && request.method === "POST") return cloudConvertPost(request, env, db, user);
  if (path === "/api/convert/cloud" && request.method === "GET") return cloudJobGet(request, env, db, user);
  // Short clip before the paywall. Does not replace library, quota, or checkout.
  if (path === "/api/convert/preview" && request.method === "POST") return convertPreviewPost(request, env, db, user);
  if (path === "/api/convert/preview") return err("method_not_allowed", 405);

  // ---- sign-in (Google) ----
    if (path === "/api/auth/config") {
      const sign_in_ready = Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
      return json({ sign_in_ready });
    }
    // Everything below stores something in D1.
    if (!db) return err("db_missing", 500);

    if (path === "/api/auth/me") {
      // Signed-out is a shape, not a site-specific error code: the contract's
      // session answer is {"signedIn":false} with 401, so every client (the
      // site's page and the platform bridge's) reads the same boolean.
      if (!user) return json({ signedIn: false }, 401);
      const ent = await entitlement(db, request, user);
      const plan = PLANS[ent.tier] ?? PLANS.free;
      const profile = await db.prepare(`SELECT name, picture FROM users WHERE id = ?`).bind(user.id).first();
      return json(
        {
          signedIn: true,
          user: { id: user.id, email: user.email, name: profile?.name ?? null, picture: profile?.picture ?? null },
          plan: plan.tier,
          subscription: ent.tier !== "free",
        },
        200,
        cookieHeader({})
      );
    }
    if (path === "/api/auth/google/start") {
      if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) {
        const accepts_html = (request.headers.get("accept") || "").includes("text/html")
          || request.headers.get("sec-fetch-dest") === "document";
        if (accepts_html) {
          return new Response(null, { status: 302, headers: { location: `${url.origin}/not-ready/` } });
        }
        return err("google_auth_not_configured", 409);
      }
      const state = crypto.randomUUID();
      const returnTo = safeReturnTo(url.searchParams.get("returnTo")) || "/";
      const pendingPlan = pendingCheckoutPlan(request, returnTo);
      // Each start binds its own state to this browser: a long-lived proof
      // cookie that a second start does not overwrite, and a D1 row keyed by
      // the state that carries the return target and pending plan and expires
      // after 600s. Two sign-in attempts in two tabs each keep their own
      // state (the single smt_oauth_state cookie used to be overwritten and
      // killed the first attempt), and the callback consumes the row
      // atomically before the token exchange.
      const proof = getCookie(request, "smt_oauth_proof") ?? crypto.randomUUID();
      const stateRow = {
        proof,
        return_to: returnTo,
        plan: pendingPlan ?? "",
        created_at: new Date().toISOString(),
        expires_at: new Date(Date.now() + 600_000).toISOString(),
      };
      await db
        .prepare(`INSERT INTO shipsite_oauth_states (state, proof, return_to, plan, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)`)
        .bind(state, stateRow.proof, stateRow.return_to, stateRow.plan, stateRow.created_at, stateRow.expires_at)
        .run();
      await db.prepare(`DELETE FROM shipsite_oauth_states WHERE expires_at < ?`).bind(stateRow.created_at).run();
      const redirect = new URL("https://accounts.google.com/o/oauth2/v2/auth");
      redirect.searchParams.set("client_id", env.GOOGLE_CLIENT_ID);
      redirect.searchParams.set("redirect_uri", `${url.origin}/api/auth/google/callback`);
      redirect.searchParams.set("response_type", "code");
      redirect.searchParams.set("scope", "openid email profile");
      redirect.searchParams.set("state", state);
      redirect.searchParams.set("prompt", "select_account");
      // Each Set-Cookie must leave as its own wire header. A plain-object
      // array is collapsed into one comma-joined header, which a browser
      // stores as a single cookie: smt_oauth_return and smt_pending_checkout
      // were lost, so after Google sign-in the callback had no plan and
      // bounced the visitor to the homepage instead of the hosted checkout.
      const headers = new Headers({ location: redirect.toString() });
      headers.append("Set-Cookie", `smt_oauth_state=${state}; Path=/; Max-Age=600; SameSite=Lax; Secure; HttpOnly`);
      headers.append("Set-Cookie", `smt_oauth_return=${encodeURIComponent(returnTo)}; Path=/; Max-Age=600; SameSite=Lax; Secure; HttpOnly`);
      headers.append("Set-Cookie", `smt_oauth_proof=${proof}; Path=/; Max-Age=604800; SameSite=Lax; Secure; HttpOnly`);
      headers.append(
        "Set-Cookie",
        pendingPlan
          ? `smt_pending_checkout=${pendingPlan}; Path=/; Max-Age=600; SameSite=Lax; Secure`
          : "smt_pending_checkout=; Path=/; Max-Age=0; SameSite=Lax; Secure",
      );
      return new Response(null, { status: 302, headers });
    }
    if (path === "/api/auth/google/callback") {
      const code = url.searchParams.get("code");
      const state = url.searchParams.get("state");
      const proof = getCookie(request, "smt_oauth_proof");
      if (!code) return err("google_denied", 400);
      if (!state || !proof) return err("bad_state", 400);
      const now = new Date().toISOString();
      const stateRow = await db
        .prepare(`SELECT proof, return_to, plan FROM shipsite_oauth_states WHERE state = ?`)
        .bind(state)
        .first();
      // The state must belong to this browser's proof, still be unexpired
      // and be consumed exactly once before the token exchange: a replayed
      // callback finds the row already gone and is rejected.
      if (!stateRow || stateRow.proof !== proof) return err("bad_state", 400);
      const consumed = await db
        .prepare(`DELETE FROM shipsite_oauth_states WHERE state = ? AND expires_at > ?`)
        .bind(state, now)
        .run();
      if (!consumed.meta.changes) return err("bad_state", 400);
      const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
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
        headers: { authorization: `Bearer ${tokens.access_token}` },
      });
      if (!infoRes.ok) return err("google_userinfo_failed", 502);
      const info = await infoRes.json();
      let row = info.sub ? await db.prepare(`SELECT id FROM users WHERE google_sub = ?`).bind(info.sub).first() : null;
      if (!row) {
        const id = crypto.randomUUID();
        await db
          .prepare(`INSERT INTO users (id, google_sub, email, name, picture) VALUES (?, ?, ?, ?, ?)`)
          .bind(id, info.sub ?? null, info.email ?? null, info.name ?? null, info.picture ?? null)
          .run();
        row = { id };
      }
      const sid = crypto.randomUUID();
      await db
        .prepare(`INSERT INTO sessions (id, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)`)
        .bind(sid, row.id, new Date().toISOString(), new Date(Date.now() + 30 * 864e5).toISOString())
        .run();
      // A guest who paid without signing in owns the entitlement through the
      // smt_buyer cookie; the checkout's buyer email moves it onto the
      // account. The claim never blocks the sign-in itself.
      try {
        await claimGuestEntitlement(db, { id: row.id, email: info.email ?? null });
      } catch { /* the sign-in proceeds; the claim can happen on a later one */ }
      // On to the page or checkout the visitor chose before signing in —
      // from the state row this attempt stored (not a cookie a later start
      // could have overwritten).
      let next = "/";
      try { next = safeReturnTo(decodeURIComponent(stateRow.return_to ?? "")) || "/"; } catch { next = "/"; }
      const pendingPlan = stateRow.plan || pendingCheckoutPlan(request, next);
      // Account chosen for a paid plan: open the hosted checkout on this response. A second
      // hop to /api/pay/checkout races the new session cookie and lands back
      // on pricing instead of the hosted checkout page.
      if (pendingPlan) {
        const user = { id: row.id, email: info.email ?? null, name: info.name ?? null };
        const checkout = await createCheckoutSession(env, url.origin, pendingPlan, { identity: buyerIdentityOf(user), email: user.email ?? null, userId: user.id });
        if (checkout.ok) {
          await storeEvent(db, request, "checkout_opened", { plan: pendingPlan, source: "google_callback" });
          await storeEvent(db, request, "checkout", { plan: pendingPlan, source: "google_callback" });
          const response = finishGoogleSignIn(sid, checkout.url);
          if (checkout.recoveryCookie) response.headers.append("Set-Cookie", checkout.recoveryCookie);
          return response;
        }
        await recordCheckoutError(db, request, env, { plan: pendingPlan, reason: checkout.reason, source: "google_callback" });
        return finishGoogleSignIn(sid, `/pricing/?checkout=${encodeURIComponent(checkout.reason)}&plan=${encodeURIComponent(pendingPlan)}`);
      }
      return finishGoogleSignIn(sid, next);
    }
    // GET and POST both log out: a browser follows a link (303 to /), a fetch
    // client gets the JSON answer. Both session stores are revoked — the
    // site's own smt_session row and the platform bridge's shipsite_sessions
    // row (token_hash = SHA-256 hex of the cookie token) — and every session
    // cookie is cleared, so no signed-out cookie can be replayed.
    if (path === "/api/auth/logout" && (request.method === "POST" || request.method === "GET")) {
      const sid = getCookie(request, "smt_session");
      if (sid) await db.prepare(`DELETE FROM sessions WHERE id = ?`).bind(sid).run();
      const bridgeToken = getCookie(request, "shipsite_session");
      if (bridgeToken) {
        try {
          const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(bridgeToken));
          const tokenHash = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
          await db.prepare(`DELETE FROM shipsite_sessions WHERE token_hash = ?`).bind(tokenHash).run();
        } catch { /* shipsite_sessions may not exist yet: the cookie is cleared below regardless */ }
      }
      const clear = [
        "smt_session=; Path=/; Max-Age=0; SameSite=Lax; Secure",
        "shipsite_session=; Path=/; Max-Age=0; SameSite=Lax; Secure",
        "shipsite_session_hint=; Path=/; Max-Age=0; SameSite=Lax; Secure",
      ];
      const accepts_html = (request.headers.get("accept") || "").includes("text/html")
        || request.headers.get("sec-fetch-dest") === "document";
      if (accepts_html) {
        const h = new Headers({ location: `${url.origin}/` });
        for (const c of clear) h.append("Set-Cookie", c);
        return new Response(null, { status: 303, headers: h });
      }
      return json({ ok: true }, 200, { "Set-Cookie": clear });
    }

    // ---- contact form (kept in D1, delivered to the owner's Studio inbox) ----
    if (path === "/api/_site/contact" && request.method === "POST") {
      if (!rateLimit("contact", 5, 3_600_000)) return err("rate_limited", 429);
      let body = {};
      try { body = await request.json(); } catch { body = {}; }
      const email = String(body?.email ?? "").trim();
      const message = String(body?.message ?? "").trim();
      const name = String(body?.name ?? "").trim().slice(0, 200);
      if (!email.includes("@") || email.length > 200) return err("invalid_email", 400);
      if (message.length < 2 || message.length > 5000) return err("bad_message", 400);
      const id = "msg_" + crypto.randomUUID().replace(/-/g, "").slice(0, 16);
      const page = new URL(request.url).pathname;
      const payload = JSON.stringify({ name, email, message });
      await db
        .prepare(
          `INSERT INTO shipsite_contact_messages (id, name, email, message, path, payload, ip, user_agent)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(id, name, email, message, page, payload, request.headers.get("cf-connecting-ip") ?? "", String(request.headers.get("user-agent") ?? "").slice(0, 300))
        .run();
      return json({ ok: true, stored: true });
    }
    if (path === "/api/public/results" && request.method === "GET") {
      // This week's real results: completed conversions recorded by the tool
      // (event "result" with props.ok true) in the last 7 days, counted from
      // this environment's own database. Shown beside the offers as proof.
      if (!db) return json({ ok: true, windowDays: 7, count: 0 });
      const since = new Date(Date.now() - 7 * 86400000).toISOString();
      try {
        const row = await db
          .prepare(
            `SELECT COUNT(DISTINCT sid) AS n FROM shipsite_events
             WHERE name = 'result' AND occurred_at >= ? AND json_extract(props, '$.ok') = 1`
          )
          .bind(since)
          .first();
        return json({ ok: true, windowDays: 7, count: Number(row?.n ?? 0) });
      } catch {
        return json({ ok: true, windowDays: 7, count: 0 });
      }
    }
    if (path === "/api/_site/events" && request.method === "POST") {
      // Funnel events (paywall_shown, checkout_completed, limit_reached, …),
      // one row each in shipsite_events, in every environment (each in its own
      // database), so a paywall_shown or checkout_completed is recorded wherever
      // it happens.
      if (!db) return json({ ok: true, stored: false });
      let body = {};
      try { body = await request.json(); } catch { body = {}; }
      const name = String(body?.name ?? "").trim();
      // trial_task is the production measurement the server writes itself at
      // the settlement point: a browser can never record it.
      if (name === "trial_task") return err("trial_task_server_only", 403);
      if (!/^[a-z][a-z0-9_]{0,49}$/.test(name)) return err("bad_event", 400);
      let props = "{}";
      try { props = JSON.stringify(body?.props ?? {}).slice(0, 2000); } catch { props = "{}"; }
      await db
        .prepare(
          `INSERT INTO shipsite_events (id, name, path, props, occurred_at, sid)
           VALUES (?, ?, ?, ?, ?, ?)`
        )
        .bind(
          crypto.randomUUID(),
          name,
          String(body?.path ?? new URL(request.url).pathname).slice(0, 200),
          props,
          new Date().toISOString(),
          String(body?.sid ?? "").slice(0, 64) || crypto.randomUUID()
        )
        .run();
      return json({ ok: true, stored: true });
    }

    // ---- paid library (bytes in R2 under LIBRARY) ----
    if (path === "/api/library/save" && request.method === "POST") {
      if (!user) return err("signin_required", 401);
      const ent = await entitlement(db, request, user);
      if (ent.tier === "free") return err("paid_tier_required", 402);

      if (!rateLimit(`lib:${user.id}`, 30, 60_000)) return err("rate_limited", 429);
      let body = {};
      try { body = await request.json(); } catch { body = {}; }
      const filename = String(body?.filename ?? "").trim().slice(0, 200) || "score";
      const mime = String(body?.mime_type ?? "application/octet-stream").slice(0, 100);
      const allowed = [
        "audio/midi", "audio/x-midi", "application/xml", "text/xml",
        "application/vnd.recordare.musicxml+xml", "application/vnd.recordare.musicxml",
      ];
      const extOk = /\.(mid|midi|musicxml|xml)$/i.test(filename);
      if (!allowed.includes(mime) && !extOk) return err("bad_file_type", 415);
      let bytes;
      try { bytes = Uint8Array.from(atob(String(body?.content_b64 ?? "")), (c) => c.charCodeAt(0)); } catch { return err("bad_encoding", 400); }
      if (!bytes || bytes.byteLength === 0) return err("empty_file", 400);
      if (bytes.byteLength > 900 * 1024) return err("file_too_large", 413);
      const id = crypto.randomUUID();
      const key = `library/${user.id}/${id}`;
      const created_at = new Date().toISOString();
      await db
        .prepare(`INSERT INTO library_index (id, user_id, r2_key, filename, mime_type, bytes, created_at, content_b64) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
        .bind(id, user.id, key, filename, mime, bytes.byteLength, created_at, String(body?.content_b64 ?? ""))
        .run();
      return json({ id, created_at });
    }
    if (path === "/api/library") {
      if (!user) return err("signin_required", 401);
      const ent = await entitlement(db, request, user);
      if (ent.tier === "free") return err("paid_tier_required", 402);
      if (request.method === "DELETE") {
        const id = new URL(request.url).searchParams.get("id");
        if (!id) return err("missing_id", 400);
        const row = await db.prepare(`SELECT r2_key FROM library_index WHERE id = ? AND user_id = ?`).bind(id, user.id).first();
        if (!row) return err("not_found", 404);
        await db.prepare(`DELETE FROM library_index WHERE id = ?`).bind(id).run();
        return json({ ok: true });
      }
      const { results } = await db
        .prepare(`SELECT id, filename, mime_type, bytes, created_at FROM library_index WHERE user_id = ? ORDER BY created_at DESC LIMIT 200`)
        .bind(user.id)
        .all();
      return json({ items: results ?? [] });
    }

    // ---- payments ----
    if (path === "/api/pay" || path.startsWith("/api/pay/")) {
      return handlePay(path.slice(4), request, env, db, user);
    }

    return err("not_found", 404);
  } catch (e) {
    console.error(`api ${path}: ${e?.message ?? e}`);
    return err(String(e?.message ?? "server_error").slice(0, 120), 500);
  }
}

// Used by pages to show the paywall state without calling the payment platform.
export function payMode(env) {
  return payState(env).mode;
}
export function keysBound(env) {
  return payState(env).keysBound;
}
// ---- the plan's metering + cloud surfaces (backend-contract.md) ----

function anonCookieHeader(value) {
  return value ? `smt_anon=${value}; Path=/; Max-Age=31536000; SameSite=Lax; Secure` : null;
}

function headersWithAnon(extra, cookieToSet) {
  const h = extra instanceof Headers ? extra : new Headers(extra ?? {});
  const sc = anonCookieHeader(cookieToSet?.value);
  if (sc) h.append("Set-Cookie", sc);
  return h;
}

// POST /api/quota/consume — the contract's counter surface: a finished
// browser conversion reports its pages. Non-metered, counter-write only
// (the same quota_counters ledger /api/quota GET reads). Signed-in callers
// spend through the metering route's own accounting (monthly allowance
// first, then pack pages) so the two surfaces can never disagree; anonymous
// callers get the site's anon subject and the free plan's monthly pages.
// The tool's own sample replay (body.sample === true) never writes a count.
// Errors: 400 bad_request, 402 quota_exhausted, 429 rate_limited, 500 db_missing.
async function consumeQuotaPost(request, env, db, user) {
  if (!rateLimit("quota-consume", 30, 60_000)) return err("rate_limited", 429);
  if (!db) return err("db_missing", 500);
  let raw = "";
  try { raw = await request.text(); } catch { raw = ""; }
  let body = {};
  try { body = JSON.parse(raw || "{}"); } catch { body = {}; }
  const pages = Number(body?.pages);
  if (!Number.isInteger(pages) || pages < 1 || pages > 50) {
    return err("bad_request", 400, { detail: "pages must be an integer from 1 to 50" });
  }
  if (user) return quotaPost(new Request(request.url, { method: "POST", headers: request.headers, body: raw }), env, db, user);
  const cookieToSet = { value: null };
  const subject = anonSubject(request, cookieToSet);
  const used = await pagesUsed(db, subject);
  const limit = PLANS.free.pages_limit;
  const remaining = Math.max(0, limit - used);
  if (body?.sample === true) {
    return json({ ok: true, pages_used: used, pages_limit: limit, pages_remaining: remaining }, 200, headersWithAnon(null, cookieToSet));
  }
  if (pages > remaining) {
    return json({ ok: false, error: "quota_exhausted", pages_used: used, pages_limit: limit, pages_remaining: remaining, limit_reached: true }, 402, headersWithAnon(null, cookieToSet));
  }
  await db.prepare(
    `INSERT INTO quota_counters (subject, period, pages_used) VALUES (?, ?, ?)
     ON CONFLICT(subject, period) DO UPDATE SET pages_used = excluded.pages_used`
  ).bind(subject, monthPeriod(), used + pages).run();
  return json({ ok: true, pages_used: used + pages, pages_limit: limit, pages_remaining: Math.max(0, limit - used - pages) }, 200, headersWithAnon(null, cookieToSet));
}

// POST /api/convert/cloud — the metered cloud high-accuracy recognition:
// signed-in paid tiers only (the free plan's product is the in-browser
// engine, so a signed-in free visitor answers 402 quota_exhausted). The
// provider key is checked before any quota moves, so a missing provider
// never spends a page; the owner's launch item OMR_PROVIDER_API_KEY turns
// the route on. Spending goes through the metering route's own accounting
// (monthly allowance first, then pack pages). Errors: 400 bad_request,
// 401 auth_required, 402 quota_exhausted, 429 rate_limited,
// 503 omr_provider_not_connected.
async function cloudConvertPost(request, env, db, user) {
  if (!rateLimit("convert-cloud", 20, 60_000)) return err("rate_limited", 429);
  if (!db) return err("db_missing", 500);
  if (!user) return err("auth_required", 401);
  let raw = "";
  try { raw = await request.text(); } catch { raw = ""; }
  let body = {};
  try { body = JSON.parse(raw || "{}"); } catch { body = {}; }
  // A sample replay is a demo, never a customer job: no quota, no job row.
  if (body?.sample === true) return json({ ok: true, sample: true });
  const pages = Number(body?.pages);
  if (!Number.isInteger(pages) || pages < 1 || pages > 50) {
    return err("bad_request", 400, { detail: "pages must be an integer from 1 to 50" });
  }
  const ent = await entitlement(db, request, user);
  const tier = ent?.tier ?? "free";
  if (tier === "free") {
    return err("quota_exhausted", 402, { pages_remaining: 0, tier });
  }
  // No provider yet: answer before deducting quota (owner launch item).
  if (!env.OMR_PROVIDER_API_KEY) {
    return err("omr_provider_not_connected", 503);
  }
  // Spend through the metering route's own accounting so both surfaces
  // share one ledger: monthly allowance first, then pack pages.
  const spendRes = await quotaPost(new Request(request.url, { method: "POST", headers: request.headers, body: raw }), env, db, user);
  let spend = {};
  try { spend = await spendRes.json(); } catch { spend = {}; }
  if (!spend?.ok) {
    return err(spend?.error ?? "quota_exhausted", spend?.error === "rate_limited" ? 429 : 402, {
      pages_remaining: spend?.pages_remaining ?? 0,
      tier,
    });
  }
  const jobId = "job_" + crypto.randomUUID().replaceAll("-", "").slice(0, 16);
  await db.prepare(
    `INSERT INTO cloud_jobs (id, user_id, file_name, mime_type, pages, status, created_at)
     VALUES (?, ?, ?, ?, ?, 'queued', ?)`
  ).bind(
    jobId,
    ent.userId ?? user.id,
    String(body?.file_name ?? "score.pdf").slice(0, 200),
    String(body?.mime_type ?? "application/pdf").slice(0, 100),
    pages,
    new Date().toISOString(),
  ).run();
  return json({ job_id: jobId, status: "queued", pages_remaining: spend.pages_remaining ?? 0 });
}

// GET /api/convert/cloud?job=<id> — poll a queued job (the same usage's
// follow-up, not a second metered route). Owner-only; unknown or foreign
// jobs answer 404.
async function cloudJobGet(request, env, db, user) {
  if (!user) return err("auth_required", 401);
  if (!db) return err("db_missing", 500);
  const jobId = new URL(request.url).searchParams.get("job") ?? "";
  if (!jobId) return err("bad_request", 400, { detail: "job is required" });
  const row = await db.prepare(
    "SELECT id, user_id, status, pages, file_name, mime_type, created_at FROM cloud_jobs WHERE id = ?"
  ).bind(jobId).first();
  if (!row || row.user_id !== user.id) return err("not_found", 404);
  const ent = await entitlement(db, request, user);
  const plan = PLANS[ent?.tier] ?? PLANS.free;
  const used = await pagesUsed(db, ent.userId ?? user.id);
  return json({
    job_id: row.id,
    status: row.status,
    pages: row.pages,
    file_name: row.file_name,
    mime_type: row.mime_type,
    created_at: row.created_at,
    pages_remaining: Math.max(0, plan.pages_limit - used),
  });
}

// Unpaid visitors can hear or download a short clip of a conversion that
// already succeeded, before the paywall. The paywall stays the main
// post-conversion path: /api/library still returns paid_tier_required for a
// free tier, quota counters are not written, and checkout is unchanged.
// Never a full unpaid MIDI/MusicXML library download, and not a new tier.
const PREVIEW_SECONDS = 8;
const PREVIEW_FRACTION = 0.4;
const PREVIEW_MAX_INPUT = 900 * 1024;
const PREVIEW_MAX_OUTPUT = 48 * 1024;

function stripPreviewSpace(value) {
  let out = '';
  const text = String(value ?? '');
  for (const ch of text) {
    const c = ch.charCodeAt(0);
    if (c === 32 || c === 9 || c === 10 || c === 13) continue;
    out += ch;
  }
  return out;
}

function decodePreviewBytes(raw) {
  const text = String(raw ?? '').trim();
  if (!text) return null;
  const marker = text.indexOf(',');
  const head = marker >= 0 ? text.slice(0, marker).toLowerCase() : '';
  const payload = marker >= 0 && head.startsWith('data:') ? text.slice(marker + 1) : text;
  const cleaned = stripPreviewSpace(payload);
  if (!cleaned) return null;
  try {
    const bin = atob(cleaned);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i) & 0xff;
    return bytes;
  } catch {
    return null;
  }
}

function bytesToB64(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function previewFilename(filename, ext) {
  const raw = String(filename || 'score');
  const slash = Math.max(raw.lastIndexOf('/'), raw.lastIndexOf(String.fromCharCode(92)));
  const base = slash >= 0 ? raw.slice(slash + 1) : raw;
  let clean = '';
  for (const ch of base) {
    const c = ch.charCodeAt(0);
    const ok = (c >= 48 && c <= 57) || (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || ch === '.' || ch === '_' || ch === '-' || ch === ' ';
    if (ok) clean += ch;
  }
  clean = (clean || 'score').slice(0, 80);
  const dot = clean.lastIndexOf('.');
  const stem = dot > 0 ? clean.slice(0, dot) : clean;
  return (stem || 'score') + '-preview.' + ext;
}

function looksLikeMidi(bytes, filename, mime) {
  if (bytes.length >= 4 && bytes[0] === 0x4d && bytes[1] === 0x54 && bytes[2] === 0x68 && bytes[3] === 0x64) return true;
  const name = String(filename || '').toLowerCase();
  const type = String(mime || '').toLowerCase();
  return name.endsWith('.mid') || name.endsWith('.midi') || type.indexOf('midi') >= 0;
}

function looksLikeMusicXml(bytes, filename, mime) {
  const name = String(filename || '').toLowerCase();
  const type = String(mime || '').toLowerCase();
  if (name.endsWith('.musicxml') || name.endsWith('.xml') || type.indexOf('xml') >= 0) return true;
  const head = new TextDecoder().decode(bytes.subarray(0, Math.min(bytes.length, 240))).toLowerCase();
  return head.indexOf('<score-') >= 0 || head.indexOf('<measure') >= 0 || head.indexOf('<?xml') >= 0;
}

function previewTypeAllowed(bytes, filename, mime) {
  return looksLikeMidi(bytes, filename, mime) || looksLikeMusicXml(bytes, filename, mime);
}

function capPreview(bytes) {
  if (!bytes || bytes.length <= PREVIEW_MAX_OUTPUT) return bytes;
  return bytes.subarray(0, PREVIEW_MAX_OUTPUT);
}

function forceShorter(original, clip) {
  const cap = Math.min(PREVIEW_MAX_OUTPUT, Math.max(1, original.length > 1 ? original.length - 1 : 1));
  if (clip && clip.length > 0 && clip.length < original.length && clip.length <= PREVIEW_MAX_OUTPUT) return clip;
  const fraction = Math.floor(original.length * PREVIEW_FRACTION);
  const cut = Math.max(1, Math.min(cap, original.length > 1 ? original.length - 1 : 1, fraction > 0 ? fraction : 1));
  return original.subarray(0, cut);
}

function u16be(bytes, i) {
  return ((bytes[i] << 8) | bytes[i + 1]) & 0xffff;
}

function u32be(bytes, i) {
  return ((bytes[i] << 24) | (bytes[i + 1] << 16) | (bytes[i + 2] << 8) | bytes[i + 3]) >>> 0;
}

function decodeVlq(bytes, i) {
  let value = 0;
  for (let n = 0; n < 4; n++) {
    if (i >= bytes.length) return null;
    const b = bytes[i++];
    value = (value << 7) | (b & 0x7f);
    if ((b & 0x80) === 0) return { value, i };
  }
  return null;
}

function encodeVlq(value) {
  let v = Math.max(0, Math.floor(Number(value) || 0));
  const bytes = [v & 0x7f];
  v = Math.floor(v / 128);
  while (v > 0) {
    bytes.unshift((v & 0x7f) | 0x80);
    v = Math.floor(v / 128);
  }
  return bytes;
}

function parseMidiEvent(bytes, i, runningStatus) {
  if (i >= bytes.length) return null;
  const lead = bytes[i];
  if (lead === 0xff) {
    if (i + 1 >= bytes.length) return null;
    const metaType = bytes[i + 1];
    const len = decodeVlq(bytes, i + 2);
    if (!len) return null;
    const end = len.i + len.value;
    if (end > bytes.length) return null;
    return { status: 0xff, metaType, data: bytes.subarray(len.i, end), next: end, running: 0 };
  }
  if (lead === 0xf0 || lead === 0xf7) {
    const len = decodeVlq(bytes, i + 1);
    if (!len) return null;
    const end = len.i + len.value;
    if (end > bytes.length) return null;
    return { status: lead, metaType: 0, data: bytes.subarray(len.i, end), next: end, running: 0 };
  }
  let status = lead;
  let dataAt = i + 1;
  let running = lead;
  if (lead < 0x80) {
    if (!runningStatus || runningStatus < 0x80) return null;
    status = runningStatus;
    dataAt = i;
    running = runningStatus;
  }
  if (status < 0x80 || status >= 0xf0) return null;
  const nData = (status & 0xf0) === 0xc0 || (status & 0xf0) === 0xd0 ? 1 : 2;
  if (dataAt + nData > bytes.length) return null;
  return { status, metaType: 0, data: bytes.subarray(dataAt, dataAt + nData), next: dataAt + nData, running };
}

function parseTrackEvents(track) {
  const events = [];
  let i = 0;
  let abs = 0;
  let running = 0;
  while (i < track.length && events.length < 200000) {
    const delta = decodeVlq(track, i);
    if (!delta) break;
    const ev = parseMidiEvent(track, delta.i, running);
    if (!ev || ev.next <= i) break;
    abs += delta.value;
    running = ev.status === 0xff || ev.status === 0xf0 || ev.status === 0xf7 ? 0 : ev.running;
    events.push({ abs, ev });
    i = ev.next;
    if (ev.status === 0xff && ev.metaType === 0x2f) break;
  }
  return events;
}

function splitMidiTracks(bytes) {
  if (!bytes || bytes.length < 22) return null;
  if (bytes[0] !== 0x4d || bytes[1] !== 0x54 || bytes[2] !== 0x68 || bytes[3] !== 0x64) return null;
  const headerLen = u32be(bytes, 4);
  if (headerLen < 6 || 8 + headerLen > bytes.length) return null;
  const format = u16be(bytes, 8);
  const division = u16be(bytes, 12);
  let i = 8 + headerLen;
  const tracks = [];
  while (i + 8 <= bytes.length && tracks.length < 64) {
    if (bytes[i] !== 0x4d || bytes[i + 1] !== 0x54 || bytes[i + 2] !== 0x72 || bytes[i + 3] !== 0x6b) break;
    const len = u32be(bytes, i + 4);
    const start = i + 8;
    const end = start + len;
    if (end > bytes.length) break;
    tracks.push(bytes.subarray(start, end));
    i = end;
  }
  if (!tracks.length) return null;
  return { format, division, tracks };
}

function isNoteOnEvent(ev) {
  return Boolean(ev && (ev.status & 0xf0) === 0x90 && ev.data && ev.data.length >= 2 && ev.data[1] > 0);
}

function takeMatchingOff(ev, pending) {
  if (!ev || !ev.data || ev.data.length < 1) return false;
  const kind = ev.status & 0xf0;
  const off = kind === 0x80 || (kind === 0x90 && ev.data.length > 1 && ev.data[1] === 0);
  if (!off) return false;
  const ch = ev.status & 0x0f;
  const note = ev.data[0];
  const at = pending.findIndex((p) => p.ch === ch && p.note === note);
  if (at < 0) return false;
  pending.splice(at, 1);
  return true;
}

function firstTempoUs(parsedTracks) {
  for (const events of parsedTracks) {
    for (const item of events) {
      const ev = item.ev;
      if (ev.status === 0xff && ev.metaType === 0x51 && ev.data && ev.data.length >= 3) {
        return ((ev.data[0] << 16) | (ev.data[1] << 8) | ev.data[2]) >>> 0;
      }
    }
  }
  return 500000;
}

function tickLimitFor(division, seconds, tempoUs, maxTick) {
  const smpte = (division & 0x8000) !== 0;
  let tpq = smpte ? (division & 0xff) || 1 : division;
  if (!tpq) tpq = 480;
  const tempo = tempoUs > 0 ? tempoUs : 500000;
  const byTime = Math.max(1, Math.floor((seconds * 1000000 / tempo) * tpq));
  if (!(maxTick > 0)) return byTime;
  const byFraction = Math.max(1, Math.floor(maxTick * PREVIEW_FRACTION));
  return Math.max(1, Math.min(byTime, byFraction));
}

function selectPreviewEvents(events, tickLimit, state) {
  const keep = [];
  for (const item of events) {
    const ev = item.ev;
    if (ev.status === 0xff && ev.metaType === 0x2f) break;
    const abs = item.abs;
    if (ev.status === 0xff && abs <= tickLimit && (ev.metaType === 0x51 || ev.metaType === 0x58 || ev.metaType === 0x59 || ev.metaType === 0x03)) {
      keep.push(item);
      continue;
    }
    if (takeMatchingOff(ev, state.pending)) {
      keep.push({ abs: Math.min(abs, tickLimit), ev });
      continue;
    }
    if (abs > tickLimit) continue;
    if (isNoteOnEvent(ev)) {
      if (state.notes >= state.budget) continue;
      state.notes += 1;
      state.pending.push({ ch: ev.status & 0x0f, note: ev.data[0] });
      keep.push(item);
      continue;
    }
    const kind = ev.status & 0xf0;
    if (kind >= 0x80 && kind <= 0xe0) keep.push(item);
  }
  return keep;
}

function appendMidiEvent(out, delta, ev) {
  for (const b of encodeVlq(delta)) out.push(b);
  if (ev.status === 0xff) {
    out.push(0xff, ev.metaType & 0xff);
    for (const b of encodeVlq(ev.data ? ev.data.length : 0)) out.push(b);
    if (ev.data) for (const b of ev.data) out.push(b);
    return;
  }
  if (ev.status === 0xf0 || ev.status === 0xf7) {
    out.push(ev.status);
    for (const b of encodeVlq(ev.data ? ev.data.length : 0)) out.push(b);
    if (ev.data) for (const b of ev.data) out.push(b);
    return;
  }
  out.push(ev.status & 0xff);
  if (ev.data) for (const b of ev.data) out.push(b);
}

function writeTrack(kept) {
  const ordered = kept.slice().sort((a, b) => a.abs - b.abs || (a.ev.status === 0xff ? 0 : 1) - (b.ev.status === 0xff ? 0 : 1));
  const out = [];
  let last = 0;
  for (const item of ordered) {
    const abs = Math.max(last, item.abs | 0);
    appendMidiEvent(out, abs - last, item.ev);
    last = abs;
  }
  appendMidiEvent(out, 0, { status: 0xff, metaType: 0x2f, data: new Uint8Array() });
  return Uint8Array.from(out);
}

function writeMidi(format, division, payloads) {
  const header = new Uint8Array(14);
  header[0] = 0x4d; header[1] = 0x54; header[2] = 0x68; header[3] = 0x64;
  header[7] = 6;
  header[8] = (format >> 8) & 0xff;
  header[9] = format & 0xff;
  header[10] = (payloads.length >> 8) & 0xff;
  header[11] = payloads.length & 0xff;
  header[12] = (division >> 8) & 0xff;
  header[13] = division & 0xff;
  let total = 14;
  for (const p of payloads) total += 8 + p.length;
  const out = new Uint8Array(total);
  out.set(header, 0);
  let o = 14;
  for (const p of payloads) {
    out[o] = 0x4d; out[o + 1] = 0x54; out[o + 2] = 0x72; out[o + 3] = 0x6b;
    const len = p.length >>> 0;
    out[o + 4] = (len >>> 24) & 0xff;
    out[o + 5] = (len >>> 16) & 0xff;
    out[o + 6] = (len >>> 8) & 0xff;
    out[o + 7] = len & 0xff;
    out.set(p, o + 8);
    o += 8 + p.length;
  }
  return out;
}

function clipMidiBytes(bytes) {
  try {
    const parsed = splitMidiTracks(bytes);
    if (!parsed) return null;
    const parsedTracks = parsed.tracks.map((track) => parseTrackEvents(track));
    let maxTick = 0;
    let totalNotes = 0;
    for (const events of parsedTracks) {
      for (const item of events) {
        if (item.abs > maxTick) maxTick = item.abs;
        if (isNoteOnEvent(item.ev)) totalNotes += 1;
      }
    }
    const tickLimit = tickLimitFor(parsed.division, PREVIEW_SECONDS, firstTempoUs(parsedTracks), maxTick);
    const noteBudget = totalNotes > 1
      ? Math.max(1, Math.min(32, totalNotes - 1, Math.floor(totalNotes * PREVIEW_FRACTION)))
      : Math.min(1, totalNotes);
    const state = { notes: 0, budget: noteBudget, pending: [] };
    const selected = parsedTracks.map((events) => selectPreviewEvents(events, tickLimit, state));
    if (state.notes === 0 && totalNotes > 0) {
      for (let t = 0; t < parsedTracks.length; t++) {
        const events = parsedTracks[t];
        const firstIdx = events.findIndex((item) => isNoteOnEvent(item.ev));
        if (firstIdx < 0) continue;
        const first = events[firstIdx];
        const ch = first.ev.status & 0x0f;
        const note = first.ev.data[0];
        const extra = [{ abs: 0, ev: first.ev }];
        for (let j = firstIdx + 1; j < events.length; j++) {
          const ev = events[j].ev;
          const kind = ev.status & 0xf0;
          const off = (kind === 0x80 || (kind === 0x90 && ev.data && ev.data[1] === 0)) && (ev.status & 0x0f) === ch && ev.data && ev.data[0] === note;
          if (off) {
            extra.push({ abs: Math.min(tickLimit, Math.max(1, events[j].abs - first.abs)), ev });
            break;
          }
        }
        selected[t] = selected[t].concat(extra);
        break;
      }
    }
    return writeMidi(parsed.format, parsed.division, selected.map((events) => writeTrack(events)));
  } catch {
    return null;
  }
}

function isXmlNameBoundary(ch) {
  if (!ch) return false;
  const c = ch.charCodeAt(0);
  return c === 62 || c === 32 || c === 47 || c === 9 || c === 10 || c === 13;
}

function findXmlTag(lower, name, from) {
  const token = '<' + name;
  let i = from || 0;
  while (i < lower.length) {
    const s = lower.indexOf(token, i);
    if (s < 0) return -1;
    if (isXmlNameBoundary(lower.charAt(s + token.length))) return s;
    i = s + token.length;
  }
  return -1;
}

function xmlTagText(noteXml, tag) {
  const lower = noteXml.toLowerCase();
  const open = '<' + tag + '>';
  const close = '</' + tag + '>';
  const s = lower.indexOf(open);
  if (s < 0) return '';
  const e = lower.indexOf(close, s + open.length);
  if (e < 0) return '';
  return noteXml.slice(s + open.length, e).trim();
}

function clipMusicXmlBytes(bytes) {
  let text = '';
  try { text = new TextDecoder().decode(bytes); } catch { return null; }
  const lower = text.toLowerCase();
  const closes = [];
  let from = 0;
  while (from < lower.length && closes.length < 400) {
    const start = findXmlTag(lower, 'measure', from);
    if (start < 0) break;
    const end = lower.indexOf('</measure>', start);
    if (end < 0) break;
    closes.push(end + 10);
    from = end + 10;
  }
  if (closes.length >= 2) {
    const keep = Math.max(1, Math.min(closes.length - 1, Math.floor(closes.length * PREVIEW_FRACTION)));
    const nl = String.fromCharCode(10);
    const out = text.slice(0, closes[keep - 1]) + nl + '</part>' + nl + '</score-partwise>' + nl;
    const encoded = new TextEncoder().encode(out);
    if (encoded.length > 0 && encoded.length < bytes.length) return capPreview(encoded);
  }
  const notes = [];
  from = 0;
  while (from < lower.length && notes.length < 4000) {
    const start = findXmlTag(lower, 'note', from);
    if (start < 0) break;
    const end = lower.indexOf('</note>', start);
    if (end < 0) break;
    notes.push({ start, end: end + 7 });
    from = end + 7;
  }
  if (notes.length >= 2) {
    const keep = Math.max(1, Math.min(notes.length - 1, Math.floor(notes.length * PREVIEW_FRACTION)));
    const cut = notes[keep - 1].end;
    const tail = text.slice(notes[notes.length - 1].end);
    const encoded = new TextEncoder().encode(text.slice(0, cut) + tail);
    if (encoded.length > 0 && encoded.length < bytes.length) return capPreview(encoded);
  }
  return null;
}

function midiFromPitches(pitches) {
  const events = [{ abs: 0, ev: { status: 0xff, metaType: 0x51, data: Uint8Array.of(0x07, 0xa1, 0x20) } }];
  let tick = 0;
  const keep = pitches.slice(0, Math.max(1, Math.min(8, pitches.length)));
  for (const pitch of keep) {
    const note = Math.max(0, Math.min(127, pitch | 0));
    events.push({ abs: tick, ev: { status: 0x90, data: Uint8Array.of(note, 80) } });
    events.push({ abs: tick + 400, ev: { status: 0x80, data: Uint8Array.of(note, 64) } });
    tick += 480;
  }
  return writeMidi(0, 480, [writeTrack(events)]);
}

function midiFromMusicXml(bytes) {
  let text = '';
  try { text = new TextDecoder().decode(bytes); } catch { return null; }
  const lower = text.toLowerCase();
  const pitches = [];
  let seen = 0;
  let from = 0;
  while (from < lower.length && seen < 64) {
    const start = findXmlTag(lower, 'note', from);
    if (start < 0) break;
    const end = lower.indexOf('</note>', start);
    if (end < 0) break;
    seen += 1;
    const noteXml = text.slice(start, end + 7);
    from = end + 7;
    if (noteXml.toLowerCase().indexOf('<rest') >= 0) continue;
    const step = xmlTagText(noteXml, 'step').toUpperCase();
    const octave = Number(xmlTagText(noteXml, 'octave'));
    const alterText = xmlTagText(noteXml, 'alter');
    const alter = alterText ? Number(alterText) : 0;
    const semi = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[step];
    if (semi == null || !Number.isFinite(octave)) continue;
    const midi = (octave + 1) * 12 + semi + (Number.isFinite(alter) ? alter : 0);
    if (midi >= 0 && midi <= 127) pitches.push(midi | 0);
  }
  if (!pitches.length) return null;
  const budget = pitches.length > 1 ? Math.max(1, Math.min(8, pitches.length - 1, Math.floor(pitches.length * PREVIEW_FRACTION))) : 1;
  return midiFromPitches(pitches.slice(0, budget));
}

function buildShortPreview(bytes, filename, mime) {
  const midi = looksLikeMidi(bytes, filename, mime);
  const xml = !midi && looksLikeMusicXml(bytes, filename, mime);
  let playback = null;
  let playable = false;
  let playbackKind = 'partial-bytes';
  let download = null;
  let downloadMime = 'application/octet-stream';
  let downloadExt = 'bin';
  if (midi) {
    playback = clipMidiBytes(bytes);
    playable = Boolean(playback && playback.length >= 14 && playback[0] === 0x4d && playback.length < bytes.length);
    playbackKind = playable ? 'midi-clip' : 'partial-bytes';
    download = playable ? playback : null;
    downloadMime = 'audio/midi';
    downloadExt = 'mid';
  } else if (xml) {
    download = clipMusicXmlBytes(bytes);
    playback = midiFromMusicXml(bytes);
    playable = Boolean(playback && playback.length >= 14 && playback[0] === 0x4d);
    playbackKind = playable ? 'midi-clip' : 'musicxml-excerpt';
    downloadMime = String(mime || '').toLowerCase().indexOf('xml') >= 0 ? mime : 'application/vnd.recordare.musicxml+xml';
    downloadExt = 'musicxml';
  }
  download = forceShorter(bytes, download);
  if (midi && (!playback || playback.length >= bytes.length)) {
    playable = false;
    playbackKind = 'partial-bytes';
    playback = null;
  }
  return {
    download,
    downloadMime,
    filename: previewFilename(filename, downloadExt),
    playback,
    playbackMime: 'audio/midi',
    playbackName: previewFilename(filename, 'mid'),
    playable,
    playbackKind,
  };
}

export function shortConversionPreview(bytes, filename, mime) {
  return buildShortPreview(bytes, filename || 'score.mid', mime || '');
}

async function previewPaywallRequired(db, request, user) {
  // Full result stays behind the existing paywall for anonymous and free
  // visitors. A paid tier does not owe that wall; this route still clips.
  if (!db || !user) return true;
  try {
    const ent = await entitlement(db, request, user);
    const tier = ent?.tier ?? 'free';
    return !(tier !== 'free' && PLANS[tier]);
  } catch {
    return true;
  }
}

async function convertPreviewPost(request, env, db, user) {
  if (!rateLimit('convert-preview', 30, 60_000)) return err('rate_limited', 429);
  let body = {};
  try { body = await request.json(); } catch { body = {}; }
  if (body?.ok === false || body?.outcome === 'error') {
    return err('no_result', 422, { detail: 'a successful conversion result is required' });
  }
  const result = body?.result && typeof body.result === 'object' ? body.result : null;
  const encoded = body?.midi_b64 ?? body?.content_b64 ?? body?.contentBase64 ?? body?.musicxml_b64 ?? result?.midi_b64 ?? result?.content_b64 ?? '';
  if (!String(encoded).trim()) return err('no_result', 422, { detail: 'conversion result bytes are required' });
  const bytes = decodePreviewBytes(encoded);
  if (!bytes || bytes.length === 0) return err('bad_encoding', 400);
  if (bytes.length > PREVIEW_MAX_INPUT) return err('file_too_large', 413);
  const filename = String(body?.filename ?? body?.file_name ?? result?.filename ?? result?.file_name ?? 'score.mid').trim().slice(0, 200) || 'score.mid';
  const mime = String(body?.mime_type ?? body?.mime ?? result?.mime_type ?? result?.mime ?? '').slice(0, 120);
  if (!previewTypeAllowed(bytes, filename, mime)) return err('bad_file_type', 415);
  const built = buildShortPreview(bytes, filename, mime);
  if (!built.download || built.download.length === 0 || (bytes.length > 1 && built.download.length >= bytes.length)) {
    return err('no_result', 422);
  }
  const paywallRequired = await previewPaywallRequired(db, request, user);
  const downloadB64 = bytesToB64(built.download);
  const playbackBytes = built.playable && built.playback ? built.playback : built.download;
  const playbackB64 = bytesToB64(playbackBytes);
  return json({
    ok: true,
    preview: true,
    partial: true,
    truncated: true,
    hear: built.playable,
    full_download: false,
    library_save: false,
    paywall_required: paywallRequired,
    next: paywallRequired ? 'paywall' : 'library',
    paywall: { required: paywallRequired, gate: 'paid_full_result' },
    preview_seconds: PREVIEW_SECONDS,
    playback: {
      kind: built.playable ? built.playbackKind : 'partial-bytes',
      playable: built.playable,
      seconds: PREVIEW_SECONDS,
      mime_type: built.playable ? built.playbackMime : built.downloadMime,
      filename: built.playable ? built.playbackName : built.filename,
      content_b64: playbackB64,
      bytes: playbackBytes.length,
    },
    download: {
      partial: true,
      full: false,
      filename: built.filename,
      mime_type: built.downloadMime,
      bytes: built.download.length,
      content_b64: downloadB64,
    },
    content_b64: downloadB64,
    filename: built.filename,
    mime_type: built.downloadMime,
    bytes: built.download.length,
    source_bytes: bytes.length,
  }, 200, {
    'x-shipsite-preview': 'partial',
    'x-full-download': '0',
    'x-paywall-required': paywallRequired ? '1' : '0',
  });
}
