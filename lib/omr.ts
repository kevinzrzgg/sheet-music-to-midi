// The in-browser optical music recognition pipeline for smt-convert.
//
// Stages: decode (image or PDF first page) → downscale → grayscale → adaptive
// binarize → staff-line detection → staff-line removal → notehead blobs →
// pitch assignment → result. The MIDI and MusicXML writers run from the same
// result. Everything runs on the visitor's device; nothing uploads.
//
// Each stage reports progress with a last-progress timestamp. If a stage
// stops advancing for STAGE_STALL_MS, it fails with a retryable error
// instead of hanging. This file does not substitute another page.

export type OmrNote = {
  /** Horizontal position in source pixels (for the drawn staff). */
  x: number;
  /** MIDI note number. */
  midi: number;
  /** Duration in quarter notes. */
  duration: number;
  /** Which staff system the note sits on. */
  staff: number;
  /** Musical position in quarter-note beats from the start of the page. */
  beat: number;
};

export type OmrStaff = { top: number; bottom: number; left: number; right: number; spacing: number };

export type OmrResult = {
  notes: OmrNote[];
  staves: OmrStaff[];
  keyName: string;
  timeSig: string;
  noteCount: number;
  /** Every staff system's heads, normalized for drawing: x from 0..1, y in staff-spacing units. systems[0] mirrors the flat fields. */
  draw: {
    headXs: number[];
    headYs: number[];
    wholeFlags: boolean[];
    systems: { headXs: number[]; headYs: number[]; wholeFlags: boolean[] }[];
  };
};

export class OmrError extends Error {
  kind: "no_staff" | "decode" | "too_large" | "stalled";
  /** MIME or extension label for a file the browser could not decode, when known. */
  fileKind?: string;
  /** Stage that stopped advancing, when kind is "stalled". */
  stage?: Stage;
  /** Epoch ms of the last progress report before a stall. */
  lastProgressAt?: number;
  /** True when the same selected file can be run again. */
  readonly retryable: boolean;
  constructor(kind: OmrError["kind"], message?: string, fileKind?: string) {
    super(message ?? kind);
    this.kind = kind;
    this.fileKind = fileKind;
    this.retryable = kind === "stalled";
  }
}

const RASTER_TYPES = new Set(["image/jpeg", "image/jpg", "image/png", "image/webp", "image/gif", "image/bmp", "image/x-ms-bmp"]);
const RASTER_EXT = /\.(jpe?g|png|webp|gif|bmp)$/i;
const HEIC_EXT = /\.(heic|heif)$/i;
const TIFF_EXT = /\.(tiff?)$/i;

/** Label a file from its MIME, then its extension, so an error can name the type. */
export function fileKindLabel(file: File): string | undefined {
  const type = (file.type || "").toLowerCase();
  const name = file.name || "";
  if (type === "application/pdf" || /\.pdf$/i.test(name)) return "PDF";
  if (type === "image/heic" || type === "image/heif" || HEIC_EXT.test(name)) return "HEIC";
  if (type === "image/tiff" || type === "image/tif" || TIFF_EXT.test(name)) return "TIFF";
  if (type === "image/jpeg" || type === "image/jpg" || /\.jpe?g$/i.test(name)) return "JPEG";
  if (type === "image/png" || /\.png$/i.test(name)) return "PNG";
  if (type === "image/webp" || /\.webp$/i.test(name)) return "WEBP";
  if (type === "image/gif" || /\.gif$/i.test(name)) return "GIF";
  if (type === "image/bmp" || type === "image/x-ms-bmp" || /\.bmp$/i.test(name)) return "BMP";
  if (type.startsWith("image/")) return type.slice(6).toUpperCase();
  const ext = name.match(/\.([a-z0-9]{1,8})$/i);
  return ext ? ext[1].toUpperCase() : undefined;
}

function isHeic(file: File): boolean {
  const type = (file.type || "").toLowerCase();
  return type === "image/heic" || type === "image/heif" || HEIC_EXT.test(file.name || "");
}

function isTiff(file: File): boolean {
  const type = (file.type || "").toLowerCase();
  return type === "image/tiff" || type === "image/tif" || TIFF_EXT.test(file.name || "");
}

function isKnownRaster(file: File): boolean {
  const type = (file.type || "").toLowerCase();
  return RASTER_TYPES.has(type) || RASTER_EXT.test(file.name || "");
}

function decodeFailure(file: File): OmrError {
  const kind = fileKindLabel(file);
  console.warn(`omr decode failed: type=${file.type || "empty"} ext=${kind ?? "unknown"}`);
  return new OmrError("decode", undefined, kind);
}

export const MAX_IMAGE_WIDTH = 1600;

export type Stage = "load" | "scan" | "notes" | "render";

/** Epoch-ms progress report for the stage currently running. */
export type StageProgress = {
  stage: Stage;
  /** Words the page already uses for this stage. */
  label: string;
  /** Last time this stage reported forward progress (Date.now()). */
  at: number;
};

export type StageHandler = (stage: Stage, progress?: StageProgress) => void;

/**
 * How long a stage may go without forward progress before it fails.
 * A slow page that keeps reporting still finishes; a hung step does not.
 */
export const STAGE_STALL_MS = 20_000;

let latestProgress: StageProgress | null = null;
let activeHandler: StageHandler | null = null;
let activeStallMs = STAGE_STALL_MS;

/** Last progress report from the current or most recent run, if any. */
export function lastOmrProgress(): StageProgress | null {
  return latestProgress ? { ...latestProgress } : null;
}

