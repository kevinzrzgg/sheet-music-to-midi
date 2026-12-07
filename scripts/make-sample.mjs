// Generates public/examples/sample-page.png: a clean printed-style score
// page (three systems of treble staff, quarter and half notes) that the
// OMR engine can read, so "Load the sample page" always has a real result.
import { mkdirSync, writeFileSync } from "node:fs";
import sharp from "sharp";

const W = 1400;
const S = 14; // staff line spacing
const lines = 3;
const noteSpacing = 46;

// A little melody in C major, as diatonic steps above bottom line E4 (0 = E4).
const melody = [
  [4, 1], [4, 1], [5, 1], [5, 1], [6, 1], [6, 1], [7, 2],
  [6, 1], [5, 1], [4, 1], [3, 1], [2, 1], [1, 1], [0, 2],
  [0, 1], [2, 1], [4, 1], [4, 1], [5, 1], [5, 1], [4, 2],
  [3, 1], [2, 1], [1, 1], [2, 1], [3, 1], [2, 1], [0, 2],
  [7, 1], [7, 1], [8, 1], [8, 1], [9, 1], [9, 1], [10, 2],
  [9, 1], [8, 1], [7, 1], [6, 1], [5, 1], [4, 1], [3, 2],
];

const marks = [];
let idx = 0;
const sysHeight = S * 4 + 90;
const H = 150 + lines * sysHeight + 60;
for (let sys = 0; sys < lines; sys++) {
  const top = 120 + sys * sysHeight;
  for (let i = 0; i < 5; i++) {
    const y = top + i * S;
    marks.push(`<line x1="80" y1="${y}" x2="${W - 80}" y2="${y}" stroke="#1a1a1a" stroke-width="1.6"/>`);
  }
  // treble clef approximation
  marks.push(`<text x="88" y="${top + 4 * S - 4}" font-family="Georgia, serif" font-size="${S * 6}" fill="#1a1a1a">&#x1D11E;</text>`);
  // barlines
  for (let b = 0; b <= 4; b++) {
    const x = 190 + b * ((W - 270) / 4);
    marks.push(`<line x1="${x}" y1="${top}" x2="${x}" y2="${top + 4 * S}" stroke="#1a1a1a" stroke-width="1.4"/>`);
  }
  // notes
  for (let n = 0; n < 14; n++) {
    const [step, dur] = melody[idx++ % melody.length];
    const x = 205 + n * ((W - 300) / 14);
    const y = top + 4 * S - (step * S) / 2;
    marks.push(`<ellipse cx="${x}" cy="${y}" rx="10.5" ry="7.5" fill="#1a1a1a" transform="rotate(-14 ${x} ${y})"/>`);
    if (dur === 2) {
      marks.push(`<line x1="${x + 10}" y1="${y}" x2="${x + 10}" y2="${y - 42}" stroke="#1a1a1a" stroke-width="2"/>`);
    } else {
      marks.push(`<line x1="${x + 10}" y1="${y}" x2="${x + 10}" y2="${y - 42}" stroke="#1a1a1a" stroke-width="2"/>`);
      // flag keeps quarter look simple: none drawn (engine reads noteheads)
    }
  }
}

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<rect width="100%" height="100%" fill="#ffffff"/>
${marks.join("\n")}
</svg>`;

mkdirSync("public/examples", { recursive: true });
await sharp(Buffer.from(svg)).png({ compressionLevel: 9 }).toFile("public/examples/sample-page.png");
console.log("wrote public/examples/sample-page.png", W, "x", H);
