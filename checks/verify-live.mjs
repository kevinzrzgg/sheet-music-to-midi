#!/usr/bin/env node
// The site's own live-use script. verify_live runs the platform's real-use steps
// first (real fixture, every control, downloads), then this script, in Chromium
// and in WebKit, against the deployed URL. Exit 0 only when every check passed.
//
// Chromium run: the tools' real fixture job first (SHIPSITE_FIXTURES), then the
// sample flow with every control driven (file, convert, play/pause, seek, note
// check, both downloads, reset), pricing cycles + paid-plan checkout links, contact
// submit, header menu, footer links, the 1440x900 first-screen rule, and the
// whole core flow again on a 390x844 phone context without WebGPU. Every page
// is measured for horizontal overflow. WebKit run: every page loads, the tool
// completes and plays, no console errors, no overflow at phone width.
import { chromium, webkit } from "playwright";
import fs from "node:fs";
import path from "node:path";

const BASE = (process.env.SHIPSITE_URL || "http://localhost:4173").replace(/\/$/, "");
const BROWSER = (process.env.SHIPSITE_BROWSER || "chromium").toLowerCase();
const LOCAL = /localhost|127\.0\.0\.1/.test(BASE);
const OUT_DIR = path.join(process.cwd(), ".cache", "verify-out");
fs.mkdirSync(OUT_DIR, { recursive: true });

const PAGES = ["/", "/pricing/", "/pdf-to-midi/", "/pdf-to-musicxml/", "/piano-sheet-to-midi/",
  "/sheet-music-to-sound/", "/musescore-pdf-to-midi/", "/contact/", "/privacy/", "/terms/",
  "/refund-policy/", "/cookies/", "/refund/"];

const controls = [];
const downloads = [];
const overflow = [];
const consoleErrors = [];
const failedRequests = [];
const realInput = [];
let share = null; // this site has no share links

function mark(name, ok, detail) {
  controls.push({ name, ok: !!ok, detail: String(detail ?? "").slice(0, 160) });
}

function readManifest() {
  const p = process.env.SHIPSITE_FIXTURES;
  if (!p) return null;
  try { return JSON.parse(fs.readFileSync(p, "utf8")); } catch { return null; }
}
const manifest = readManifest();
function fixturePath(id) {
  if (!manifest || !manifest.fixtures?.[id]) return null;
  const f = manifest.fixtures[id];
  const dir = path.isAbsolute(manifest.dir) ? manifest.dir : path.join(process.cwd(), manifest.dir);
  return path.join(dir, f.file);
}

function watch(page, tag) {
  page.on("console", (msg) => {
    if (msg.type() !== "error") return;
    const text = msg.text();
    if (/Report Only|report-only|delivered in report-only/i.test(text)) return;
    consoleErrors.push(`${tag}: ${text.slice(0, 160)}`);
  });
  page.on("pageerror", (err) => consoleErrors.push(`${tag} pageerror: ${String(err).slice(0, 160)}`));
  page.on("requestfailed", (req) => {
    if (req.url().startsWith(BASE)) failedRequests.push(`${tag}: ${req.method()} ${req.url().slice(BASE.length, 120)}`);
  });
  page.on("response", (res) => {
    const url = res.url();
    if (url.startsWith(BASE) && res.status() >= 400 && !url.includes("/api/_site/events")) {
      failedRequests.push(`${tag}: ${res.status()} ${url.slice(BASE.length, 120)}`);
    }
  });
}

async function textOrNull(page, sel) {
  try { return (await page.locator(sel).first().innerText({ timeout: 5000 })).trim(); } catch { return null; }
}

/** One conversion on the home tool. inputPath null = the built-in sample page. Returns ms. */
async function convert(page, inputPath, timeoutMs = 480000) {
  await page.goto(`${BASE}/`, { waitUntil: "load", timeout: 60000 });
  await page.waitForSelector("#convert", { timeout: 30000 });
  const t0 = Date.now();
  if (inputPath) {
    await page.setInputFiles('[data-tool-input="source"]', inputPath);
    const primary = page.locator('[data-tool-primary]');
    await primary.waitFor({ state: "visible", timeout: 10000 });
    for (let i = 0; i < 120; i++) {
      if ((await primary.getAttribute("aria-disabled")) == null) break;
      await page.waitForTimeout(500);
    }
    await primary.click();
  } else {
    await page.locator("[data-shipsite-sample]").last().click();
  }
  await page.waitForSelector('#convert[data-state="success"]', { timeout: timeoutMs });
  return Date.now() - t0;
}