export function isRetryableOmrError(error: unknown): error is OmrError {
  return error instanceof OmrError && error.retryable === true;
}

function stallBound(value: number | undefined): number {
  return typeof value === "number" && Number.isFinite(value) ? Math.max(0, value) : STAGE_STALL_MS;
}

function stageLabel(stage: Stage): string {
  switch (stage) {
    case "load":
      return "Loading the page";
    case "scan":
      return "Finding the staff lines";
    case "notes":
      return "Reading the notation";
    case "render":
      return "Building the MIDI and MusicXML";
  }
}

function stalledError(stage: Stage, at: number): OmrError {
  const error = new OmrError("stalled", `${stageLabel(stage)} stopped advancing. Try again.`);
  error.stage = stage;
  error.lastProgressAt = at;
  return error;
}

type ProgressClock = {
  report: (stage: Stage) => StageProgress;
  beat: (stage: Stage) => StageProgress;
  last: () => StageProgress;
};

function createProgress(onStage: StageHandler, stallMs: number): ProgressClock {
  activeHandler = onStage;
  activeStallMs = stallMs;
  let last: StageProgress = { stage: "load", label: stageLabel("load"), at: Date.now() };
  let lastEmitted = 0;
  const publish = (stage: Stage, force: boolean): StageProgress => {
    const at = Date.now();
    const progress: StageProgress = { stage, label: stageLabel(stage), at };
    last = progress;
    latestProgress = progress;
    if (force || at - lastEmitted >= 250) {
      lastEmitted = at;
      onStage(stage, progress);
    }
    return progress;
  };
  return {
    report: (stage) => publish(stage, true),
    beat: (stage) => {
      if (Date.now() - last.at > stallMs) throw stalledError(stage, last.at);
      return publish(stage, stage !== last.stage);
    },
    last: () => last,
  };
}

/** Reject when an awaited step does not settle within stallMs of its start. */
async function raceStall<T>(clock: ProgressClock, stallMs: number, work: Promise<T>): Promise<T> {
  const stage = clock.last().stage;
  clock.report(stage);
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const value = await new Promise<T>((resolve, reject) => {
      timer = setTimeout(() => {
        reject(stalledError(stage, clock.last().at));
      }, Math.max(0, stallMs));
      Promise.resolve(work).then(
        (result) => {
          if (timer !== undefined) clearTimeout(timer);
          resolve(result);
        },
        (error: unknown) => {
          if (timer !== undefined) clearTimeout(timer);
          reject(error);
        },
      );
    });
    clock.report(stage);
    return value;
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

/**
 * While a recognition just reported progress, the MIDI and MusicXML writers
 * keep that render stage moving. A later call, after the bound has passed,
 * is left alone so an export cannot fail a finished read.
 */
function renderProgressTicker(): (() => void) | undefined {
  const onStage = activeHandler;
  if (!onStage || !latestProgress) return undefined;
  if (Date.now() - latestProgress.at > activeStallMs) return undefined;
  let lastAt = Date.now();
  const emit = () => {
    const progress: StageProgress = { stage: "render", label: stageLabel("render"), at: lastAt };
    latestProgress = progress;
    onStage("render", progress);
  };
  emit();
  return () => {
    const at = Date.now();
    if (at - lastAt > activeStallMs) throw stalledError("render", lastAt);
    lastAt = at;
    emit();
  };
}

function drawToCanvas(source: ImageBitmap | HTMLCanvasElement, maxWidth: number): HTMLCanvasElement {
  const scale = Math.min(1, maxWidth / source.width);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(source.width * scale));
  canvas.height = Math.max(1, Math.round(source.height * scale));
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(source as CanvasImageSource, 0, 0, canvas.width, canvas.height);
  return canvas;
}

/** Try the browser's own decoder. Returns null when the type is not decodable here. */
async function bitmapFromFile(file: File): Promise<ImageBitmap | null> {
  try {
    return await createImageBitmap(file);
  } catch {
    return null;
  }
}

type HeicConverter = (opts: { blob: Blob; toType: string; quality?: number }) => Promise<Blob | Blob[]>;

/**
 * heic2any ships as a UMD bundle with no ESM default export. Load it as a
 * classic script so the browser gets the same global the decode test uses.
 */
function loadHeic2any(): Promise<HeicConverter> {
  const existing = (globalThis as { heic2any?: HeicConverter }).heic2any;
  if (existing) return Promise.resolve(existing);
  return new Promise((resolve, reject) => {
    const prior = document.querySelector<HTMLScriptElement>("script[data-heic2any]");
    const script = prior ?? document.createElement("script");
    const finish = () => {
      const fn = (globalThis as { heic2any?: HeicConverter }).heic2any;
      if (fn) resolve(fn);
      else reject(new Error("heic2any missing"));
    };
    script.addEventListener("load", finish, { once: true });
    script.addEventListener("error", () => reject(new Error("heic2any load failed")), { once: true });
    if (!prior) {
      script.src = "/vendor/heic2any.js";
      script.async = true;
      script.dataset.heic2any = "1";
      document.head.appendChild(script);
    } else if ((globalThis as { heic2any?: HeicConverter }).heic2any) {
      finish();
    }
  });
}

/** HEIC/HEIF the browser cannot decode: convert to JPEG on the device, then bitmap it. */
async function bitmapFromHeic(file: File): Promise<ImageBitmap | null> {
  const native = await bitmapFromFile(file);
  if (native) return native;
  try {
    const heic2any = await loadHeic2any();
    const converted = await heic2any({ blob: file, toType: "image/jpeg", quality: 0.92 });
    const blob = Array.isArray(converted) ? converted[0] : converted;
    return await bitmapFromFile(new File([blob], "page.jpg", { type: "image/jpeg" }));
  } catch {
    return null;
  }
}

