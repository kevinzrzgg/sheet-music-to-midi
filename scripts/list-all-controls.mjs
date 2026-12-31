// All links and buttons on /pricing/ in DOM order, with containers.
import { chromium } from "playwright";
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.goto("http://localhost:4179/pricing/", { waitUntil: "networkidle" });
const els = await page.$$eval("a, button", (as) =>
  as.map((a, i) => ({
    i,
    tag: a.tagName,
    href: a.getAttribute("href"),
    cls: a.getAttribute("class") ?? "",
    parentCls: a.parentElement?.getAttribute("class") ?? "",
    gpCls: a.parentElement?.parentElement?.getAttribute("class") ?? "",
    dataAttrs: Array.from(a.attributes)
      .filter((x) => x.name.startsWith("data-"))
      .map((x) => `${x.name}=${x.value}`)
      .join(" "),
    text: (a.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 50),
  })),
);
console.log(JSON.stringify(els, null, 1));
await browser.close();
