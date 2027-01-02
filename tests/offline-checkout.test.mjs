// Offline checkout harness for the Waffo payment mapping and the guest
// entitlement restore. Fixture: .shipsite/plan/offline-checkout.json (the
// approved pricing contract). A mock provider is injected through
// setWaffoClientForTests and every request is captured — no network, no real
// store, no credentials are read or copied. When the plan file is missing or
// lists no plans, only the rejection tests run.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createCheckoutSession, entitlement, claimGuestEntitlement, handlePay, PLANS, setWaffoClientForTests, payState } from "../backend/pay.mjs";

const ORIGIN = "https://site.example.test";
const STORE_ID = "STO_offline_fixture";

// plan id -> the price id the contract's mapping must charge with. The amounts
// and intervals come from the plan file itself; the price ids are this
// fixture's own env values (never a real catalog id).
const PRICE_VARS = {
  pro: "WAFFO_PRICE_PRO",
  "pro-annual": "WAFFO_PRICE_PRO_ANNUAL",
  studio: "WAFFO_PRICE_STUDIO",
  "studio-annual": "WAFFO_PRICE_STUDIO_ANNUAL",
  "credit-pack": "WAFFO_PRICE_CREDIT_PACK",
};

function fixtureEnv(overrides = {}) {
  const env = {
    SHIPSITE_ENVIRONMENT: "preview",
    SHIPSITE_PROJECT_ID: "proj_offline_fixture",
    WAFFO_STORE_ID: STORE_ID,
    PAYMENT_TEST_MERCHANT_ID: "mch_offline_fixture",
    PAYMENT_TEST_PRIVATE_KEY: "-----BEGIN PRIVATE KEY-----\nMIIfixture\n-----END PRIVATE KEY-----\n",
    // Pro monthly refuses to open without this code (fail closed, never a $9
    // first invoice). Tests that cover a missing code override it.
    WAFFO_INTRO_PROMO: "PROFIRST3",
  };
  for (const varName of Object.values(PRICE_VARS)) env[varName] = `wp_${varName.toLowerCase()}`;
  return { ...env, ...overrides };
}

const captured = [];
function installMockProvider() {
  captured.length = 0;
  const session = () => ({
    checkoutUrl: "https://pay.example.test/checkout/offline_fixture",
    sessionId: `cs_offline_${captured.length}`,
    expiresAt: new Date(Date.now() + 3600_000).toISOString(),
  });
  setWaffoClientForTests({
    checkout: {
      authenticated: {
        create: async (params) => {
          captured.push({ ...params, method: "subscription" });
          return session();
        },
      },
      onetime: {
        create: async (params) => {
          captured.push({ ...params, method: "onetime" });
          return session();
        },
      },
    },
  });
}

// Read the contract fixture; a missing file or an empty plans list degrades to
// rejection tests only.
function loadFixture() {
  try {
    const parsed = JSON.parse(readFileSync(new URL("../../.shipsite/plan/offline-checkout.json", import.meta.url), "utf8"));
    const plans = Array.isArray(parsed?.plans) ? parsed.plans : [];
    return { plans, reject: Array.isArray(parsed?.reject) ? parsed.reject : [] };
  } catch {
    return { plans: [], reject: ["missing_price", "unknown_plan", "wrong_interval"] };
  }
}

const fixture = loadFixture();

beforeEach(() => {
  installMockProvider();
});

// The interval the contract names vs. the plan's billing period. "none" is the
// one-time pack.
function periodMatches(plan, interval) {
  if (interval === "none") return plan.one_time === true;
  return plan.period === interval && !plan.one_time;
}