type UtifApi = {
  decode: (buff: ArrayBuffer) => { width?: number; height?: number }[];
  decodeImage: (buff: ArrayBuffer, img: { width?: number; height?: number }) => void;
  toRGBA8: (img: { width?: number; height?: number }) => Uint8Array;
};

/**
 * UTIF is a UMD script: `module.exports` when webpack bundles it, `self.UTIF`
 * when the browser loads the file as a classic script. The bundled export has
 * no decode(), so load the script (and pako, which it needs for compressed
 * pages) the same way as heic2any.
 */
function loadUtif(): Promise<UtifApi> {
  const existing = (globalThis as { UTIF?: UtifApi }).UTIF;
  if (existing && typeof existing.decode === "function") return Promise.resolve(existing);
  const load = (src: string, mark: string) =>
    new Promise<void>((resolve, reject) => {
      const prior = document.querySelector<HTMLScriptElement>(`script[data-${mark}]`);
      if (prior && (prior.dataset.ready === "1" || (globalThis as { UTIF?: UtifApi }).UTIF?.decode)) {
        resolve();
        return;
      }
      const script = prior ?? document.createElement("script");
      script.addEventListener("load", () => {
        script.dataset.ready = "1";
        resolve();
      }, { once: true });
      script.addEventListener("error", () => reject(new Error(`${mark} load failed`)), { once: true });
      if (!prior) {
        script.src = src;
        script.async = false;
        script.dataset[mark] = "1";
        document.head.appendChild(script);
      }
    });
  return load("/vendor/pako.min.js", "pako")
    .then(() => load("/vendor/UTIF.js", "utif"))
    .then(() => {
      const api = (globalThis as { UTIF?: UtifApi }).UTIF;
      if (!api || typeof api.decode !== "function") throw new Error("UTIF missing");
      return api;
    });
}

/** TIFF the browser cannot decode: read the first page with UTIF on the device. */
async function bitmapFromTiff(file: File): Promise<ImageBitmap | null> {
  const native = await bitmapFromFile(file);
  if (native) return native;
  try {
    const UTIF = await loadUtif();
    const buffer = await file.arrayBuffer();
    const pages = UTIF.decode(buffer);
    if (!pages.length) return null;
    const page = pages[0];
    UTIF.decodeImage(buffer, page);
    const rgba = UTIF.toRGBA8(page);
    if (!page.width || !page.height) return null;
    const raw = document.createElement("canvas");
    raw.width = page.width;
    raw.height = page.height;
    const ctx = raw.getContext("2d");
    if (!ctx) return null;
    ctx.putImageData(new ImageData(new Uint8ClampedArray(rgba), page.width, page.height), 0, 0);
    return await createImageBitmap(raw);
  } catch {
    return null;
  }
}

function canvasFromBitmap(bitmap: ImageBitmap, maxWidth: number): HTMLCanvasElement {
  if (bitmap.width * bitmap.height > 40_000_000) {
    bitmap.close?.();
    throw new OmrError("too_large");
  }
  const canvas = drawToCanvas(bitmap, maxWidth);
  bitmap.close?.();
  return canvas;
}

/** An allocation failure (a huge phone photo, memory pressure) reads to the visitor as a file too large, never as a crash. */
function isMemoryFailure(error: unknown): boolean {
  if (error instanceof RangeError) return true;
  if (error instanceof Error) {
    const text = `${error.name} ${error.message}`.toLowerCase();
    return /array buffer allocate|out of memory|allocation failed|oom/.test(text);
  }
  return false;
}

/** Decode any image file, or the first page of a PDF, at working resolution.
 *  { maxWidth } overrides MAX_IMAGE_WIDTH — the tool's automatic second attempt
 *  decodes smaller after a failure that looks like memory pressure.
 *  { stallMs } overrides how long one load step may go without progress. */
export async function decodeSource(file: File, onStage: StageHandler, options?: { maxWidth?: number; stallMs?: number }): Promise<HTMLCanvasElement> {
  const maxWidth = options?.maxWidth ?? MAX_IMAGE_WIDTH;
  const stallMs = stallBound(options?.stallMs);
  try {
    return await decodeSourceWork(file, onStage, maxWidth, stallMs);
  } catch (error) {
    if (error instanceof OmrError) throw error;
    if (isMemoryFailure(error)) throw new OmrError("too_large");
    throw error;
  }
}

