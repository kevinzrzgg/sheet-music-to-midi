// Sheet-music recognition engine, ported from the approved plan's reference
// implementation. Everything here runs in the visitor's browser: an image (or
// the first embedded image of a PDF) is read with canvas, staff lines are
// found by horizontal projection, noteheads by connected components, and the
// result is written out as MIDI and MusicXML. No network, no upload.

export interface SmtmNote {
  step: "C" | "D" | "E" | "F" | "G" | "A" | "B";
  oct: number;
  midi: number;
  x: number;
  staff: number;
}

export interface SmtmStave {
  top: number;
  bot: number;
  sp: number;
}

export interface SmtmResult {
  notes: SmtmNote[];
  staves: SmtmStave[];
  width: number;
  height: number;
  key: { name: string; fifths: number };
  previewUrl: string;
}

const LETTERS = ["C", "D", "E", "F", "G", "A", "B"] as const;
const SEMI = [0, 2, 4, 5, 7, 9, 11];
const MAJOR_PROFILE = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const FIFTH_NAMES = [
  "C major", "G major", "D major", "A major", "E major", "B major", "F# major",
  "F major", "Bb major", "Eb major", "Ab major", "Db major", "Gb major",
];
const FIFTH_NUMS = [0, 1, 2, 3, 4, 5, 6, -1, -2, -3, -4, -5, -6];

/** Pull raw image bytes out of a chosen file. A PDF is searched for its
 * first embedded JPEG, the way the plan's reference implementation does. */
export async function fileImageBytes(file: File): Promise<ArrayBuffer> {
  const buf = await file.arrayBuffer();
  if (!file.type || file.type.startsWith("image/")) return buf;
  const u = new Uint8Array(buf);
  let s = -1;
  let e = -1;
  for (let i = 0; i < u.length - 3; i++) {
    if (u[i] === 255 && u[i + 1] === 216 && u[i + 2] === 255) {
      s = i;
      break;
    }
  }
  if (s < 0) throw new Error("Could not find an image inside this PDF.");
  for (let j = u.length - 2; j > s; j--) {
    if (u[j] === 255 && u[j + 1] === 216) {
      e = j + 2;
      break;
    }
  }
  return u.slice(s, e).buffer;
}

/** A tiny pitch-class histogram against the major profiles, so the readout
 * can name a key honestly instead of hard-coding one. */
export function detectKey(notes: SmtmNote[]): { name: string; fifths: number } {
  const hist = new Array(12).fill(0);
  for (const n of notes) hist[n.midi % 12] += 1;
  let best = 0;
  let bestScore = -Infinity;
  for (let t = 0; t < 12; t++) {
    let score = 0;
    for (let i = 0; i < 12; i++) score += hist[(t + i) % 12] * MAJOR_PROFILE[i];
    if (score > bestScore) {
      bestScore = score;
      best = t;
    }
  }
  const sharpSide = [0, 2, 4, 6, 7, 9, 11];
  const flatSide = [11, 1, 3, 5, 8, 10];
  let fifths = 0;
  for (let f = 0; f <= 6; f++) {
    const root = (f * 7) % 12;
    if (root === best) fifths = f;
  }
  if (fifths === 0 && best !== 0) {
    for (let f = 1; f <= 6; f++) {
      if (flatSide[f - 1] === best) fifths = -f;
    }
  }
  void sharpSide;
  const idx = FIFTH_NUMS.indexOf(fifths);
  return { name: FIFTH_NAMES[idx >= 0 ? idx : 0], fifths };
}

export interface Progress {
  stage: (label: string) => void;
}