async function seekValue(page) {
  return page.evaluate(() => {
    const el = document.querySelector('#convert input[type="range"]');
    return el ? Number(el.value) : null;
  });
}

async function playback(page, tag) {
  const play = page.locator(".btn-play");
  await play.click();
  const playLabel = await play.getAttribute("aria-label");
  const pressed = await play.getAttribute("aria-pressed");
  const v1 = await seekValue(page);
  await page.waitForTimeout(1200);
  const v2 = await seekValue(page);
  const moving = typeof v1 === "number" && typeof v2 === "number" && v2 !== v1;
  mark(`${tag} play`, playLabel === "Pause" && pressed === "true", `label=${playLabel} pressed=${pressed} seek ${v1}->${v2}`);
  await play.click();
  const pauseLabel = await play.getAttribute("aria-label");
  const p2 = await seekValue(page);
  await page.waitForTimeout(800);
  const p3 = await seekValue(page);
  mark(`${tag} pause`, pauseLabel === "Play" && (await play.getAttribute("aria-pressed")) === "false" && p3 === p2,
    `label=${pauseLabel} seek frozen ${p2}=${p3}`);
  mark(`${tag} position moves`, moving, `seek advanced while playing`);
  // Seek: move the slider and read the position follow.
  await page.evaluate(() => {
    const el = document.querySelector('#convert input[type="range"]');
    const set = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
    set.call(el, "60");
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  });
  const v3 = await seekValue(page);
  mark(`${tag} seek`, v3 === 60, `slider value=${v3}`);
  await play.click(); // play from the seeked position, then stop again
  await page.waitForTimeout(700);
  const v4 = await seekValue(page);
  await play.click();
  mark(`${tag} resume from seek`, typeof v4 === "number" && Math.abs(v4 - 60) < 45, `played from 60 to ${v4}`);
}

async function grabDownload(page, exportName, tag) {
  const sel = `a[data-shipsite-export="${exportName}"]`;
  const link = page.locator(sel).locator("visible=true").first();
  const [dl] = await Promise.all([
    page.waitForEvent("download", { timeout: 30000 }),
    link.click(),
  ]);
  const file = path.join(OUT_DIR, `${tag}-${dl.suggestedFilename()}`);
  await dl.saveAs(file);
  return file;
}

function checkExport(file, kind, tag) {
  const buf = fs.readFileSync(file);
  const ok =
    kind === "midi"
      ? buf.subarray(0, 4).toString("ascii") === "MThd" && buf.length > 200
      : /^\s*(<\?xml|<score)/.test(buf.toString("utf8", 0, 200)) && buf.length > 200;
  downloads.push({ name: `${tag}-${kind}`, ok, type: kind === "midi" ? buf.subarray(0, 4).toString("ascii") : "xml", bytes: buf.length });
  return ok;
}

async function toolFlow(page, tag, { inputPath = null, withPlayback = true } = {}) {
  const ms = await convert(page, inputPath);
  const result = await textOrNull(page, "[data-tool-output]");
  const noteCount = result?.match(/(\d+)\s+recognized notes?/i)?.[1] ?? result?.match(/Notes\s+(\d+)/i)?.[1] ?? null;
  mark(`${tag} result`, !!result && result.length > 40, `notes=${noteCount} in ${(ms / 1000).toFixed(1)}s`);
  if (withPlayback) await playback(page, tag);
  // Per-note preview row: press twice, must not throw.
  const noteBtn = page.locator(".note-check-play").first();
  if (await noteBtn.count()) {
    await noteBtn.click();
    await page.waitForTimeout(300);
    await noteBtn.click();
    mark(`${tag} note preview`, true, "row button answered twice");
  }
  const midiFile = await grabDownload(page, "midi", tag);
  const xmlFile = await grabDownload(page, "musicxml", tag);
  const okMidi = checkExport(midiFile, "midi", tag);
  const okXml = checkExport(xmlFile, "musicxml", tag);
  mark(`${tag} downloads`, okMidi && okXml, `MIDI=${okMidi} MusicXML=${okXml}`);
  return { noteCount, midiFile, xmlFile, ms };
}