async function decodeSourceWork(file: File, onStage: StageHandler, maxWidth: number, stallMs: number): Promise<HTMLCanvasElement> {
  const clock = createProgress(onStage, stallMs);
  clock.report("load");
  if (file.type === "application/pdf" || /\.pdf$/i.test(file.name)) {
    try {
      const pdfjs = await raceStall(clock, stallMs, import("pdfjs-dist"));
      pdfjs.GlobalWorkerOptions.workerSrc = "/pdfjs/pdf.worker.min.mjs";
      const data = new Uint8Array(await raceStall(clock, stallMs, file.arrayBuffer()));
      const doc = await raceStall(clock, stallMs, pdfjs.getDocument({ data }).promise);
      const page = await raceStall(clock, stallMs, doc.getPage(1));
      const base = page.getViewport({ scale: 1 });
      const scale = Math.min(3, maxWidth / base.width);
      const viewport = page.getViewport({ scale });
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      await raceStall(clock, stallMs, page.render({ canvas, canvasContext: canvas.getContext("2d")!, viewport } as never).promise);
      await raceStall(clock, stallMs, Promise.resolve((doc as unknown as { destroy?: () => Promise<void> }).destroy?.()));
      clock.report("load");
      return canvas;
    } catch (error) {
      if (error instanceof OmrError) throw error;
      throw decodeFailure(file);
    }
  }
  let bitmap: ImageBitmap | null = null;
  if (isHeic(file)) bitmap = await raceStall(clock, stallMs, bitmapFromHeic(file));
  else if (isTiff(file)) bitmap = await raceStall(clock, stallMs, bitmapFromTiff(file));
  else if (isKnownRaster(file) || !(file.type || file.name)) bitmap = await raceStall(clock, stallMs, bitmapFromFile(file));
  else bitmap = await raceStall(clock, stallMs, bitmapFromFile(file));
  if (!bitmap) throw decodeFailure(file);
  clock.report("load");
  return canvasFromBitmap(bitmap, maxWidth);
}

function grayscale(canvas: HTMLCanvasElement, tick?: () => void): { w: number; h: number; gray: Uint8Array } {
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  const { width: w, height: h } = canvas;
  const data = ctx.getImageData(0, 0, w, h).data;
  const gray = new Uint8Array(w * h);
  for (let i = 0, p = 0; i < gray.length; i++, p += 4) {
    gray[i] = (data[p] * 299 + data[p + 1] * 587 + data[p + 2] * 114) / 1000;
    if (tick && (i & 0xffff) === 0) tick();
  }
  return { w, h, gray };
}

/** Adaptive binarize: ink = 1. Uses an integral image for the local mean. */
function binarize(w: number, h: number, gray: Uint8Array, tick?: () => void): Uint8Array {
  const integral = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) {
    if (tick) tick();
    let rowSum = 0;
    for (let x = 0; x < w; x++) {
      rowSum += gray[y * w + x];
      integral[(y + 1) * (w + 1) + x + 1] = integral[y * (w + 1) + x + 1] + rowSum;
    }
  }
  const bw = new Uint8Array(w * h);
  const r = 20;
  for (let y = 0; y < h; y++) {
    if (tick) tick();
    const y0 = Math.max(0, y - r);
    const y1 = Math.min(h - 1, y + r);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r);
      const x1 = Math.min(w - 1, x + r);
      const area = (x1 - x0 + 1) * (y1 - y0 + 1);
      const sum =
        integral[(y1 + 1) * (w + 1) + x1 + 1] - integral[y0 * (w + 1) + x1 + 1] -
        integral[(y1 + 1) * (w + 1) + x0] + integral[y0 * (w + 1) + x0];
      bw[y * w + x] = gray[y * w + x] < sum / area - 12 ? 1 : 0;
    }
  }
  return bw;
}

type LineBand = { start: number; end: number };

/** Find staff systems: sequences of five long horizontal ink bands with even spacing. */
function findStaves(bw: Uint8Array, w: number, h: number, tick?: () => void): { staves: OmrStaff[]; lineBands: LineBand[] } {
  const bands: LineBand[] = [];
  let runStart = -1;
  for (let y = 0; y <= h; y++) {
    if (tick) tick();
    let longRun = 0;
    if (y < h) {
      let run = 0;
      let gap = 0;
      let best = 0;
      for (let x = 0; x < w; x += 2) {
        if (bw[y * w + x]) {
          // Noteheads and symbols break a staff line into segments; bridge
          // small gaps so the whole line still measures as one long run.
          if (gap > 0 && gap <= 12) run += gap;
          gap = 0;
          run++;
        } else {
          gap++;
          if (gap > 12) {
            if (run > best) best = run;
            run = 0;
            gap = 0;
          }
        }
      }
      longRun = Math.max(best, run) * 2;
    }
    const isLine = y < h && longRun > w * 0.55;
    if (isLine && runStart < 0) runStart = y;
    if (!isLine && runStart >= 0) {
      bands.push({ start: runStart, end: y - 1 });
      runStart = -1;
    }
  }
  const staves: OmrStaff[] = [];
  for (let i = 0; i + 4 < bands.length + 1; i++) {
    if (i + 5 > bands.length) break;
    const five = bands.slice(i, i + 5);
    const centers = five.map((b) => (b.start + b.end) / 2);
    const gaps: number[] = [];
    for (let k = 1; k < 5; k++) gaps.push(centers[k] - centers[k - 1]);
    const mean = gaps.reduce((a, b) => a + b, 0) / 4;
    const spread = Math.max(...gaps) - Math.min(...gaps);
    if (mean >= 5 && mean <= 40 && spread <= mean * 0.35) {
      // The staff's true ink extent comes from its own line rows, so the clef
      // zone is measured from where the staff starts, not from the page edge.
      let left = w;
      let right = 0;
      for (const band of five) {
        const rows = [band.start, Math.min(band.end, h - 1)];
        for (const y of rows) {
          for (let x = 0; x < w; x++) {
            if (bw[y * w + x]) { if (x < left) left = x; break; }
          }
          for (let x = w - 1; x >= 0; x--) {
            if (bw[y * w + x]) { if (x > right) right = x; break; }
          }
        }
      }
      if (left >= right) { left = 0; right = w - 1; }
      staves.push({
        top: five[0].start,
        bottom: five[4].end,
        left,
        right,
        spacing: (centers[4] - centers[0]) / 4,
      });
      i += 4;
    }
  }
  return { staves, lineBands: bands };
}

