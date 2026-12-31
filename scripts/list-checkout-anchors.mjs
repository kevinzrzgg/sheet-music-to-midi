// Enumerates checkout controls in DOM order on the built /pricing/ page.
import { chromium } from "playwright";

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.goto("http://localhost:4179/pricing/", { waitUntil: "networkidle" });
const anchors = await page.$$eval(
  "a[data-shipsite-checkout], a[href*='/api/pay/checkout'], a[data-product]",
  (as) =>
    as.map((a, i) => ({
      i,
      href: a.getAttribute("href"),
      dataCheckout: a.getAttribute("data-shipsite-checkout"),
      dataProduct: a.getAttribute("data-product"),
      text: (a.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 70),
    })),
);
console.log(JSON.stringify(anchors, null, 2));
await browser.close();
