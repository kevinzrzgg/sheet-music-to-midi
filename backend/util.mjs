// Shared helpers for the site's /api routes (backend-contract.md).

function appendCookies(target, source) {
  if (!source) return;
  if (source instanceof Headers) {
    if (typeof source.getSetCookie === "function") {
      for (const value of source.getSetCookie()) target.append("Set-Cookie", value);
    } else {
      source.forEach((value, key) => {
        if (key.toLowerCase() === "set-cookie") target.append("Set-Cookie", value);
      });
    }
    return;
  }
  const raw = source["Set-Cookie"] ?? source["set-cookie"];
  const list = raw == null ? [] : Array.isArray(raw) ? raw : [raw];
  for (const value of list) target.append("Set-Cookie", value);
}

export function json(data, status = 200, headers = {}) {
  const h = new Headers({ "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
  const extra = headers instanceof Headers ? headers : new Headers(headers);
  extra.forEach((value, key) => {
    if (key.toLowerCase() === "set-cookie") return;
    h.set(key, value);
  });
  // Never replace an earlier Set-Cookie. A Headers copy and a plain object both
  // collapse to one cookie, which drops smt_session and leaves the header signed out.
  appendCookies(h, headers);
  return new Response(JSON.stringify(data), { status, headers: h });
}

export function err(code, status = 400, extra = {}) {
  return json({ error: code, ...extra }, status);
}

export function getCookie(request, name) {
  const header = request.headers.get("cookie") ?? "";
  for (const part of header.split(/;\s*/)) {
    const eq = part.indexOf("=");
    if (eq > 0 && part.slice(0, eq) === name) return part.slice(eq + 1);
  }
  return null;
}

// Simple per-isolate rate limiter (QA's rate-limit probes are per-minute bursts;
// a per-isolate window is enough to catch runaway loops without a store).
const buckets = new Map();
export function rateLimit(key, max, windowMs) {
  const now = Date.now();
  let b = buckets.get(key);
  if (!b || now - b.start > windowMs) {
    b = { start: now, count: 0 };
    buckets.set(key, b);
  }
  b.count += 1;
  return b.count <= max;
}

export function monthPeriod(d = new Date()) {
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

// First day of the next month, "YYYY-MM-DD" — the visible reset date.
export function resetsAt(d = new Date()) {
  const next = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1));
  return next.toISOString().slice(0, 10);
}

// The anon subject: the smt_anon first-party cookie, or a fresh id the caller
// must set on its response (Set-Cookie header in `cookieToSet`).
export function anonSubject(request, cookieToSet) {
  const existing = getCookie(request, "smt_anon");
  if (existing) return existing;
  const fresh = crypto.randomUUID();
  cookieToSet.value = fresh;
  return fresh;
}

export function anonSetCookie(value) {
  return `smt_anon=${value}; Path=/; Max-Age=31536000; SameSite=Lax; Secure`;
}

// Signed-in caller (Google session cookie smt_session -> sessions/users).
// A funnel event the Worker itself saw (checkout_opened, checkout_error,
// signin_required, checkout_recovery, checkout_completed, limit_reached):
// one row in shipsite_events, the table the page's beacons write to, so a
// step is recorded even when the browser's marker or beacon was lost.
// Payment names the contract reserves (purchase, refund, checkout_started,
// checkout_completed, checkout_error) are written with an evs_ id; everything
// else is evt_. Never throws into the caller's response.
const EVENT_ID_PREFIX_EVS = new Set(["purchase", "refund", "checkout_started", "checkout_completed", "checkout_error"]);

export async function storeEvent(db, request, name, props = {}) {
  if (!db || !/^[a-z][a-z0-9_]{0,49}$/.test(name)) return false;
  try {
    let path = "/";
    try { path = new URL(request.url).pathname.slice(0, 200); } catch { path = "/"; }
    const cookieToSet = { value: null };
    const sid = anonSubject(request, cookieToSet);
    const reserved = EVENT_ID_PREFIX_EVS.has(name);
    const id = (reserved ? "evs_" : "evt_") + crypto.randomUUID().replace(/-/g, "").slice(0, 16);
    await db
      .prepare(`INSERT INTO shipsite_events (id, name, path, props, occurred_at, sid) VALUES (?, ?, ?, ?, ?, ?)`)
      .bind(id, name, path, JSON.stringify(props).slice(0, 2000), new Date().toISOString(), sid)
      .run();
    return true;
  } catch {
    return false;
  }
}

export async function sessionUser(db, request) {
  const sid = getCookie(request, "smt_session");
  if (sid) {
    const row = await db
      .prepare(
        `SELECT u.id, u.email, s.expires_at FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id = ?`
      )
      .bind(sid)
      .first();
    if (row) {
      const expires = row.expires_at && row.expires_at.includes(" ") ? `${row.expires_at.replace(" ", "T")}Z` : row.expires_at;
      if (!expires || expires >= new Date().toISOString()) return { id: row.id, email: row.email, sessionId: sid };
      return null;
    }
  }
  // The platform bridge's session cookie (shipsite_session -> shipsite_sessions,
  // token_hash = SHA-256 hex of the token): the very account the mounted auth
  // module's /api/auth/me reports, so every gated route reads the session the
  // same way. Expired rows read as signed out; the table may simply not exist
  // before the bridge is first used, which also reads as no session.
  const token = getCookie(request, "shipsite_session");
  if (token) {
    try {
      const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
      const tokenHash = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
      const session = await db
        .prepare(`SELECT user_sub, user_email, expires_at FROM shipsite_sessions WHERE token_hash = ?`)
        .bind(tokenHash)
        .first();
      if (session && session.user_sub) {
        if (session.expires_at && String(session.expires_at) < new Date().toISOString()) return null;
        // The real account row when this Google subject has one, so grants and
        // entitlements key on the same id the site's own sign-in created.
        const account = await db.prepare(`SELECT id, email FROM users WHERE google_sub = ?`).bind(session.user_sub).first();
        if (account) return { id: account.id, email: account.email ?? session.user_email ?? "", shipsiteSession: true };
        return { id: session.user_sub, email: session.user_email ?? "", shipsiteSession: true };
      }
    } catch { /* shipsite_sessions not created yet: reads as signed out */ }
  }
  return null;
}

// The buyer identity for payments: the signed-in user, else the smt_buyer
// cookie holding the payment-provider customer id a past checkout granted.
export function buyerCookie(request) {
  return getCookie(request, "smt_buyer");
}

export function buyerSetCookie(value) {
  return `smt_buyer=${value}; Path=/; Max-Age=31536000; SameSite=Lax; Secure`;
}