test("checkout maps every contract plan to its own price id, store and currency", async () => {
  if (fixture.plans.length === 0) return; // rejection-only mode
  const env = fixtureEnv();
  for (const entry of fixture.plans) {
    const plan = PLANS[entry.planId];
    assert.ok(plan, `plan ${entry.planId} exists in PLANS`);
    assert.equal(plan.price_usd, entry.amountUsd, `${entry.planId} amount matches the contract`);
    assert.ok(periodMatches(plan, entry.interval), `${entry.planId} billing interval matches the contract (${entry.interval})`);

    const res = await createCheckoutSession(env, ORIGIN, entry.planId, { identity: "g_offline_guest" });
    assert.equal(res.ok, true, `${entry.planId} checkout created`);
    assert.match(res.url, /^https:\/\//);
    const call = captured[captured.length - 1];
    assert.equal(call.productId, env[PRICE_VARS[entry.planId]], `${entry.planId} charges its own price id`);
    assert.equal(call.storeId, STORE_ID, `${entry.planId} session is store-scoped`);
    assert.equal(call.currency, "USD");
    assert.equal(call.method, plan.one_time ? "onetime" : "subscription", `${entry.planId} uses ${plan.one_time ? "one-time" : "subscription"} checkout`);
    if (plan.id === "pro" && plan.intro_price_usd) {
      assert.equal(call.promotionCode, env.WAFFO_INTRO_PROMO, `${entry.planId} applies the intro promo`);
    } else {
      assert.equal(call.promotionCode, undefined, `${entry.planId} does not send the intro promo`);
    }
    assert.equal(call.metadata.shipsite_tier_id, entry.planId);
    assert.match(call.orderMerchantExternalId, /^smt_/);
    // wrong-interval guard: a monthly plan never charges the annual price id
    // and vice versa.
    for (const [otherId, varName] of Object.entries(PRICE_VARS)) {
      if (otherId !== entry.planId && periodMatches(plan, entry.interval)) {
        if (entry.interval !== "none" && PLANS[otherId]?.period !== plan.period) {
          assert.notEqual(call.productId, env[varName], `${entry.planId} must not charge ${otherId}'s price id`);
        }
      }
    }
  }
});

test("rejects an unknown plan before any provider call", async () => {
  const env = fixtureEnv();
  const res = await createCheckoutSession(env, ORIGIN, "studio-plus", { identity: "g_offline_guest" });
  assert.equal(res.ok, false);
  assert.equal(res.reason, "unknown_plan");
  assert.equal(captured.length, 0, "no provider call for an unknown plan");
});

test("rejects a plan whose price is missing before any provider call", async () => {
  const env = fixtureEnv({ WAFFO_PRICE_STUDIO: undefined });
  const res = await createCheckoutSession(env, ORIGIN, "studio", { identity: "g_offline_guest" });
  assert.equal(res.ok, false);
  assert.equal(res.reason, "price_missing");
  assert.equal(captured.length, 0, "no provider call without a price");
});

test("rejects a wrong period: no quarterly or daily billing exists in the contract", async () => {
  const env = fixtureEnv();
  for (const wrong of ["pro-quarterly", "pro-daily", "studio-quarterly", "pack-10-monthly"]) {
    const res = await createCheckoutSession(env, ORIGIN, wrong, { identity: "g_offline_guest" });
    assert.equal(res.ok, false, `${wrong} is not a contract plan`);
    assert.equal(res.reason, "unknown_plan");
  }
  assert.equal(captured.length, 0, "no provider call for any wrong-period request");
});

test("rejects every plan when the store id is missing", async () => {
  const env = fixtureEnv({ WAFFO_STORE_ID: undefined });
  const res = await createCheckoutSession(env, ORIGIN, "pro", { identity: "g_offline_guest" });
  assert.equal(res.ok, false);
  assert.equal(res.reason, "unavailable");
  assert.equal(res.detail, "store_id_missing");
  assert.equal(captured.length, 0, "no provider call without a store");
});

test("payState reports test mode with the fixture's product ids", () => {
  const state = payState(fixtureEnv());
  assert.equal(state.mode, "test");
  assert.equal(state.keysBound, true);
  for (const entry of fixture.plans) {
    assert.equal(state.products[entry.planId], fixtureEnv()[PRICE_VARS[entry.planId]]);
  }
});

// ---- guest entitlement restore (fixtures only) ----

// A tiny D1 stand-in covering the exact statements the restore path runs.
function fakeDb() {
  const t = {
    shipsite_plans: [],
    checkout_sessions: [],
    pack_grants: [],
  };
  function firstOf(rows) {
    return async () => rows[0] ?? null;
  }
  return {
    tables: t,
    prepare(sql) {
      const api = {
        bind(...vals) {
          api.vals = vals;
          return api;
        },
        async first() {
          if (/SELECT tier FROM shipsite_plans WHERE user_id = \?/.test(sql)) {
            return t.shipsite_plans.filter((r) => r.user_id === api.vals[0])[0] ?? null;
          }
          if (/SELECT tier, status, stripe_customer_id FROM shipsite_plans WHERE user_id = \?/.test(sql)) {
            return t.shipsite_plans.filter((r) => r.user_id === api.vals[0])[0] ?? null;
          }
          if (/SELECT tier, status, user_id FROM shipsite_plans WHERE stripe_customer_id = \?/.test(sql)) {
            return t.shipsite_plans.filter((r) => r.stripe_customer_id === api.vals[0])[0] ?? null;
          }
          if (/SELECT p\.user_id AS guest_id FROM shipsite_plans p/.test(sql)) {
            const [email, userId] = api.vals;
            for (const cs of t.checkout_sessions) {
              if (cs.email !== email || cs.user_id === userId) continue;
              const plan = t.shipsite_plans.find((r) => r.user_id === cs.user_id && r.stripe_customer_id === cs.user_id);
              if (plan) return { guest_id: cs.user_id };
            }
            return null;
          }
          return null;
        },
        async run() {
          let changes = 0;
          if (/UPDATE shipsite_plans SET user_id = \? WHERE user_id = \?/.test(sql)) {
            for (const r of t.shipsite_plans) if (r.user_id === api.vals[1]) { r.user_id = api.vals[0]; changes++; }
          } else if (/UPDATE checkout_sessions SET user_id = \? WHERE user_id = \?/.test(sql)) {
            for (const r of t.checkout_sessions) if (r.user_id === api.vals[1]) { r.user_id = api.vals[0]; changes++; }
          } else if (/UPDATE pack_grants SET user_id = \? WHERE user_id = \?/.test(sql)) {
            for (const r of t.pack_grants) if (r.user_id === api.vals[1]) { r.user_id = api.vals[0]; changes++; }
          }
          return { meta: { changes } };
        },
      };
      return api;
    },
  };
}

function seededDb() {
  const db = fakeDb();
  // A guest bought without signing in: the entitlement keys on the buyer
  // identity itself (user_id = stripe_customer_id = g_…), recorded by the
  // signed webhook with the buyer email on the checkout row.
  db.tables.shipsite_plans.push({ user_id: "g_guestfixture", tier: "studio", status: "active", stripe_customer_id: "g_guestfixture" });
  db.tables.checkout_sessions.push({ session_id: "cs_offline_1", external_id: "smt_fixture", plan_id: "studio", user_id: "g_guestfixture", email: "buyer@example.test", status: "granted" });
  db.tables.pack_grants.push({ user_id: "g_guestfixture", pack: "pack-10", pages_left: 10 });
  return db;
}

const ACCOUNT = { id: "u_acc_fixture", email: "buyer@example.test" };
// Another device: no smt_buyer cookie in the jar at all.
const DEVICE_REQUEST = () => new Request(`${ORIGIN}/api/pay/restore`, { method: "POST", headers: { accept: "application/json" } });

test("a signed-in account claims a guest entitlement by the verified paid email", async () => {
  const db = seededDb();
  const before = await entitlement(db, DEVICE_REQUEST(), ACCOUNT);
  assert.equal(before.tier, "free", "no entitlement before the claim, on any device");
  const res = await handlePay("/pay/restore", DEVICE_REQUEST(), fixtureEnv(), db, ACCOUNT);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.ok, true);
  assert.equal(body.restored, true);
  assert.equal(body.plan, "studio");
});