/** Read one page: find staves, remove staff lines, collect noteheads. */
export async function analyzePage(
  bytes: ArrayBuffer,
  progress?: Progress,
): Promise<SmtmResult> {
  progress?.stage("Loading the page…");
  const img = await createImageBitmap(new Blob([bytes]));
  const w = Math.min(img.width, 1200);
  const h = Math.round((img.height * w) / img.width);
  const cv = document.createElement("canvas");
  cv.width = w;
  cv.height = h;
  const ctx = cv.getContext("2d");
  if (!ctx) throw new Error("This browser cannot read images.");
  ctx.drawImage(img, 0, 0, w, h);
  const d = ctx.getImageData(0, 0, w, h);
  const p = d.data;
  const g = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const v = p[i * 4] * 0.3 + p[i * 4 + 1] * 0.59 + p[i * 4 + 2] * 0.11;
    g[i] = v < 128 ? 1 : 0;
  }

  progress?.stage("Finding the staves…");
  const rowC = new Array<number>(h);
  for (let y = 0; y < h; y++) {
    let c = 0;
    for (let x = 0; x < w; x++) if (g[y * w + x]) c++;
    rowC[y] = c;
  }
  const rows: number[] = [];
  for (let y = 0; y < h; y++) {
    if (rowC[y] > w * 0.35) {
      const s = y;
      while (y < h && rowC[y] > w * 0.35) y++;
      rows.push((s + y - 1) / 2);
      y--;
    }
  }
  const staves: SmtmStave[] = [];
  for (let i = 0; i + 4 < rows.length; i++) {
    const g1 = rows[i + 1] - rows[i];
    const g2 = rows[i + 2] - rows[i + 1];
    const g3 = rows[i + 3] - rows[i + 2];
    const g4 = rows[i + 4] - rows[i + 3];
    if (
      g1 > 4 && g1 < 0.09 * h && g2 > 4 && g3 > 4 && g4 > 4 &&
      g2 < 1.8 * g1 && g1 < 1.8 * g2 && g4 < 1.8 * g1 && g1 < 1.8 * g4
    ) {
      staves.push({ top: rows[i], bot: rows[i + 4], sp: g1 });
      i += 4;
    }
  }
  if (!staves.length) {
    throw new Error("No staff lines found — this image has no printed music. Use a clear photo or scan of printed music.");
  }

  progress?.stage("Separating the notes…");
  // Remove thin horizontal staff lines away from thick vertical strokes.
  for (let y = 0; y < h; y++) {
    if (rowC[y] <= w * 0.3) continue;
    for (const t of staves) {
      if (y > t.top - 2 && y < t.bot + 2) {
        for (let x = 0; x < w; x++) {
          const i = y * w + x;
          if (g[i] && !g[Math.max(0, y - 2) * w + x] && !g[Math.min(h - 1, y + 2) * w + x]) {
            g[i] = 0;
          }
        }
      }
    }
  }

  progress?.stage("Reading the note heads…");
  const seen = new Uint8Array(w * h);
  const qx = new Int32Array(w * h);
  const qy = new Int32Array(w * h);
  const heads: { x: number; y: number; s: SmtmStave }[] = [];
  for (let i = 0; i < w * h; i++) {
    if (!g[i] || seen[i]) continue;
    let n = 0;
    let sp = 0;
    let sx = 0;
    let sy = 0;
    let qs = 0;
    qx[qs] = i % w;
    qy[qs] = Math.floor(i / w);
    qs++;
    seen[i] = 1;
    while (sp < qs) {
      const cx = qx[sp];
      const cy = qy[sp];
      sp++;
      n++;
      sx += cx;
      sy += cy;
      const nb: [number, number][] = [[cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]];
      for (const [nx, ny] of nb) {
        if (nx >= 0 && nx < w && ny >= 0 && ny < h) {
          const j = ny * w + nx;
          if (g[j] && !seen[j]) {
            seen[j] = 1;
            qx[qs] = nx;
            qy[qs] = ny;
            qs++;
          }
        }
      }
    }
    let minx = 1e9;
    let maxx = -1;
    let miny = 1e9;
    let maxy = -1;
    for (let m = 0; m < qs; m++) {
      minx = Math.min(minx, qx[m]);
      maxx = Math.max(maxx, qx[m]);
      miny = Math.min(miny, qy[m]);
      maxy = Math.max(maxy, qy[m]);
    }
    const W = maxx - minx + 1;
    const H = maxy - miny + 1;
    // A printed note is a filled head (round, ~W wide) with a stem one side,
    // so the blob may be much taller than wide; the head is its widest rows.
    if (W >= 6 && W <= w / 6 && H >= W * 0.7 && H <= W * 7 && n > 0.35 * W * W) {
      let hy = 0;
      let hc = 0;
      for (let y = miny; y <= maxy; y++) {
        let rw = 0;
        for (let x = minx; x <= maxx; x++) if (g[y * w + x]) rw++;
        if (rw > 0.6 * W) { hy += y * rw; hc += rw; }
      }
      const y0 = hc > 0 ? hy / hc : sy / n;
      let staff: SmtmStave | null = null;
      let best = 1e9;
      for (const t of staves) {
        const mid = (t.top + t.bot) / 2;
        const dist = Math.abs(y0 - mid);
        if (dist < best) {
          best = dist;
          staff = t;
        }
      }
      if (staff && best < staff.sp * 6) heads.push({ x: sx / n, y: y0, s: staff });
    }
  }
  if (!heads.length) {
    throw new Error("No note heads found on the page. Try a clearer image of printed music.");
  }
  heads.sort((a, b) => a.s.top - b.s.top || a.x - b.x);
  const notes: SmtmNote[] = heads.map((n) => {
    const t = n.s;
    const step = Math.round((n.y - t.top) / (t.sp / 2));
    const di = 38 - step;
    const letter = LETTERS[((di % 7) + 7) % 7];
    const oct = Math.floor(di / 7);
    const midi = oct * 12 + SEMI[((di % 7) + 7) % 7] + 12;
    return { step: letter, oct, midi, x: n.x, staff: staves.indexOf(t) };
  });

  const previewUrl = cv.toDataURL("image/png");
  img.close();
  return { notes, staves, width: w, height: h, key: detectKey(notes), previewUrl };
}

