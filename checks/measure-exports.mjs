// measures/exports — the tool's own computed answer, recomputed independently.
// Runs the converter on its built-in sample in a real browser, downloads both
// files it offers, and judges the bytes themselves:
//   1. the MIDI file is a structurally valid SMF (MThd, one note-on per
//      note-off, deltas that decode, no event past the track end);
//   2. the note-on count equals the recognized-note count the page showed;
//   3. the MusicXML file is well-formed XML (every open tag closed, in order),
//      is a score-partwise document, and carries exactly as many pitched
//      <note> elements as the MIDI carries note-ons;
//   4. the pitches the two files name agree (same multiset of MIDI numbers).
// MEASURE {...} lines, exit 0 only when every measure is inside its bounds.
// Runs after the browsers in verify_live, with SHIPSITE_URL set.
import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";

const BASE = (process.env.SHIPSITE_URL || "http://localhost:4173").replace(/\/$/, "");
const OUT = ".cache/measure-out";
fs.mkdirSync(OUT, { recursive: true });

const measures = [];
function measure(name, ok, value, unit, detail) {
  measures.push({ name, ok: !!ok, value, unit, detail: String(detail).slice(0, 160) });
  console.log(`MEASURE ${JSON.stringify({ name, ok: !!ok, value, unit, detail: String(detail).slice(0, 160) })}`);
}

/* ---------- MIDI parsing (independent of the site's writer) ---------- */
function readVLQ(bytes, p) {
  let value = 0;
  for (let i = 0; i < 4; i++) {
    const b = bytes[p++];
    value = (value << 7) | (b & 0x7f);
    if (!(b & 0x80)) return { value, p };
  }
  throw new Error("VLQ longer than 4 bytes");
}

function parseMidi(buf) {
  if (buf.length < 14 || buf.toString("ascii", 0, 4) !== "MThd") throw new Error("no MThd header");
  const headerLen = buf.readUInt32BE(4);
  const format = buf.readUInt16BE(8);
  const ntrks = buf.readUInt16BE(10);
  const division = buf.readUInt16BE(12);
  let p = 8 + headerLen;
  const notes = []; // {number, startTick}
  let onCount = 0;
  let offCount = 0;
  let tracks = 0;
  let tempo = null;
  let programChanges = 0;
  while (p + 8 <= buf.length) {
    const id = buf.toString("ascii", p, p + 4);
    const len = buf.readUInt32BE(p + 4);
    p += 8;
    if (id !== "MTrk") throw new Error(`unexpected chunk ${id}`);
    const end = p + len;
    if (end > buf.length) throw new Error("MTrk runs past file end");
    let q = p;
    let tick = 0;
    let running = 0;
    while (q < end) {
      const delta = readVLQ(buf, q);
      q = delta.p;
      tick += delta.value;
      let status = buf[q];
      if (status < 0x80) {
        if (!running) throw new Error("data byte without status");
        status = running;
      } else {
        q++;
        running = status >= 0x80 && status < 0xf0 ? status : 0;
      }
      if (status === 0xff) {
        const type = buf[q++];
        const meta = readVLQ(buf, q);
        q = meta.p + meta.value;
        if (type === 0x51 && meta.value === 3) tempo = (buf[q - 3] << 16) | (buf[q - 2] << 8) | buf[q - 1];
      } else if (status === 0xf0 || status === 0xf7) {
        const sysex = readVLQ(buf, q);
        q = sysex.p + sysex.value;
      } else {
        const nbytes = [0x80, 0x90, 0xa0, 0xb0, 0xe0].includes(status & 0xf0) ? 2 : [0xc0, 0xd0].includes(status & 0xf0) ? 1 : 0;
        if (!nbytes) throw new Error(`unknown status 0x${status.toString(16)}`);
        const d1 = buf[q], d2 = buf[q + 1];
        q += nbytes;
        if ((status & 0xf0) === 0x90 && d2 > 0) {
          onCount++;
          notes.push({ number: d1, startTick: tick });
        } else if ((status & 0xf0) === 0x80 || ((status & 0xf0) === 0x90 && d2 === 0)) {
          offCount++;
          const open = notes.find((n) => n.number === d1 && n.endTick === undefined);
          if (open) open.endTick = tick;
        } else if ((status & 0xf0) === 0xc0) {
          programChanges++;
        }
      }
    }
    tracks++;
    p = end;
  }
  const unended = notes.filter((n) => n.endTick === undefined).length;
  return { format, ntrks, division, tracks, onCount, offCount, unended, tempo, programChanges, notes };
}