test("the same entitlement answers on another device with no buyer cookie", async () => {
  const db = seededDb();
  await handlePay("/pay/restore", DEVICE_REQUEST(), fixtureEnv(), db, ACCOUNT);
  const after = await entitlement(db, DEVICE_REQUEST(), ACCOUNT);
  assert.equal(after.tier, "studio", "the plan follows the account, not the cookie");
  // The guest rows moved onto the account, sessions and pack grants included.
  assert.equal(db.tables.shipsite_plans[0].user_id, "u_acc_fixture");
  assert.equal(db.tables.checkout_sessions[0].user_id, "u_acc_fixture");
  assert.equal(db.tables.pack_grants[0].user_id, "u_acc_fixture");
  // The buyer's own device still reads the same entitlement through its
  // original cookie: the moved row keeps the guest buyer identity it was
  // granted under, so the paying device never loses access.
  const cookieReq = new Request(`${ORIGIN}/api/pay/plan`, { headers: { cookie: "smt_buyer=g_guestfixture" } });
  const fromCookie = await entitlement(db, cookieReq, null);
  assert.equal(fromCookie.tier, "studio", "guest read-back still serves the paid tier after the claim");
});

test("an account with a different email never claims the guest entitlement", async () => {
  const db = seededDb();
  const stranger = { id: "u_other_fixture", email: "stranger@example.test" };
  const res = await handlePay("/pay/restore", DEVICE_REQUEST(), fixtureEnv(), db, stranger);
  const body = await res.json();
  assert.equal(body.ok, true);
  assert.equal(body.restored, false);
  assert.equal(body.plan, "free");
  assert.equal(db.tables.shipsite_plans[0].user_id, "g_guestfixture", "untouched");
  const after = await entitlement(db, DEVICE_REQUEST(), stranger);
  assert.equal(after.tier, "free");
});