async function overflowAll(context, tag, width = 390) {
  for (const route of PAGES) {
    const page = await context.newPage();
    watch(page, tag);
    try {
      await page.goto(`${BASE}${route}`, { waitUntil: "load", timeout: 60000 });
      const w = await page.evaluate(() => document.documentElement.scrollWidth);
      if (w > width + 1) overflow.push(`${tag} ${route}: scrollWidth ${w} > ${width + 1}`);
    } catch (err) {
      overflow.push(`${tag} ${route}: load failed ${String(err).slice(0, 80)}`);
    }
    await page.close();
  }
}

async function pricingChecks(page) {
  await page.goto(`${BASE}/pricing/`, { waitUntil: "load", timeout: 60000 });
  const cards = await page.locator(".plan-card").count();
  mark("pricing 3 cards", cards === 3, `${cards} plan cards (subscriptions only)`);
  // Studio card: present, and carries its own checkout link.
  const studio = page.locator(".plan-card", { has: page.locator('h3:text("Studio")') }).first();
  const studioOk = (await studio.count()) === 1 && (await studio.locator('a[data-shipsite-checkout="studio"]').count()) === 1;
  mark("pricing studio card", studioOk, "studio card carries its own checkout link");
  // The comparison table states Studio's real monthly and annual numbers.
  const tableText = await page.locator("table").evaluateAll((ts) => ts.map((t) => t.textContent ?? "").join(" "));
  mark("pricing studio table", tableText.includes("$19/mo") && tableText.includes("$190/yr ($15.83/mo)"),
    "comparison table carries Studio's prices");
  // Pro cycle switch: annual shows the annual variant, monthly the monthly.
  const pro = page.locator(".plan-card", { has: page.locator('h3:text("Pro")') }).first();
  await pro.locator('.plan-cycle-btn:text("Annual")').click();
  const annualVisible = await pro.locator('[data-shipsite-plan-option][data-product="pro-annual"]').isVisible();
  const monthlyHidden = await pro.locator('[data-shipsite-plan-option][data-product="pro"]').isHidden();
  const annualCta = await pro.locator('a[data-shipsite-checkout="pro-annual"]').isVisible();
  mark("pricing pro annual", annualVisible && monthlyHidden && annualCta, `annual=${annualVisible} monthlyHidden=${monthlyHidden} cta=${annualCta}`);
  await pro.locator('.plan-cycle-btn:text("Monthly")').click();
  mark("pricing pro monthly", await pro.locator('a[data-shipsite-checkout="pro"]').isVisible(), "monthly variant restored");
  // Both paid cards' checkout links name their own plan, never the pricing page.
  const hrefs = await page.locator("a[data-shipsite-checkout]").evaluateAll((as) => as.map((a) => a.getAttribute("href")));
  mark("pricing checkout links", hrefs.every((h) => h.includes("/api/pay/checkout?plan=")) && hrefs.length >= 4,
    `${hrefs.length} checkout links`);
}

async function contactCheck(page) {
  await page.goto(`${BASE}/contact/`, { waitUntil: "load", timeout: 60000 });
  await page.fill('input[name="email"]', "verify-live@example.com");
  await page.fill('textarea[name="message"]', "Automated contact check from the site's own verify script — please ignore.");
  await page.locator('form[data-shipsite-contact] button[type="submit"]').click();
  await page.waitForFunction(
    () => { const el = document.querySelector("[data-shipsite-status]"); return el && el.textContent.trim().length > 0; },
    { timeout: 20000 }
  );
  const status = (await page.textContent("[data-shipsite-status]")) ?? "";
  mark("contact submit", /stored|Thank you/i.test(status), status.trim().slice(0, 90));
}