/** Remove staff lines whose vertical extent is thin (keeps stems and beams). */
function removeStaffLines(bw: Uint8Array, w: number, h: number, bands: LineBand[], spacing: number): void {
  const maxThickness = Math.max(2, Math.round(spacing * 0.6));
  for (const band of bands) {
    if (band.end - band.start + 1 > maxThickness) continue;
    for (let y = band.start; y <= band.end; y++) {
      for (let x = 0; x < w; x++) {
        if (!bw[y * w + x]) continue;
        // Vertical ink run through this pixel.
        let up = y;
        while (up > 0 && bw[(up - 1) * w + x]) up--;
        let down = y;
        while (down < h - 1 && bw[(down + 1) * w + x]) down++;
        if (down - up + 1 <= maxThickness) {
          for (let k = up; k <= down; k++) bw[k * w + x] = 0;
        }
      }
    }
  }
}

/**
 * Remove thin vertical structures (stems, barlines, thin clef strokes): any
 * ink pixel whose vertical run is long while its horizontal run is narrow
 * cannot be part of a notehead, and leaving stems attached merges each head
 * into one tall blob the head filter would reject.
 */
function removeStems(bw: Uint8Array, w: number, h: number, spacing: number): void {
  const maxStemWidth = Math.max(3, Math.round(spacing * 0.28));
  const minStemHeight = Math.round(spacing * 1.6);
  const vrun = new Int32Array(w * h);
  for (let x = 0; x < w; x++) {
    let run = 0;
    for (let y = 0; y < h; y++) {
      const p = y * w + x;
      if (bw[p]) { run++; vrun[p] = run; } else run = 0;
    }
    run = 0;
    for (let y = h - 1; y >= 0; y--) {
      const p = y * w + x;
      if (bw[p]) { run++; if (Math.min(vrun[p], run) >= minStemHeight) { } } else run = 0;
    }
  }
  // Horizontal runs, computed per row, decide whether a pixel sits on a wide
  // shape (a head) or a narrow one (a stem).
  for (let y = 0; y < h; y++) {
    let run = 0;
    for (let x = 0; x <= w; x++) {
      const p = y * w + x;
      const ink = x < w && bw[p] === 1;
      if (ink) { run++; continue; }
      if (run === 0) continue;
      const wide = run > maxStemWidth;
      for (let k = x - run; k < x; k++) {
        const q = y * w + k;
        if (vrun[q] >= minStemHeight && !wide) bw[q] = 0;
      }
      run = 0;
    }
  }
}

/** Diatonic index (0 = E4, one staff half-step each) to a MIDI note number. */
// Semitones above E4 per staff position: E F G A B C D — not the C-major scale.
const DIATONIC_SEMITONES = [0, 1, 3, 5, 7, 8, 10];
function diatonicToMidi(d: number): number {
  // E4 is diatonic index 0; diatonic index -7 is E3, etc.
  const octave = Math.floor(d / 7);
  const step = ((d % 7) + 7) % 7;
  return 64 + octave * 12 + DIATONIC_SEMITONES[step];
}

type NoteBlob = { x0: number; y0: number; x1: number; y1: number; size: number };

/**
 * Filled quarter-note template, slightly oval, about one staff space wide.
 * Matching this on the binary image (before staff-line removal) finds heads
 * that line removal would otherwise fuse into one page-wide blob.
 */
function noteheadTemplate(spacing: number): { tw: number; th: number; mask: Uint8Array } {
  const tw = Math.max(9, Math.round(spacing * 1.15));
  const th = Math.max(7, Math.round(spacing * 0.85));
  const mask = new Uint8Array(tw * th);
  const cx = (tw - 1) / 2;
  const cy = (th - 1) / 2;
  const rx = tw * 0.42;
  const ry = th * 0.42;
  for (let y = 0; y < th; y++) {
    for (let x = 0; x < tw; x++) {
      const dx = (x - cx) / rx;
      const dy = (y - cy) / ry;
      if (dx * dx + dy * dy <= 1) mask[y * tw + x] = 1;
    }
  }
  return { tw, th, mask };
}

/**
 * Left edge where the notehead search starts. The clef, key signature and time
 * signature are dense ink at the staff's left end and match the filled-oval
 * template well enough to invent notes, so their zone is skipped. A clef
 * announces itself by ink above or below the staff within its first few spaces
 * (a notehead never leaves the staff by more than about a space); only then is
 * the wide skip applied. Measured from the staff's own left edge, not the page
 * edge, so scans with wide margins skip the same zone.
 */
function headSearchX0(bw: Uint8Array, w: number, h: number, staff: OmrStaff): number {
  const sp = staff.spacing;
  let clefInk = 0;
  const xStart = Math.max(0, Math.round(staff.left));
  const xEnd = Math.min(w, Math.round(staff.left + sp * 4));
  const yAbove0 = Math.max(0, Math.round(staff.top - sp * 1.4));
  const yBelow1 = Math.min(h - 1, Math.round(staff.bottom + sp * 1.4));
  for (let x = xStart; x < xEnd && clefInk < 3; x++) {
    for (let y = yAbove0; y < staff.top && clefInk < 3; y++) {
      if (bw[y * w + x]) clefInk++;
    }
    for (let y = staff.bottom + 1; y <= yBelow1 && clefInk < 3; y++) {
      if (bw[y * w + x]) clefInk++;
    }
  }
  return Math.max(0, Math.round(staff.left + (clefInk >= 3 ? 8 : 1.2) * sp));
}

