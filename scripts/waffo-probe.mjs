// Diagnostic: does the constructor `environment` option change where Waffo's
// hosted checkout lives? Read-only apart from one throwaway test session per
// variant in the owner's own test environment (what preview checkout does).
import { WaffoPancake } from "@waffo/pancake-ts";

const merchantId = process.env.PAYMENT_TEST_MERCHANT_ID;
const pem = process.env.PAYMENT_TEST_PRIVATE_KEY;
const storeId = process.env.WAFFO_STORE_ID;
const productId = process.env.WAFFO_PRICE_PRO;
if (!merchantId || !pem || !storeId || !productId) {
  console.log("missing env: need PAYMENT_TEST_MERCHANT_ID, PAYMENT_TEST_PRIVATE_KEY, WAFFO_STORE_ID, WAFFO_PRICE_PRO");
  process.exit(2);
}

const buyer = `g_probe_${Math.random().toString(36).slice(2, 10)}`;
async function probe(label, client, extra) {
  try {
    const session = await client.checkout.authenticated.create({
      storeId,
      productId,
      currency: "USD",
      buyerIdentity: buyer,
      successUrl: "https://example.invalid/return",
      expiresInSeconds: 1800,
      ...extra,
    });
    const u = session?.checkoutUrl ?? "";
    let host = "";
    try { host = new URL(u).host + new URL(u).pathname.slice(0, 40); } catch { host = `unparseable:${u.slice(0, 60)}`; }
    console.log(`${label}: host=${host} session=${session?.sessionId ?? "none"}`);
  } catch (e) {
    console.log(`${label}: ERROR ${String(e?.message ?? e).slice(0, 200)}`);
  }
}

const withEnv = new WaffoPancake({ merchantId, privateKey: pem, environment: "test" });
const withoutEnv = new WaffoPancake({ merchantId, privateKey: pem });
await probe("constructor-env-test", withEnv, {});
await probe("constructor-none", withoutEnv, {});
await probe("constructor-none+session-env-test", withoutEnv, { environment: "test" });
