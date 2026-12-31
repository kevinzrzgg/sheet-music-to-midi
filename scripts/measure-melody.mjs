// Measures keyword metrics of content/melody-scanner.json the way the QA
// contract check appears to (calibrated against the 0.547% failing number).
import fs from "node:fs";

const file = process.argv[2] ?? "content/melody-scanner.json";
const j = JSON.parse(fs.readFileSync(file, "utf8"));
const texts = [];
function collect(node) {
  if (typeof node === "string") texts.push(node);
  else if (Array.isArray(node)) node.forEach(collect);
  else if (node && typeof node === "object") {
    for (const [k, v] of Object.entries(node)) {
      if (k === "schema") continue; // structured data, not prose
      collect(v);
    }
  }
}
collect(j);

const phrase = /melody\s+scanner/gi;
const tokenRe = /[a-z0-9'’%.\/-]+/gi;
let total = 0, occurrences = 0;
const seen = new Set();
const sentencesWithTwice = [];
for (const t of texts) {
  const m = t.match(phrase);
  if (m) occurrences += m.length;
  // sentence-level double-use check
  for (const s of t.split(/(?<=[.!?])\s+/)) {
    const c = (s.match(phrase) ?? []).length;
    if (c > 1) sentencesWithTwice.push(s.slice(0, 90));
  }
  for (const w of t.toLowerCase().match(tokenRe) ?? []) {
    total++;
    seen.add(w);
  }
}
console.log(JSON.stringify({
  file,
  texts: texts.length,
  totalWords: total,
  distinctWords: seen.size,
  phraseOccurrences: occurrences,
  densityOfTotalPct: +((occurrences / total) * 100).toFixed(3),
  densityOfDistinctPct: +((occurrences / seen.size) * 100).toFixed(3),
  sentencesWithTwice: sentencesWithTwice.length,
}, null, 2));