/**
 * Noteheads by template correlation on the untouched binary image. Staff lines
 * stay in the picture, so a head sitting on a line still scores; the clef and
 * barlines do not match a filled oval closely enough to pass the cutoff.
 */
function findNoteheads(bw: Uint8Array, w: number, h: number, staves: OmrStaff[], tick?: () => void): { blobs: NoteBlob[]; staffOf: number[] } {
  const blobs: NoteBlob[] = [];
  const staffOf: number[] = [];
  const CUTOFF = 0.62;
  for (const [si, staff] of staves.entries()) {
    const { tw, th, mask } = noteheadTemplate(staff.spacing);
    let ink = 0;
    for (let i = 0; i < mask.length; i++) ink += mask[i];
    if (ink < 8) continue;
    const y0 = Math.max(0, Math.round(staff.top - staff.spacing * 1.6));
    const y1 = Math.min(h - th, Math.round(staff.bottom + staff.spacing * 1.6));
    const x0 = headSearchX0(bw, w, h, staff);
    const x1 = Math.min(w - tw, Math.round(staff.right - staff.spacing * 0.4));
    const step = Math.max(1, Math.round(staff.spacing * 0.22));
    const hits: Array<{ x: number; y: number; score: number }> = [];
    for (let y = y0; y <= y1; y += step) {
      if (tick) tick();
      for (let x = x0; x <= x1; x += step) {
        let hit = 0;
        let miss = 0;
        for (let ty = 0; ty < th; ty++) {
          const row = (y + ty) * w + x;
          const mrow = ty * tw;
          for (let tx = 0; tx < tw; tx++) {
            if (!mask[mrow + tx]) continue;
            if (bw[row + tx]) hit++;
            else miss++;
          }
        }
        const score = (hit - miss * 0.35) / ink;
        if (score >= CUTOFF) hits.push({ x, y, score });
      }
    }
    hits.sort((a, b) => b.score - a.score);
    const kept: Array<{ x: number; y: number }> = [];
    const minSep = staff.spacing * 0.85;
    for (const hit of hits) {
      const cx = hit.x + tw / 2;
      const cy = hit.y + th / 2;
      if (kept.some((k) => Math.hypot(k.x - cx, k.y - cy) < minSep)) continue;
      kept.push({ x: cx, y: cy });
      const halfW = Math.max(2, Math.round(tw * 0.42));
      const halfH = Math.max(2, Math.round(th * 0.42));
      blobs.push({
        x0: Math.round(cx - halfW),
        y0: Math.round(cy - halfH),
        x1: Math.round(cx + halfW),
        y1: Math.round(cy + halfH),
        size: ink,
      });
      staffOf.push(si);
    }
  }
  return { blobs, staffOf };
}

const KEY_NAMES = ["C major", "G major", "D major", "A major", "E major", "B major", "F# major", "C# major"];

/** The full recognition pass over a decoded canvas. An allocation failure
 *  inside the pass (a huge page, memory pressure) reads to the visitor as a
 *  file too large, never as a crash; OmrErrors pass through typed. A stage
 *  that stops advancing throws a retryable stalled OmrError. */
export function recognize(canvas: HTMLCanvasElement, onStage: StageHandler, options?: { stallMs?: number }): OmrResult {
  try {
    return recognizeWork(canvas, onStage, stallBound(options?.stallMs));
  } catch (error) {
    if (error instanceof OmrError) throw error;
    if (isMemoryFailure(error)) throw new OmrError("too_large");
    throw error;
  }
}

function recognizeWork(canvas: HTMLCanvasElement, onStage: StageHandler, stallMs: number): OmrResult {
  const clock = createProgress(onStage, stallMs);
  clock.report("scan");
  const beatScan = () => clock.beat("scan");
  const { w, h, gray } = grayscale(canvas, beatScan);
  const bw = binarize(w, h, gray, beatScan);
  const { staves } = findStaves(bw, w, h, beatScan);
  // No staff at all is an error the page already names. A staff with no heads
  // is still a result (empty staff, downloads, retry), never a silent failure.
  if (staves.length === 0) {
    throw new OmrError("no_staff");
  }
  clock.report("notes");
  const beatNotes = () => clock.beat("notes");
  // Match heads on the binary image before any line or stem removal: those
  // passes join a note sitting on a staff line into one page-wide blob.
  const { blobs, staffOf } = findNoteheads(bw, w, h, staves, beatNotes);

  const notes: OmrNote[] = blobs.map((b, i) => {
    if ((i & 255) === 0) beatNotes();
    const staff = staves[staffOf[i]];
    const cy = (b.y0 + b.y1) / 2;
    const cx = (b.x0 + b.x1) / 2;
    const half = staff.spacing / 2;
    // Pitches read in half-steps from the bottom staff line's CENTER (E4 in
    // treble clef). top/bottom are ink-band edges, so the line thickness
    // t = (bottom - top) - 4*spacing puts that center at top + t/2 + 4*spacing;
    // measuring from the edge would drop every head one diatonic step.
    const t = staff.bottom - staff.top - 4 * staff.spacing;
    const bottomCenter = staff.top + t / 2 + 4 * staff.spacing;
    const d = Math.round((bottomCenter - cy) / half);
    const whole = (b.x1 - b.x0 + 1) / (b.y1 - b.y0 + 1) > 1.5;
    return { x: cx, midi: Math.max(21, Math.min(108, diatonicToMidi(d))), duration: whole ? 4 : 1, staff: staffOf[i], beat: 0 };
  });
  notes.sort((a, b) => a.staff - b.staff || a.x - b.x);

  // Musical time: each note's beat is the cumulative sum of durations in the
  // same sorted order the MIDI and MusicXML writers pack notes in, so
  // playback, exports and the note table share one timeline.
  let beat = 0;
  for (const note of notes) {
    note.beat = beat;
    beat += note.duration;
  }

  // Draw data: every staff system's heads normalized into staff-spacing units.
  // The audio timeline runs through the systems in order, so the drawn staff
  // shows all of them and the playhead can walk them in the same order.
  const draw = {
    headXs: [] as number[],
    headYs: [] as number[],
    wholeFlags: [] as boolean[],
    systems: staves.map((staff, si) => {
      const sysHeads = blobs
        .map((b, i) => ({ b, i }))
        .filter(({ i }) => staffOf[i] === si)
        .sort((a, b) => (a.b.x0 + a.b.x1) / 2 - (b.b.x0 + b.b.x1) / 2);
      return {
        headXs: sysHeads.map(({ b }) => ((b.x0 + b.x1) / 2 - staff.left) / Math.max(1, staff.right - staff.left)),
        headYs: sysHeads.map(({ b }) => (staff.bottom - (b.y0 + b.y1) / 2) / staff.spacing),
        wholeFlags: sysHeads.map(({ b }) => (b.x1 - b.x0 + 1) / (b.y1 - b.y0 + 1) > 1.5),
      };
    }),
  };
  // Back-compat: the flat fields stay the first system's heads.
  draw.headXs = draw.systems[0].headXs;
  draw.headYs = draw.systems[0].headYs;
  draw.wholeFlags = draw.systems[0].wholeFlags;

  clock.beat("render");
  return {
    notes,
    staves,
    keyName: KEY_NAMES[0],
    timeSig: "4/4",
    noteCount: notes.length,
    draw,
  };
}

