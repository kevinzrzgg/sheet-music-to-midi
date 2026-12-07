// Sheet Music to MIDI — the site's own functional gate, run by verify_live.
// Drives the real tool path: sample page -> convert -> read, play/pause/seek,
// MIDI + MusicXML downloads; the real fixture photo first (honest error);
// phone-width run without WebGPU; every page checked for overflow.
import { chromium, webkit } from "playwright";
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";

const URL_ = process.env.SHIPSITE_URL;
const BROWSER = process.env.SHIPSITE_BROWSER || "chromium";
let FIX = null;
{
  const raw = process.env.SHIPSITE_FIXTURES;
  const asPath = raw && existsSync(raw) ? raw : null;
  FIX = asPath ? JSON.parse(readFileSync(asPath, "utf8")) : raw ? JSON.parse(raw) : null;
}

const controls = [];
const downloads = [];
const realInput = [];
const overflow = [];
const consoleErrors = [];
const failedRequests = [];
let share = { ok: true, detail: "no share links on this site" };
let ok = true;
let firstScreenCache = null;

function record(name, good, detail) {
  controls.push({ name, ok: good, detail: String(detail).slice(0, 160) });
  if (!good) ok = false;
}

function watch(page) {
  page.on("console", (m) => {
    const t = m.text();
    if (m.type() === "error" && !/Report Only|report-only/i.test(t)) consoleErrors.push(t.slice(0, 200));
  });
  page.on("requestfailed", (r) => {
    if (r.url().includes(new URL(URL_).host) && r.failure()?.errorText !== "net::ERR_ABORTED") failedRequests.push(`${r.url().slice(0, 120)} ${r.failure()?.errorText ?? ""}`.slice(0, 200));
  });
  page.on("response", (r) => {
    if (r.url().startsWith(URL_) && r.status() >= 400) failedRequests.push(`${r.url().slice(0, 120)} -> ${r.status()}`);
  });
}

async function overflowCheck(page, label) {
  const w = await page.evaluate(() => ({
    sw: document.documentElement.scrollWidth,
    vw: window.innerWidth,
  }));
  if (w.sw > w.vw + 1) {
    overflow.push(`${label}: scrollWidth ${w.sw} > viewport ${w.vw}`);
    ok = false;
  }
}

async function waitReady(page, ms = 20_000) {
  // the sample loads over fetch, so the primary turns ready a beat after pick
  await page.waitForFunction(
    () => {
      const el = document.querySelector("[data-tool-primary]");
      return el && el.getAttribute("aria-disabled") === "false";
    },
    null,
    { timeout: ms },
  );
}

async function runTool(page, { source, expectFile }) {
  // Returns { state, seconds } after driving pick -> start -> result.
  const t0 = Date.now();
  if (expectFile) {
    await page.setInputFiles('input[data-tool-input="smtm-file"]', source);
  } else {
    await page.selectOption('select[data-tool-input="sample"]', source);
  }
  await waitReady(page);
  // start button: label must say the next step
  const label = await page.textContent("[data-tool-primary]");
  record("start label", /convert|read|choose/i.test(label ?? ""), label ?? "(empty)");
  await page.click("[data-tool-primary]");
  await page.waitForFunction(
    () => {
      const el = document.querySelector("[data-tool-output]");
      return el && (el.dataset.state === "success" || el.dataset.state === "error");
    },
    null,
    { timeout: 120_000 },
  );
  const state = await page.getAttribute("[data-tool-output]", "data-state");
  return { state, seconds: (Date.now() - t0) / 1000 };
}