/* ---------- MIDI writer ---------- */

function vlq(value: number): number[] {
  const bytes: number[] = [value & 0x7f];
  let v = value >> 7;
  while (v > 0) {
    bytes.unshift((v & 0x7f) | 0x80);
    v >>= 7;
  }
  return bytes;
}

function u32(n: number): number[] {
  return [(n >> 24) & 255, (n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** One note per quarter note, single track, 480 ticks per quarter. */
export function buildMidi(notes: SmtmNote[]): Uint8Array {
  const TICKS_PER_NOTE = 480;
  const TICKS_ON = 440;
  const events: { t: number; bytes: number[] }[] = [];
  events.push({ t: 0, bytes: [0xff, 0x51, 0x03, 0x07, 0xa1, 0x20] }); // 120 BPM
  events.push({ t: 0, bytes: [0xff, 0x58, 0x04, 0x04, 0x02, 0x18, 0x08] }); // 4/4
  notes.forEach((n, i) => {
    events.push({ t: i * TICKS_PER_NOTE, bytes: [0x90, n.midi, 80] });
    events.push({ t: i * TICKS_PER_NOTE + TICKS_ON, bytes: [0x80, n.midi, 0] });
  });
  events.sort((a, b) => a.t - b.t);
  const trk: number[] = [];
  let last = 0;
  for (const ev of events) {
    trk.push(...vlq(ev.t - last), ...ev.bytes);
    last = ev.t;
  }
  trk.push(0x00, 0xff, 0x2f, 0x00);
  const head = [0x4d, 0x54, 0x68, 0x64, ...u32(6), 0x00, 0x00, 0x00, 0x01, (480 >> 8) & 255, 480 & 255];
  const hdr = [0x4d, 0x54, 0x72, 0x6b, ...u32(trk.length)];
  return new Uint8Array([...head, ...hdr, ...trk]);
}

/* ---------- MusicXML writer ---------- */

const ALTER: { sharps: Record<string, number>; flats: Record<string, number> } = {
  sharps: { F: 1, C: 1, G: 1, D: 1, A: 1, E: 1, B: 1 },
  flats: { B: -1, E: -1, A: -1, D: -1, G: -1, C: -1, F: -1 },
};

/** Quarter notes in 4/4 measures, with the detected key signature. */
export function buildMusicXml(notes: SmtmNote[], fifths: number): string {
  let s =
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<score-partwise version="3.1"><work><work-title>Converted page</work-title></work>' +
    '<part-list><score-part id="P1"><part-name>Music</part-name></score-part></part-list>' +
    '<part id="P1">';
  const perMeasure = 4;
  const acc = fifths > 0 ? ALTER.sharps : ALTER.flats;
  const accOrder = fifths > 0 ? ["F", "C", "G", "D", "A", "E", "B"] : ["B", "E", "A", "D", "G", "C", "F"];
  const signature: Record<string, number> = {};
  for (let i = 0; i < Math.abs(fifths); i++) signature[accOrder[i]] = acc[accOrder[i]];
  for (let m = 0; m * perMeasure < notes.length || m === 0; m++) {
    s += `<measure number="${m + 1}">`;
    if (m === 0) {
      s += `<attributes><divisions>1</divisions><key><fifths>${fifths}</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>`;
    }
    const chunk = notes.slice(m * perMeasure, (m + 1) * perMeasure);
    for (const n of chunk) {
      const alter = n.step in signature && !(signature[n.step] === 0) ? signature[n.step] : 0;
      s += `<note><pitch><step>${n.step}</step>${alter ? `<alter>${alter}</alter>` : ""}<octave>${n.oct}</octave></pitch><duration>1</duration><type>quarter</type></note>`;
    }
    s += "</measure>";
  }
  s += "</part></score-partwise>";
  return s;
}

/* ---------- Playback ---------- */

export interface Player {
  stop: () => void;
  pause: () => void;
  resume: () => void;
  seek: (t: number) => void;
  duration: number;
}

/** Plays the notes on a triangle voice, one quarter note apart, with pause,
 * resume and seek — the transport a visitor expects. */
export function playNotes(
  notes: SmtmNote[],
  ac: AudioContext,
  onTime: (t: number, total: number) => void,
  onEnd: () => void,
): Player {
  const STEP = 0.25;
  const total = notes.length * STEP;
  const live: { o: OscillatorNode; g: GainNode }[] = [];
  let baseIndex = 0;
  let baseTime = 0;
  // the position the visitor sees follows wall time, not ac.currentTime:
  // some contexts (headless, no output device) run their clock at a different
  // rate than real playback, which jumps the readout to the end
  let wallStart = performance.now();
  let pausedAccum = 0;
  let pauseStarted = 0;
  let paused = false;
  let timer = 0;
  let finished = false;

  const kill = () => {
    for (const s of live) {
      try { s.o.stop(); } catch { /* already stopped */ }
      s.o.disconnect();
      s.g.disconnect();
    }
    live.length = 0;
  };
  const schedule = (from: number, when: number) => {
    kill();
    baseIndex = from;
    baseTime = when;
    wallStart = performance.now() + 50;
    pausedAccum = 0;
    for (let i = from; i < notes.length; i++) {
      const n = notes[i];
      const o = ac.createOscillator();
      const g = ac.createGain();
      o.type = "triangle";
      o.frequency.value = 440 * Math.pow(2, (n.midi - 69) / 12);
      const start = when + (i - from) * STEP;
      g.gain.setValueAtTime(0.001, start);
      g.gain.linearRampToValueAtTime(0.25, start + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, start + 0.28);
      o.connect(g);
      g.connect(ac.destination);
      o.start(start);
      o.stop(start + 0.3);
      live.push({ o, g });
    }
  };
  schedule(0, ac.currentTime + 0.05);
  timer = window.setInterval(() => {
    const t = paused
      ? baseIndex * STEP + (pauseStarted - wallStart - pausedAccum) / 1000
      : baseIndex * STEP + (performance.now() - wallStart - pausedAccum) / 1000;
    if (t >= total) {
      window.clearInterval(timer);
      finished = true;
      kill();
      onEnd();
    } else if (t >= 0) {
      onTime(Math.min(t, total), total);
    }
  }, 100);
  return {
    duration: total,
    stop: () => {
      window.clearInterval(timer);
      kill();
      try { void ac.close(); } catch { /* already closed */ }
    },
    pause: () => {
      if (finished || paused) return;
      paused = true;
      pauseStarted = performance.now();
      void ac.suspend();
    },
    resume: () => {
      if (finished) return;
      if (paused) { pausedAccum += performance.now() - pauseStarted; paused = false; }
      void ac.resume();
    },
    seek: (t: number) => {
      if (finished) return;
      const clamped = Math.max(0, Math.min(t, total - 0.01));
      const idx = Math.min(notes.length - 1, Math.floor(clamped / STEP));
      const when = paused ? ac.currentTime : ac.currentTime + 0.05;
      if (paused) { pausedAccum += performance.now() - pauseStarted; pauseStarted = performance.now(); }
      schedule(idx, when);
      if (paused) void ac.suspend();
    },
  };
}
