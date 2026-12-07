// Measures the site's plan facts against the pricing contract's frozen numbers.
import assert from "node:assert/strict";

const url = process.env.SHIPSITE_URL;
if (!url) throw new Error("SHIPSITE_URL not set");
const res = await fetch(new URL("/api/pay/plan", url));
const body = await res.json();
const checks = [];
function m(name, ok, value, detail) {
  checks.push({ name, ok, value, detail });
  console.log("MEASURE " + JSON.stringify({ name, ok, value, detail }));
}

m("plan route answers json", res.ok && !!body.plans, res.status, "/api/pay/plan");
m("free monthly pages", body.plans?.free?.monthly_pages === 3, body.plans?.free?.monthly_pages, "contract: 3");
m("pro monthly pages", body.plans?.pro?.monthly_pages === 60, body.plans?.pro?.monthly_pages, "contract: 60");
m("studio monthly pages", body.plans?.studio?.monthly_pages === 200, body.plans?.studio?.monthly_pages, "contract: 200");
m("free batch size", body.plans?.free?.batch_size === 1, body.plans?.free?.batch_size, "contract: 1");
m("pro batch size", body.plans?.pro?.batch_size === 10, body.plans?.pro?.batch_size, "contract: 10");
m("studio batch size", body.plans?.studio?.batch_size === 40, body.plans?.studio?.batch_size, "contract: 40");
m("free no library", body.plans?.free?.library_enabled === false, body.plans?.free?.library_enabled, "contract: paid only");

// Transport probes on the deployed origin.
const httpRes = await fetch(url.replace("https://", "http://"), { redirect: "manual" }).catch(() => null);
if (httpRes) m("http redirects to https", [301, 308].includes(httpRes.status), httpRes.status, "301 GET / 308 other");
const noslash = await fetch(new URL("/pricing", url), { redirect: "manual" });
m("page without slash redirects 308", noslash.status === 308, noslash.status, "/pricing -> /pricing/");
const staticUrl = new URL("/_next/static/", url);
const html = await (await fetch(new URL("/", url))).text();
const asset = html.match(/\/_next\/static\/[^"']+?\.(?:css|js)/)?.[0];
if (asset) {
  const a = await fetch(new URL(asset, url));
  m("hashed asset immutable", /max-age=31536000/.test(a.headers.get("cache-control") ?? ""), a.headers.get("cache-control"), asset);
}
const robotsMeta = /name="robots" content="noindex/.test(html);
const prodHost = !/workers\.dev/.test(new URL(url).host);
m("preview noindex", prodHost || robotsMeta, robotsMeta, "robots meta on preview");

if (!checks.every((c) => c.ok)) process.exit(1);