async function playPauseSeek(page) {
  const play = page.locator(".btn-play");
  const readTc = () => page.evaluate(() => document.querySelector(".timecode")?.textContent ?? "");
  await play.scrollIntoViewIfNeeded();
  await play.click();
  // a fresh start resets the position to 0:00 before the notes come in
  try {
    await page.waitForFunction(() => (document.querySelector(".timecode")?.textContent ?? "").startsWith("0:00 /"), undefined, { timeout: 5000 });
  } catch { /* already at 0:00 */ }
  let pressed = await play.getAttribute("aria-pressed");
  record("play", pressed === "true", `aria-pressed=${pressed}`);
  const pauseLabel = await play.getAttribute("aria-label");
  record("play label becomes pause", pauseLabel === "Pause playback", pauseLabel);
  // the position advances while playing (sample is short: catch any non-0:00 read)
  let moved = false;
  try {
    await page.waitForFunction(() => {
      const t = document.querySelector(".timecode")?.textContent ?? "";
      return t !== "0:00 / 0:03" && !t.startsWith("0:00 /");
    }, undefined, { timeout: 5000 });
    moved = true;
  } catch { /* stale */ }
  record("playback moves", moved, await readTc());
  await play.click();
  await page.waitForTimeout(200);
  pressed = await play.getAttribute("aria-pressed");
  record("pause", pressed === "false", `aria-pressed=${pressed}`);
  // seek
  const dur = await page.evaluate(() => {
    const r = document.querySelector('input[type="range"]');
    return r ? Number(r.max) : 0;
  });
  await page.evaluate((max) => {
    const r = document.querySelector('input[type="range"]');
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
    setter.call(r, String(Math.floor(max / 2)));
    r.dispatchEvent(new Event("input", { bubbles: true }));
    r.dispatchEvent(new Event("change", { bubbles: true }));
  }, dur);
  const pos3 = await page.evaluate(() => document.querySelector(".timecode")?.textContent ?? "");
  record("seek", !/0:00 \//.test(pos3), pos3);
}

async function grabDownloads(page) {
  const links = [
    ['a[data-tool-download="midi"]', "midi", /^MThd/],
    ['a[data-tool-download="musicxml"]', "musicxml", /^\s*<\?xml|^\s*<score/],
  ];
  for (const [sel, name, head] of links) {
    const [dl] = await Promise.all([page.waitForEvent("download"), page.click(sel)]);
    const file = await dl.path();
    const bytes = readFileSync(file);
    const good = head.test(bytes.toString("latin1").slice(0, 200)) && bytes.length > 100;
    downloads.push({ name, ok: good, type: bytes.toString("latin1", 0, 15).replace(/\0/g, " ").trim(), bytes: bytes.length });
    if (!good) ok = false;
  }
}

async function firstScreenCheck(page) {
  const res = await page.evaluate(() => {
    const vh = window.innerHeight;
    const els = ['input[data-tool-input="smtm-file"]', "select[data-tool-input='sample']", "[data-tool-primary]"].map((s) => {
      const el = document.querySelector(s);
      if (!el) return `${s}: MISSING`;
      const r = el.getBoundingClientRect();
      return `${s}: bottom=${Math.round(r.bottom)} ${r.bottom <= vh ? "onScreen" : "BELOW"}`;
    });
    return els.join(" | ");
  });
  return res;
}

async function driveCore(context, label) {
  const page = await context.newPage();
  watch(page);
  await page.goto(URL_ + "/", { waitUntil: "networkidle" });
  firstScreenCache = await firstScreenCheck(page);
  record("first screen at 1440 (tool rects in viewport)", !/MISSING|BELOW/.test(firstScreenCache), firstScreenCache);
  // 1. the real fixture (a pond photo): the tool must answer honestly, not fabricate a score
  if (FIX) {
    const asg = FIX.assignments.find((a) => a.tool === "smtm-converter");
    if (asg) {
      const f = FIX.fixtures[asg.fixture] ?? asg.fixture;
      const file = path.join(process.cwd(), FIX.dir, f.file ?? f);
      const r = await runTool(page, { source: file, expectFile: true });
      realInput.push({
        tool: "smtm-converter",
        fixtures: [asg.fixture],
        ok: r.state === "error",
        finished: true,
        seconds: Math.round(r.seconds),
        detail: `photo of a pond, no printed music -> honest "${r.state}" state (no staff lines)`,
      });
      if (r.state !== "error") ok = false;
    }
  }
  // 2. the sample: the full success path
  const r2 = await runTool(page, { source: "bach-chorale", expectFile: false });
  record(`${label} convert success`, r2.state === "success", `state=${r2.state} in ${Math.round(r2.seconds)}s`);
  if (r2.state !== "success") ok = false;
  const notes = await page.evaluate(() => document.querySelector("[data-tool-output] svg")?.getAttribute("aria-label") ?? "");
  record("result is a drawn score", /notes across/.test(notes), notes.slice(0, 80));
  const key = await page.evaluate(() => document.querySelector(".chip")?.textContent ?? "");
  record("key readout", /key/i.test(key), key);
  await playPauseSeek(page);
  await grabDownloads(page);
  // quota line visible, reset works
  await page.click(".quiet-link");
  const idle = await page.getAttribute("[data-tool-output]", "data-state");
  record("reset", idle === "idle", `state=${idle}`);
  await overflowCheck(page, `home ${label}`);
  // 3. keyboard: drive the sample select and start with the keyboard
  const page2 = await context.newPage();
  watch(page2);
  await page2.goto(URL_ + "/", { waitUntil: "networkidle" });
  await page2.focus('select[data-tool-input="sample"]');
  await page2.selectOption('select[data-tool-input="sample"]', "bach-chorale");
  await waitReady(page2);
  // walk the tab order until the primary start control has focus, then press Enter
  for (let i = 0; i < 8; i++) {
    const onPrimary = await page2.evaluate(
      () => document.activeElement?.hasAttribute?.("data-tool-primary") ?? false,
    );
    if (onPrimary) break;
    await page2.keyboard.press("Tab");
  }
  await page2.keyboard.press("Enter");
  await page2.waitForFunction(
    () => document.querySelector("[data-tool-output]")?.dataset.state === "success",
    null,
    { timeout: 120_000 },
  );
  record(`${label} keyboard path`, true, "select -> Tab -> Enter -> success");
  await page2.close();
  await page.close();
}

async function visitAllPages(context, width) {
  const routes = ["/", "/pricing/", "/refund-policy/", "/contact/", "/privacy/", "/terms/"];
  for (const r of routes) {
    const page = await context.newPage();
    watch(page);
    const resp = await page.goto(URL_ + r, { waitUntil: "networkidle" });
    if (resp && resp.status() !== 200) { record(`page ${r}`, false, `HTTP ${resp.status()}`); ok = false; }
    else record(`page ${r}`, true, "200");
    const h1 = await page.textContent("h1");
    record(`h1 ${r}`, Boolean(h1 && h1.trim()), (h1 ?? "").slice(0, 60));
    if (width === 390) await overflowCheck(page, r);
    // contact form present and wired
    if (r === "/contact/") {
      const hasForm = await page.evaluate(() => Boolean(document.querySelector('form[data-shipsite-contact] textarea[name="message"], form[data-shipsite-contact] input[type="email"], p[data-shipsite-status]')));
      record("contact form", hasForm, "form/fields/status present");
    }
    if (r === "/pricing/") {
      const price = await page.evaluate(() => document.body.textContent?.includes("$6") && document.body.textContent.includes("$15") && document.body.textContent.includes("$1"));
      record("pricing prices", Boolean(price), "$1 intro, $6, $15 visible");
    }
    await page.close();
  }
}

const browser = await chromium.launch();
// desktop run
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await driveCore(ctx, "desktop");
  await visitAllPages(ctx, 1440);
  await ctx.close();
}
// phone run without WebGPU (the WASM path — what most phones take)
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await ctx.addInitScript(() => { delete Navigator.prototype.gpu; });
  const page = await ctx.newPage();
  watch(page);
  await page.goto(URL_ + "/", { waitUntil: "networkidle" });
  const toolVisible = await page.evaluate(() => {
    const el = document.querySelector("[data-tool-output]");
    if (!el) return false;
    const r = el.getBoundingClientRect();
    return r.top < window.innerHeight && r.bottom > 0;
  });
  record("phone first screen shows tool", toolVisible, "tool card within first viewport at 390");
  const r = await runTool(page, { source: "bach-chorale", expectFile: false });
  record("phone convert success", r.state === "success", `state=${r.state} (no WebGPU)`);
  if (r.state !== "success") ok = false;
  const startBox = await page.evaluate(() => {
    const b = document.querySelector("[data-tool-primary]").getBoundingClientRect();
    return b.height;
  });
  record("phone primary >=44px", startBox >= 44, `height=${Math.round(startBox)}`);
  await page.close();
  await visitAllPages(ctx, 390);
  await ctx.close();
}
await browser.close();

// webkit: one sample pass
{
  const b = await webkit.launch();
  const ctx = await b.newContext({ viewport: { width: 1200, height: 800 } });
  const page = await ctx.newPage();
  await page.goto(URL_ + "/", { waitUntil: "networkidle" });
  const r = await runTool(page, { source: "bach-chorale", expectFile: false });
  record("webkit convert success", r.state === "success", `state=${r.state}`);
  if (r.state !== "success") ok = false;
  await ctx.close();
  await b.close();
}

console.log("VERIFY_LIVE " + JSON.stringify({
  controls,
  downloads,
  share,
  realInput,
  overflow,
  consoleErrors: consoleErrors.slice(0, 10),
  failedRequests: failedRequests.slice(0, 10),
}));
process.exit(ok ? 0 : 1);