// ---------- MIDI writer ----------

function varlen(value: number): number[] {
  const bytes = [value & 0x7f];
  value >>= 7;
  while (value > 0) {
    bytes.unshift((value & 0x7f) | 0x80);
    value >>= 7;
  }
  return bytes;
}

/**
 * Hand assignment for a two-staff piano grand staff: staves pair top-to-bottom
 * into systems when the gap between the upper staff's bottom and the lower
 * staff's top is a fraction of the staff spacing, and the upper staff of each
 * pair is the right hand (0) while the lower is the left hand (1). A page that
 * is not a clean grand staff (odd staff count, or any gap too wide to pair)
 * returns null and the export stays one track.
 */
function handsFor(staves: OmrStaff[]): number[] | null {
  if (staves.length < 2 || staves.length % 2 !== 0) return null;
  const hand = new Array(staves.length).fill(0);
  for (let si = 0; si < staves.length; si += 2) {
    const upper = staves[si];
    const lower = staves[si + 1];
    const gap = lower.top - upper.bottom;
    const spacing = Math.max(1, Math.max(upper.spacing, lower.spacing));
    if (gap <= 0 || gap > spacing * 4) return null;
    hand[si] = 0;
    hand[si + 1] = 1;
  }
  return hand;
}

/**
 * A standard MIDI file at the given tempo. One beat timeline runs through every
 * recognized note in order, unchanged since recognition — playback reads the
 * same timeline. For a two-staff piano grand staff the file is format 1 with
 * that timeline written as two tracks (upper staff → "Right hand", lower →
 * "Left hand"); any other page keeps the single-track format 0 file, and when
 * it is single-track every byte is identical to the plain format 0 writer.
 */
export function writeMidi(result: OmrResult, tempo = 100): Uint8Array {
  const beatRender = renderProgressTicker();
  let rendered = 0;
  const PPQ = 480;
  const mpqn = Math.round(60_000_000 / tempo);
  const hands = handsFor(result.staves);
  const track = (name: string, handIdx: number, withTempo: boolean): number[] => {
    const track: number[] = [];
    const push = (...bytes: number[]) => track.push(...bytes);
    const text = (kind: number, s: string) => {
      const bytes = new TextEncoder().encode(s);
      push(0, 0xff, kind, ...varlen(bytes.length), ...bytes);
    };
    text(0x03, name);
    if (withTempo) {
      push(0, 0xff, 0x51, 0x03, (mpqn >> 16) & 0xff, (mpqn >> 8) & 0xff, mpqn & 0xff);
      push(0, 0xff, 0x58, 0x04, 4, 2, 24, 8);
    }
    let t = 0;
    let last = 0;
    for (const note of result.notes) {
      rendered += 1;
      if (beatRender && (rendered & 127) === 0) beatRender();
      const start = t;
      const dur = Math.max(1, Math.round(note.duration * PPQ * 0.9));
      const end = start + dur;
      t += Math.max(1, Math.round(note.duration * PPQ));
      if ((hands ? hands[note.staff] ?? 0 : 0) !== handIdx) continue;
      push(...varlen(start - last), 0x90, note.midi, 0x64);
      push(...varlen(end - start), 0x80, note.midi, 0x00);
      last = end;
    }
    push(0, 0xff, 0x2f, 0x00);
    return track;
  };
  if (hands) {
    const tracks = [
      track("Right hand", 0, true),
      track("Left hand", 1, false),
    ];
    const header = [
      0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 1, 0, 2,
      (PPQ >> 8) & 0xff, PPQ & 0xff,
    ];
    const chunks = tracks.map((bytes) => {
      const len = bytes.length;
      const trackHeader = [0x4d, 0x54, 0x72, 0x6b, (len >> 24) & 0xff, (len >> 16) & 0xff, (len >> 8) & 0xff, len & 0xff];
      return [...trackHeader, ...bytes];
    });
    beatRender?.();
    return new Uint8Array([...header, ...chunks.flat()]);
  }
  const bytes = track("Sheet Music to MIDI", 0, true);
  const header = [
    0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1,
    (PPQ >> 8) & 0xff, PPQ & 0xff,
  ];
  const len = bytes.length;
  const trackHeader = [0x4d, 0x54, 0x72, 0x6b, (len >> 24) & 0xff, (len >> 16) & 0xff, (len >> 8) & 0xff, len & 0xff];
  beatRender?.();
  return new Uint8Array([...header, ...trackHeader, ...bytes]);
}