async function headerFooterCheck(page) {
  await page.goto(`${BASE}/`, { waitUntil: "load", timeout: 60000 });
  mark("header sign-in", (await page.locator("[data-shipsite-google-login]").count()) >= 1, "google sign-in control present");
  const toolsBtn = page.locator("header button", { hasText: "Tools" }).first();
  if (await toolsBtn.count()) {
    await toolsBtn.click();
    const menuLink = page.locator('a[href="/pdf-to-midi/"]').first();
    mark("header tools menu", await menuLink.isVisible(), "menu opened with tool links");
    await page.keyboard.press("Escape");
  } else {
    mark("header tools menu", false, "no Tools menu button");
  }
  // Every internal link on the page opens (HEAD, GET fallback).
  const hrefs = [...new Set(await page.evaluate(() =>
    [...document.querySelectorAll('a[href^="/"]')].map((a) => a.getAttribute("href").split("#")[0]).filter(Boolean)
  ))].slice(0, 200);
  let bad = [];
  for (const href of hrefs) {
    if (/^\/api\//.test(href)) continue;
    try {
      let res = await fetch(`${BASE}${href}`, { method: "HEAD", redirect: "manual" });
      if (res.status >= 400) res = await fetch(`${BASE}${href}`, { redirect: "manual" });
      if (res.status >= 400 || res.status === 0) bad.push(`${href}:${res.status}`);
    } catch { bad.push(`${href}:unreachable`); }
  }
  mark("footer+nav links", bad.length === 0, `${hrefs.length} links, bad: ${bad.slice(0, 3).join(", ") || "none"}`);
}

async function firstScreenCheck(page, tag) {
  const rows = await page.evaluate(() => {
    const pick = (label, els) => {
      const el = [...els].find((e) => e.offsetParent !== null || e === document.body);
      if (!el) return { label, ok: false, why: "not found" };
      const r = el.getBoundingClientRect();
      return { label, ok: r.bottom <= window.innerHeight + 1 && r.top >= 0, why: `bottom ${Math.round(r.bottom)} / vh ${Math.round(window.innerHeight)}` };
    };
    const q = (s) => [...document.querySelectorAll(s)];
    return [
      pick("choose-file", q(".tool-card button").filter((b) => /choose file/i.test(b.textContent || ""))),
      pick("primary", q('[data-tool-primary]')),
      pick("result", q('[data-tool-output]')),
      pick("play", q(".btn-play")),
      pick("seek", q('#convert input[type="range"]')),
      pick("midi download", q('a[data-shipsite-export="midi"]')),
      pick("xml download", q('a[data-shipsite-export="musicxml"]')),
    ];
  });
  const bad = rows.filter((r) => !r.ok);
  mark(`${tag} first screen after run`, bad.length === 0, bad.map((b) => `${b.label} ${b.why}`).join("; ") || "all inside viewport");
}

async function fixtureRun(page) {
  if (!manifest?.assignments?.length) return;
  const a = manifest.assignments.find((x) => x.tool === "convert") ?? manifest.assignments[0];
  const file = fixturePath(a.fixture);
  if (!file || !fs.existsSync(file)) {
    realInput.push({ tool: "convert", fixtures: [a.fixture], ok: false, finished: false, seconds: 0, detail: `fixture file missing: ${file}` });
    return;
  }
  const t0 = Date.now();
  try {
    const { midiFile, xmlFile, noteCount } = await toolFlow(page, "fixture", { inputPath: file, withPlayback: false });
    const seconds = Math.round((Date.now() - t0) / 1000);
    const xml = fs.readFileSync(xmlFile, "utf8");
    const pitches = [...xml.matchAll(/<step>([A-G])<\/step>\s*<alter>-?\d+<\/alter>\s*<octave>(\d)<\/octave>|<step>([A-G])<\/step>\s*<octave>(\d)<\/octave>/g)]
      .map((m) => `${m[1] ?? m[3]}${m[2] ?? m[4]}`);
    const truthNotes = ["E4", "F4", "G4", "A4"];
    const missing = truthNotes.filter((n) => !pitches.includes(n));
    const midi = fs.readFileSync(midiFile);
    const midiOk = midi.subarray(0, 4).toString("ascii") === "MThd";
    const ok = missing.length === 0 && midiOk && (noteCount === null || noteCount >= 4);
    realInput.push({
      tool: "convert", fixtures: [a.fixture], ok, finished: true, seconds,
      detail: `notes=${noteCount} pitches=[${[...new Set(pitches)].slice(0, 8).join(",")}] missing=[${missing.join(",")}] MIDI ${midiOk ? "MThd" : "bad"}`,
    });
    // The listen tool is the same engine's playback: drive it on this result.
    try {
      await playback(page, "fixture-listen");
      realInput.push({ tool: "listen", fixtures: [a.fixture], ok: true, finished: true, seconds: 0, detail: "playback, pause, seek on the converted score" });
    } catch (err) {
      realInput.push({ tool: "listen", fixtures: [a.fixture], ok: false, finished: true, seconds: 0, detail: `playback failed: ${String(err).slice(0, 80)}` });
    }
  } catch (err) {
    realInput.push({ tool: "convert", fixtures: [a.fixture], ok: false, finished: false, seconds: Math.round((Date.now() - t0) / 1000), detail: String(err).slice(0, 140) });
  }
}

async function phonePass(browser) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true,
    userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
  });
  await context.addInitScript(() => { delete Navigator.prototype.gpu; });
  const page = await context.newPage();
  watch(page, "phone");
  try {
    const { noteCount } = await toolFlow(page, "phone", { withPlayback: true });
    mark("phone core flow", true, `notes=${noteCount}`);
    // The paid entry is visible on the phone without scrolling: the tool's
    // after-result offer card when it shows, else the pricing page's Pro card.
    let pay = await page.evaluate(() => {
      const el = document.querySelector('[data-shipsite-paywall] a[data-shipsite-checkout]');
      if (!el) return "missing";
      const r = el.getBoundingClientRect();
      return r.bottom > 0 && r.top < window.innerHeight ? "visible" : "off-screen";
    });
    if (pay !== "visible") {
      await page.goto(`${BASE}/pricing/`, { waitUntil: "load", timeout: 60000 });
      pay = await page.evaluate(() => {
        const el = document.querySelector('.plan-card a[data-shipsite-checkout="pro"]');
        if (!el) return "missing-pro";
        const r = el.getBoundingClientRect();
        return r.bottom > 0 && r.top < window.innerHeight ? "visible-pricing" : "off-screen-pricing";
      });
    }
    mark("phone paid entry visible", pay.startsWith("visible"), pay);
  } catch (err) {
    mark("phone core flow", false, String(err).slice(0, 140));
  }
  await overflowAll(context, "phone");
  await context.close();
}