test("a second restore is a no-op, not a double grant", async () => {
  const db = seededDb();
  await handlePay("/pay/restore", DEVICE_REQUEST(), fixtureEnv(), db, ACCOUNT);
  const res = await handlePay("/pay/restore", DEVICE_REQUEST(), fixtureEnv(), db, ACCOUNT);
  const body = await res.json();
  assert.equal(body.ok, true);
  assert.equal(body.already, true);
  assert.equal(body.restored, false);
});

test("restore never grants from a URL: GET is refused, anonymous POST is refused", async () => {
  const db = seededDb();
  const get = await handlePay("/pay/restore", new Request(`${ORIGIN}/api/pay/restore`, { method: "GET" }), fixtureEnv(), db, ACCOUNT);
  assert.equal(get.status, 405, "a GET (return URL, link, prefetch) can never grant");
  const anon = await handlePay("/pay/restore", DEVICE_REQUEST(), fixtureEnv(), db, null);
  assert.equal(anon.status, 401);
  const anonBody = await anon.json();
  assert.equal(anonBody.signedIn, false);
  assert.equal(db.tables.shipsite_plans[0].user_id, "g_guestfixture", "nothing granted anonymously");
});

// ---- Pro intro promo and one-time page pack ----

test("guest Pro monthly checkout applies the intro promo and does not open at $9", async () => {
  const env = fixtureEnv();
  const res = await createCheckoutSession(env, ORIGIN, "pro", { identity: "g_offline_guest" });
  assert.equal(res.ok, true);
  assert.match(res.url, /^https:\/\//);
  assert.equal(res.discount, "PROFIRST3");
  assert.equal(captured.length, 1);
  assert.equal(captured[0].method, "subscription");
  assert.equal(captured[0].promotionCode, "PROFIRST3");
  assert.equal(captured[0].productId, env.WAFFO_PRICE_PRO);
  assert.equal(captured[0].buyerIdentity, "g_offline_guest");
  assert.equal(PLANS.pro.price_usd, 9);
  assert.equal(PLANS.pro.intro_price_usd, 3);
});

test("signed-in Pro monthly checkout uses the same intro promo", async () => {
  const env = fixtureEnv();
  const res = await createCheckoutSession(env, ORIGIN, "pro", {
    identity: "u_acc_fixture",
    email: "buyer@example.test",
    userId: "u_acc_fixture",
  });
  assert.equal(res.ok, true);
  assert.equal(res.discount, "PROFIRST3");
  assert.equal(captured.at(-1).method, "subscription");
  assert.equal(captured.at(-1).promotionCode, "PROFIRST3");
  assert.equal(captured.at(-1).buyerEmail, "buyer@example.test");
  assert.equal(captured.at(-1).lockBuyerEmail, true);
});

test("missing intro promo fails closed for Pro monthly and does not call the provider", async () => {
  const res = await createCheckoutSession(fixtureEnv({ WAFFO_INTRO_PROMO: undefined }), ORIGIN, "pro", { identity: "g_offline_guest" });
  assert.equal(res.ok, false);
  assert.equal(res.reason, "promotion_failed");
  assert.equal(res.detail, "promo_missing");
  assert.equal(captured.length, 0);
});

test("blank intro promo fails closed for Pro monthly", async () => {
  const res = await createCheckoutSession(fixtureEnv({ WAFFO_INTRO_PROMO: "  " }), ORIGIN, "pro", { identity: "g_offline_guest" });
  assert.equal(res.ok, false);
  assert.equal(res.reason, "promotion_failed");
  assert.equal(res.detail, "promo_missing");
  assert.equal(captured.length, 0);
});

test("rejected intro promo fails closed and is not retried at full price", async () => {
  setWaffoClientForTests({
    checkout: {
      authenticated: {
        create: async (params) => {
          captured.push({ ...params, method: "subscription" });
          throw new Error("promotion_rejected");
        },
      },
      onetime: {
        create: async (params) => {
          captured.push({ ...params, method: "onetime" });
          return { checkoutUrl: "https://pay.example.test/should-not-use", sessionId: "cs_once" };
        },
      },
    },
  });
  const res = await createCheckoutSession(fixtureEnv({ WAFFO_INTRO_PROMO: "DEADCODE" }), ORIGIN, "pro", { identity: "g_offline_guest" });
  assert.equal(res.ok, false);
  assert.equal(res.reason, "promotion_failed");
  assert.equal(captured.length, 1);
  assert.equal(captured[0].method, "subscription");
  assert.equal(captured[0].promotionCode, "DEADCODE");
});

test("annual Pro and Studio do not send the intro promo", async () => {
  const env = fixtureEnv();
  for (const planId of ["pro-annual", "studio", "studio-annual"]) {
    const res = await createCheckoutSession(env, ORIGIN, planId, { identity: "g_offline_guest" });
    assert.equal(res.ok, true, planId);
    const call = captured.at(-1);
    assert.equal(call.method, "subscription", planId);
    assert.equal(call.promotionCode, undefined, planId);
    assert.equal(call.productId, env[PRICE_VARS[planId]], planId);
  }
  assert.equal(PLANS.studio.price_usd, 19);
  assert.equal(PLANS.studio.intro_price_usd, undefined);
  assert.equal(PLANS["pro-annual"].intro_price_usd, undefined);
});

test("guest credit-pack opens a one-time $6 checkout, not a subscription session", async () => {
  const env = fixtureEnv();
  const res = await createCheckoutSession(env, ORIGIN, "credit-pack", { identity: "g_offline_guest" });
  assert.equal(res.ok, true);
  assert.match(res.url, /^https:\/\//);
  assert.equal(res.discount, null);
  assert.equal(captured.length, 1);
  assert.equal(captured[0].method, "onetime");
  assert.equal(captured[0].productId, env.WAFFO_PRICE_CREDIT_PACK);
  assert.equal(captured[0].storeId, STORE_ID);
  assert.equal(captured[0].currency, "USD");
  assert.equal(captured[0].buyerIdentity, "g_offline_guest");
  assert.equal(captured[0].promotionCode, undefined);
  assert.equal(captured[0].metadata.shipsite_tier_id, "credit-pack");
  assert.equal(PLANS["credit-pack"].price_usd, 6);
  assert.equal(PLANS["credit-pack"].one_time, true);
  assert.equal(PLANS["credit-pack"].pages_limit, 25);
  assert.equal(PLANS["credit-pack"].intro_price_usd, undefined);
});

test("signed-in credit-pack uses the same one-time checkout", async () => {
  const env = fixtureEnv();
  const res = await createCheckoutSession(env, ORIGIN, "credit-pack", {
    identity: "u_acc_fixture",
    email: "buyer@example.test",
    userId: "u_acc_fixture",
  });
  assert.equal(res.ok, true);
  assert.equal(captured.at(-1).method, "onetime");
  assert.equal(captured.at(-1).productId, env.WAFFO_PRICE_CREDIT_PACK);
  assert.equal(captured.at(-1).promotionCode, undefined);
  assert.equal(captured.at(-1).buyerEmail, "buyer@example.test");
});

test("credit-pack does not fall back to subscription checkout when one-time create fails", async () => {
  setWaffoClientForTests({
    checkout: {
      authenticated: {
        create: async (params) => {
          captured.push({ ...params, method: "subscription" });
          return { checkoutUrl: "https://pay.example.test/should-not-use", sessionId: "cs_sub" };
        },
      },
      onetime: {
        create: async () => {
          throw new Error("onetime_rejected");
        },
      },
    },
  });
  const res = await createCheckoutSession(fixtureEnv(), ORIGIN, "credit-pack", { identity: "g_offline_guest" });
  assert.equal(res.ok, false);
  assert.equal(res.reason, "unavailable");
  assert.notEqual(res.reason, "promotion_failed");
  assert.equal(captured.length, 0);
});

test("credit-pack does not use subscription checkout when one-time create is absent", async () => {
  setWaffoClientForTests({
    checkout: {
      authenticated: {
        create: async (params) => {
          captured.push({ ...params, method: "subscription" });
          return { checkoutUrl: "https://pay.example.test/should-not-use", sessionId: "cs_sub" };
        },
      },
    },
  });
  const res = await createCheckoutSession(fixtureEnv(), ORIGIN, "credit-pack", { identity: "g_offline_guest" });
  assert.equal(res.ok, false);
  assert.equal(res.reason, "unavailable");
  assert.equal(res.detail, "onetime_checkout_unavailable");
  assert.equal(captured.length, 0);
});

test("credit-pack with a missing price does not open a session", async () => {
  const res = await createCheckoutSession(fixtureEnv({ WAFFO_PRICE_CREDIT_PACK: undefined }), ORIGIN, "credit-pack", { identity: "g_offline_guest" });
  assert.equal(res.ok, false);
  assert.equal(res.reason, "price_missing");
  assert.equal(captured.length, 0);
});