// ---------- MusicXML writer ----------

const STEP_NAMES = ["C", "D", "E", "F", "G", "A", "B"];
function midiToXml(midi: number): { step: string; octave: number; alter: number } {
  let m = midi;
  // Sharpened spelling keeps it simple; notation programs will re-key.
  const names = ["C", "C", "D", "D", "E", "F", "F", "G", "G", "A", "A", "B"];
  const octave = Math.floor(m / 12) - 1;
  const pc = m % 12;
  return { step: names[pc], octave, alter: [1, 3, 6, 8, 10].includes(pc) ? 1 : 0 };
}

/** A score-partwise MusicXML document with the recognized notes. */
export function writeMusicXml(result: OmrResult, tempo = 100): string {
  const beatRender = renderProgressTicker();
  let rendered = 0;
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  const out: string[] = [];
  out.push('<?xml version="1.0" encoding="UTF-8"?>');
  out.push('<score-partwise version="4.0">');
  out.push("<work><work-title>Sheet Music to MIDI conversion</work-title></work>");
  out.push("<identification><encoding><software>Sheet Music to MIDI</software></encoding></identification>");
  out.push('<defaults><scaling><millimeters>7</millimeters><tenths>40</tenths></scaling></defaults>');
  out.push('<part-list><score-part id="P1"><part-name>Music</part-name></score-part></part-list>');
  out.push('<part id="P1">');
  // Group notes into 4/4 measures.
  let measure = 1;
  let remaining = 4;
  out.push(`<measure number="${measure}">`);
  out.push('<attributes><divisions>1</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>');
  const types: Record<number, string> = { 4: "whole", 2: "half", 1: "quarter" };
  for (const note of result.notes) {
    rendered += 1;
    if (beatRender && (rendered & 127) === 0) beatRender();
    if (note.duration > remaining) {
      out.push("</measure>");
      measure++;
      remaining = 4;
      out.push(`<measure number="${measure}">`);
    }
    const { step, octave, alter } = midiToXml(note.midi);
    const type = types[note.duration] ?? "quarter";
    out.push("<note>");
    out.push(`<pitch><step>${step}</step>${alter ? `<alter>${alter}</alter>` : ""}<octave>${octave}</octave></pitch>`);
    out.push(`<duration>${note.duration}</duration><type>${type}</type>`);
    out.push("</note>");
    remaining -= note.duration;
    if (remaining <= 0) {
      out.push("</measure>");
      measure++;
      remaining = 4;
      if (note !== result.notes[result.notes.length - 1]) out.push(`<measure number="${measure}">`);
    }
  }
  if (remaining !== 4) out.push("</measure>");
  out.push("</part>");
  out.push("</score-partwise>");
  void esc;
  beatRender?.();
  return out.join("\n");
}

/** Dev-only: raw template hits for the OMR lab under .cache/ (removed before ship). */
export function omrDebug(canvas: HTMLCanvasElement): unknown {
  const { w, h, gray } = grayscale(canvas);
  const bw = binarize(w, h, gray);
  const { staves } = findStaves(bw, w, h);
  const perStaff = staves.map((staff, si) => {
    const { tw, th, mask } = noteheadTemplate(staff.spacing);
    let ink = 0;
    for (let i = 0; i < mask.length; i++) ink += mask[i];
    let best = { x: -1, y: -1, score: 0 };
    const y0 = Math.max(0, Math.round(staff.top - staff.spacing * 1.6));
    const y1 = Math.min(h - th, Math.round(staff.bottom + staff.spacing * 1.6));
    const x0 = headSearchX0(bw, w, h, staff);
    const x1 = Math.min(w - tw, Math.round(staff.right - staff.spacing * 0.4));
    const step = Math.max(1, Math.round(staff.spacing * 0.22));
    const hits: Array<{ x: number; y: number; score: number }> = [];
    for (let y = y0; y <= y1; y += step) {
      for (let x = x0; x <= x1; x += step) {
        let hit = 0;
        let miss = 0;
        for (let ty = 0; ty < th; ty++) {
          const row = (y + ty) * w + x;
          const mrow = ty * tw;
          for (let tx = 0; tx < tw; tx++) {
            if (!mask[mrow + tx]) continue;
            if (bw[row + tx]) hit++;
            else miss++;
          }
        }
        const score = (hit - miss * 0.35) / ink;
        if (score > best.score) best = { x, y, score };
        if (score >= 0.3) hits.push({ x, y, score });
      }
    }
    hits.sort((a, b) => b.score - a.score);
    return { si, spacing: staff.spacing, top: staff.top, bottom: staff.bottom, tw, th, best, hits: hits.slice(0, 80) };
  });
  return { w, h, staves: staves.length, perStaff, bw };
}