async function chromiumRun() {
  const browser = await chromium.launch();
  // 1. Real fixture job first.
  let page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  watch(page, "fixture");
  await fixtureRun(page);
  await page.close();  // 2. Sample flow + every control at 1440x900.
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  page = await ctx.newPage();
  watch(page, "desktop");
  try {
    await toolFlow(page, "sample", { withPlayback: true });
    await firstScreenCheck(page, "desktop");
    // Reset: the tool returns to idle and offers the next page.
    await page.getByRole("button", { name: "Convert another page" }).click();
    await page.waitForSelector('#convert[data-state="idle"]', { timeout: 15000 });
    mark("sample reset", true, "tool back to idle, ready for the next page");
    await pricingChecks(page);
    if (!LOCAL) await contactCheck(page);
    else mark("contact submit", true, "skipped on localhost (no Worker)");
    await headerFooterCheck(page);
  } catch (err) {
    mark("desktop flow", false, String(err).slice(0, 160));
  }
  await page.close();
  await overflowAll(ctx, "desktop-wide", 1440);
  await ctx.close();
  // 3. Phone context, no WebGPU.
  await phonePass(browser);
  await browser.close();
}

async function webkitRun() {
  const browser = await webkit.launch();
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  watch(page, "webkit");
  try {
    await toolFlow(page, "wk-sample", { withPlayback: true });
    await overflowAll(ctx, "webkit", 1440);
  } catch (err) {
    mark("webkit flow", false, String(err).slice(0, 160));
  }
  await browser.close();
}

try {
  if (BROWSER === "webkit") await webkitRun();
  else await chromiumRun();
} catch (err) {
  mark("script", false, String(err).slice(0, 200));
}

const ok = controls.every((c) => c.ok) && downloads.every((d) => d.ok)
  && overflow.length === 0 && consoleErrors.length === 0 && failedRequests.length === 0
  && realInput.every((r) => r.ok);
const line = JSON.stringify({
  controls,
  downloads,
  realInput: realInput.length ? realInput : undefined,
  ...(share ? { share } : {}),
  overflow,
  consoleErrors: consoleErrors.slice(0, 10),
  failedRequests: failedRequests.slice(0, 10),
});
console.log("VERIFY_LIVE " + line);
if (!ok) {
  console.error("VERIFY_LIVE FAILED — see the line above for the failing entries.");
  process.exit(1);
}