/* ---------- XML well-formedness (independent stack parse) ---------- */
function parseXml(text) {
  const stack = [];
  const re = /<([^?>][^>]*)>/g;
  let m;
  while ((m = re.exec(text))) {
    const inner = m[1];
    if (inner.startsWith("![CDATA[")) continue;
    if (inner.startsWith("!--")) continue;
    if (inner.endsWith("/")) continue;
    if (inner.startsWith("/")) {
      const name = inner.slice(1).trim();
      const open = stack.pop();
      if (open !== name) return { ok: false, detail: `</${name}> closes <${open ?? "nothing"}> at offset ${m.index}` };
    } else {
      stack.push(inner.split(/\s/)[0]);
    }
  }
  if (stack.length) return { ok: false, detail: `unclosed: ${stack.join(", ")}` };
  return { ok: true, detail: "balanced" };
}

function xmlNotes(text) {
  const out = [];
  const re = /<note\b[^>]*>([\s\S]*?)<\/note>/g;
  let m;
  while ((m = re.exec(text))) {
    const body = m[1];
    const step = body.match(/<step>([A-G])<\/step>/);
    const oct = body.match(/<octave>(\d)<\/octave>/);
    const alter = body.match(/<alter>(-?\d+)<\/alter>/);
    if (step && oct) {
      const base = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[step[1]];
      const num = 12 * (Number(oct[1]) + 1) + base + (alter ? Number(alter[1]) : 0);
      out.push(num);
    }
  }
  return out;
}

async function main() {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e).slice(0, 120)));
  try {
    await page.goto(`${BASE}/`, { waitUntil: "load", timeout: 60000 });
    await page.waitForSelector("#convert", { timeout: 30000 });
    await page.getByRole("button", { name: "Load the sample page" }).click();
    await page.waitForSelector('#convert[data-state="success"]', { timeout: 480000 });

    const resultText = await page.locator("[data-tool-output]").innerText();
    const shown = Number((resultText.match(/(\d+)\s+recognized notes/i) || [])[1] || 0);
    if (!shown) measure("result note count readable", false, 0, "notes", resultText.slice(0, 80));

    async function grab(selector) {
      const [dl] = await Promise.all([
        page.waitForEvent("download", { timeout: 30000 }),
        page.locator(`${selector}:visible`).first().click(),
      ]);
      const file = path.join(OUT, dl.suggestedFilename());
      await dl.saveAs(file);
      return file;
    }
    const midiFile = await grab('a[data-shipsite-export="midi"]');
    const xmlFile = await grab('a[data-shipsite-export="musicxml"]');
    const midiBuf = fs.readFileSync(midiFile);
    const xmlText = fs.readFileSync(xmlFile, "utf8");

    // 1. MIDI structure
    let midi;
    try {
      midi = parseMidi(midiBuf);
      measure("midi header", midi.format <= 1 && midi.tracks === midi.ntrks && midi.division > 0,
        `format ${midi.format}, ${midi.tracks}/${midi.ntrks} tracks, division ${midi.division}`, "smf", "MThd parsed, all MTrk chunks complete");
    } catch (e) {
      midi = null;
      measure("midi header", false, "unparsable", "smf", String(e).slice(0, 120));
    }
    if (midi) {
      measure("midi note pairing", midi.onCount > 0 && midi.unended === 0,
        `${midi.onCount} on / ${midi.offCount} off / ${midi.unended} unended`, "notes", "every note-on gets its note-off");
      if (shown) {
        measure("midi matches shown count", midi.onCount === shown,
          `${midi.onCount} vs shown ${shown}`, "notes", "downloaded MIDI note-ons equal the page's recognized-note count");
      }
      measure("midi has tempo", midi.tempo !== null, midi.tempo, "microseconds per quarter", "setempo meta event present");
    }

    // 2. MusicXML well-formedness + agreement
    const xml = parseXml(xmlText);
    measure("musicxml well-formed", xml.ok, xml.ok ? "balanced" : "broken", "xml", xml.detail);
    measure("musicxml is score-partwise", /<score-partwise/.test(xmlText), xmlText.includes("score-partwise") ? "yes" : "no", "root", "MusicXML partwise document");
    const xmlNums = xmlNotes(xmlText);
    measure("musicxml pitched notes", xmlNums.length > 0, xmlNums.length, "notes", "pitched <note> elements found");
    if (midi && xmlNums.length) {
      const sortJoin = (a) => [...a].sort((x, y) => x - y).join(",");
      measure("midi and musicxml agree", sortJoin(midi.notes.map((n) => n.number)) === sortJoin(xmlNums),
        `${midi.notes.length} midi vs ${xmlNums.length} xml`, "notes", "same multiset of pitches in both exports");
    }

    if (errors.length) measure("page errors during run", false, errors.length, "errors", errors.join(" | "));
    else measure("page errors during run", true, 0, "errors", "no pageerror during the whole job");
  } catch (e) {
    measure("exports run completed", false, "failed", "run", String(e).slice(0, 160));
  } finally {
    await browser.close();
  }
  process.exit(measures.every((m) => m.ok) ? 0 : 1);
}

main();
