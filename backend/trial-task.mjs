// Production measurement: one server-only trial_task row per logical job in
// shipsite_events. The row is written by this Worker at the settlement point
// (/api/quota/spend — the site's existing completion reporting, which only
// fires once the browser-side OMR has actually produced a usable result and
// the server holds its own evidence: the entitlement and the counters it just
// reserved). Browsers can never write it: the /api/_site/events route refuses
// the name "trial_task".
//
// Id: evs_ + first 16 lowercase hex of SHA-256 over the UTF-8 JSON array
// ["trial_task", projectId, stableJobId], INSERT OR IGNORE — a replay of the
// same logical job settles the same row again, never two.
//
// Props record only server-resolved facts:
// - access       "free" | "paid", from the entitlement the server reserved
//                (any non-free tier, packs included, is paid)
// - outcome      "ok" (usable delivery — the only settlement the server sees;
//                failed on-device jobs never reach the server)
// - cost_micros  actual total USD millionths incl. retries: 0 — the
//                conversion runs on the visitor's device, no server compute
// - allowance    the free limit per 30 days (3 pages) when access is free,
//                else null
// - hit          1 on the settlement where the account reached the free limit,
//                else 0
// - covered_from null: measurement is not yet continuous and complete under
//                this policy (a failed conversion leaves no server evidence,
//                so error outcomes cannot be settled without inventing them)
//
// Excluded: probes and tests (x-shipsite-probe / x-shipsite-qa-visit headers),
// the tool's own sample conversion (body.sample), and every job the server did
// not actually meter. No upload, personal-data, billing, quota or permission
// change: the row is derived from the request the server already served.

const ID_PREFIX = "evs_";

export async function trialTaskId(projectId, stableJobId) {
  const bytes = new TextEncoder().encode(JSON.stringify(["trial_task", projectId, stableJobId]));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  const hex = [...new Uint8Array(digest).slice(0, 8)].map((b) => b.toString(16).padStart(2, "0")).join("");
  return ID_PREFIX + hex;
}

export function stableJobIdFromBody(value, fallback) {
  const raw = String(value ?? "");
  return /^[A-Za-z0-9][A-Za-z0-9_-]{7,79}$/.test(raw) ? raw : fallback;
}

export async function settleTrialTask(db, env, record) {
  const projectId = String(env?.SHIPSITE_PROJECT_ID ?? "").trim();
  if (!projectId || !db) return false;
  const stableJobId = String(record?.stableJobId ?? "");
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]{7,79}$/.test(stableJobId)) return false;
  const access = record.access === "paid" || record.access === "free" ? record.access : null;
  const cost = Number.isFinite(record.costMicros) ? Math.max(0, Math.round(record.costMicros)) : null;
  const allowance = Number.isFinite(record.allowance) && record.allowance > 0 ? Math.round(record.allowance) : null;
  const props = JSON.stringify({
    access,
    outcome: record.outcome === "ok" ? "ok" : "error",
    cost_micros: cost,
    allowance,
    hit: record.hit ? 1 : 0,
    covered_from: record.coveredFrom ?? null,
  });
  const id = await trialTaskId(projectId, stableJobId);
  await db
    .prepare(
      `INSERT INTO shipsite_events (id, name, path, props, occurred_at, sid)
       VALUES (?, 'trial_task', ?, ?, ?, ?)
       ON CONFLICT(id) DO NOTHING`
    )
    .bind(
      id,
      String(record.path ?? "/api/quota/spend").slice(0, 200),
      props,
      new Date().toISOString(),
      String(record.subject ?? "").slice(0, 64)
    )
    .run();
  return true;
}
