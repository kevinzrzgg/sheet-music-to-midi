"use client";

// The smt-convert tool: one page of sheet music in, MIDI + MusicXML out.
// Everything runs on the visitor's device (lib/omr.ts); the Worker only
// meters the free pages a month.

import { useCallback, useEffect, useRef, useState, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from "react";
import { decodeSource, fileKindLabel, OmrError, recognize, writeMidi, writeMusicXml, type OmrResult, type Stage } from "@/lib/omr";
import { OfferCard } from "@/components/Paywall";
import { reportCheckoutStarted, reportCtaClick, reportPaywallShown } from "@/lib/events";
import { formatMessage } from "@/lib/ui-strings";
import type { UiStrings } from "@/lib/ui-strings";

type Quota = {
  tier: string;
  pages_limit: number;
  pages_used: number;
  pages_remaining: number;
  resets_at: string;
};

type FileState = { file: File; name: string };

const MAX_FILE_MB = 25;
const FREE_PAGES = 3;
const BATCH_MAX = 10;
// The automatic second attempt decodes smaller: most repeated failures are
// large phone photos (high resolution + memory pressure), and a lower
// decode width succeeds.
const RETRY_IMAGE_WIDTH = 1100;

function messageFor(error: unknown, file: File, t: UiStrings): string {
  if (error instanceof OmrError && error.kind === "no_staff") return t.toolErrorNoStaff;
  if (error instanceof OmrError && error.kind === "too_large") {
    return formatMessage(t.toolErrorTooLarge, { limit: `${MAX_FILE_MB} MB` });
  }
  if (error instanceof OmrError && error.kind === "decode") {
    const type = error.fileKind || fileKindLabel(file) || "this";
    return formatMessage(t.toolErrorDecode, { type, limit: `${MAX_FILE_MB} MB` });
  }
  return t.toolErrorGeneric;
}

// The entry offer, straight from the pricing contract: Pro monthly, $9 — the
// lowest-friction paid way in (the contract omits any intro price).
const OFFER = {
  id: "pro",
  tierId: "pro",
  button: "", // from strings
  terms: "", // from strings
  href: "/api/pay/checkout?plan=pro",
} as const;

const SHORT_PREVIEW_NOTES = 8;

/** Opening bars of a recognized page, capped, for a hear-or-download before the paywall. */
function previewNotes(res: OmrResult): OmrResult["notes"] {
  if (!res.notes.length) return [];
  const early = res.notes.filter((note) => note.beat < 4);
  return (early.length ? early : res.notes).slice(0, SHORT_PREVIEW_NOTES);
}

function excerptMidi(res: OmrResult): { bytes: ReturnType<typeof writeMidi>; count: number } | null {
  const notes = previewNotes(res);
  if (!notes.length) return null;
  const excerpt: OmrResult = { ...res, notes, noteCount: notes.length };
  return { bytes: writeMidi(excerpt, 100), count: notes.length };
}

/** Total musical length of a recognized result in seconds (beats at 100 BPM). */
function musicalLength(res: OmrResult): number {
  // The latest end over all notes, not the last in array order: notes are
  // sorted by staff then x, so the final element can end earlier in time
  // than a lower staff's last note does.
  if (!res.notes.length) return 0;
  const lastBeat = Math.max(...res.notes.map((n) => n.beat + n.duration));
  return lastBeat * (60 / 100);
}

/** Interpolate a horizontal playhead position (0..1) within one system's staff from the notes' beats. */
function headXFor(xs: number[], sysNotes: { beat: number }[], beatNow: number, endBeat: number): number {
  const first = sysNotes[0];
  const last = sysNotes[sysNotes.length - 1];
  const lastX = xs[xs.length - 1];
  if (beatNow <= first.beat) {
    if (first.beat <= 0) return xs[0];
    return (xs[0] * beatNow) / first.beat; // lead-in sweep up to the first head
  }
  if (beatNow >= last.beat) {
    const prevX = xs.length > 1 ? xs[xs.length - 2] : xs[0] - 1;
    const endX = Math.min(1, lastX + (lastX - prevX));
    const tailBeats = Math.max(0.001, endBeat - last.beat);
    const f = Math.min(1, (beatNow - last.beat) / tailBeats);
    return lastX + (endX - lastX) * f; // sweep past the last head over the rest's time
  }
  let i = 0;
  for (let k = 0; k < sysNotes.length; k++) {
    if (sysNotes[k].beat <= beatNow) i = k;
    else break;
  }
  const next = sysNotes[i + 1];
  if (!next || next.beat <= sysNotes[i].beat) return xs[i];
  const f = Math.min(1, (beatNow - sysNotes[i].beat) / (next.beat - sysNotes[i].beat));
  return xs[i] + (xs[i + 1] - xs[i]) * f;
}

function staffSvg(result: OmrResult, playhead: { system: number; x: number } | null) {
  // Every recognized system, drawn from the result itself in ONE coordinate
  // system — staff spaces everywhere (1 unit = the distance between two staff
  // lines) — stacked in the order the audio plays them, so the playhead walks
  // system 1, then system 2, … and reaches the end exactly when playback does.
  const systems = result.draw.systems;
  const NOTE_RX = 0.62;
  const NOTE_RY = 0.42;
  const STEM = 3.1;
  const lineYs = [4, 3, 2, 1, 0].map((i) => 2 - i); // bottom line at y=2; up is up
  const yFor = (headY: number) => 2 - headY;
  const allYs = systems.flatMap((sys) => sys.headYs.map(yFor));
  const yMin = Math.min(-2.7, ...allYs) - 0.4;
  const yMax = Math.max(2.7, ...allYs) + 0.4;
  const BAND = yMax - yMin;
  const GAP = 1.6;
  const WIDTH = Math.max(16, Math.ceil(Math.max(...systems.map((sys) => sys.headXs.length)) * 1.7));
  const totalHeight = systems.length * BAND + (systems.length - 1) * GAP;
  return (
    <div className="omr-staff-scroll">
      <svg className="omr-staff" role="img"
        style={{ minWidth: `${WIDTH * 15}px` }}
        viewBox={`-1 ${yMin} ${WIDTH + 2} ${totalHeight}`}
        aria-label={`${result.noteCount} recognized notes on ${systems.length} staff ${systems.length === 1 ? "system" : "systems"}, ${result.keyName}, ${result.timeSig}`}>
        {systems.map((sys, s) => {
          const off = s * (BAND + GAP);
          const ys = sys.headYs.map(yFor);
          return (
            <g key={s}>
              {lineYs.map((y) => (
                <line key={y} className="omr-staff-line" x1="0" y1={off + y} x2={WIDTH} y2={off + y} strokeWidth="0.09" />
              ))}
              {sys.headXs.map((fx, i) => {
                const cx = fx * WIDTH;
                const cy = off + ys[i];
                const down = sys.headYs[i] >= 2; // on or above the middle line: stem down
                const stemX = cx + (down ? NOTE_RX * 0.85 : -NOTE_RX * 0.85);
                return (
                  <g key={i}>
                    {sys.wholeFlags[i] ? null : (
                      <line className="omr-stem" x1={stemX} y1={cy}
                        x2={stemX} y2={down ? cy + STEM : cy - STEM} strokeWidth="0.13" />
                    )}
                    <ellipse className="omr-notehead" cx={cx} cy={cy} rx={NOTE_RX} ry={NOTE_RY}
                      transform={`rotate(-18 ${cx} ${cy})`} />
                  </g>
                );
              })}
              {playhead !== null && playhead.system === s ? (
                <line className="omr-playhead" x1={playhead.x * WIDTH} y1={off + yMin + 0.2}
                  x2={playhead.x * WIDTH} y2={off + yMax - 0.2} strokeWidth="0.14" />
              ) : null}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export default function ConvertTool({ strings: t, primaryDownload = "midi", capability = "smt-convert" }: { strings: UiStrings; primaryDownload?: "midi" | "musicxml"; capability?: "smt-convert" | "smt-play" }) {
  const [fileState, setFileState] = useState<FileState | null>(null);
  const [phase, setPhase] = useState<"idle" | "working" | "done" | "error">("idle");
  const [stage, setStage] = useState<Stage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [decodeFailed, setDecodeFailed] = useState(false);
  // How many recognitions in a row have failed. From the second failure the
  // bare error loop becomes a calm guidance panel with concrete tips, and the
  // automatic low-memory redecode stops: the spinner must not keep cycling on
  // a file the engine cannot read.
  const [failStreak, setFailStreak] = useState(0);
  const [limitHit, setLimitHit] = useState(false);
  // Which upgrade prompt is on screen: the pages/month, batch or library limit.
  const [prompt, setPrompt] = useState<"pages" | "batch" | "library" | null>(null);
  const [batch, setBatch] = useState<FileState[]>([]); // a paid visitor's queue, up to 10 files
  const [extras, setExtras] = useState<{ name: string; res: OmrResult; mUrl: string; xUrl: string }[]>([]);
  const [batchNote, setBatchNote] = useState<string | null>(null);
  const [libraryState, setLibraryState] = useState<"idle" | "saving" | "saved" | "failed">("idle");
  const [quota, setQuota] = useState<Quota | null>(null);
  const [result, setResult] = useState<OmrResult | null>(null);
  const [midiUrl, setMidiUrl] = useState<string | null>(null);
  const [xmlUrl, setXmlUrl] = useState<string | null>(null);
  const [shortMidiUrl, setShortMidiUrl] = useState<string | null>(null);
  const [shortNoteCount, setShortNoteCount] = useState(0);
  const [playing, setPlaying] = useState(false);
  // The notes table's per-row Play: which row is initializing its audio engine
  // ("loading") or sounding ("playing"), so the first click answers visibly
  // instead of reading as dead (patrol chg_ux_9695b103ed666f63). Duplicate
  // clicks on the loading row are ignored; a click on the sounding row stops it.
  const [noteState, setNoteState] = useState<{ index: number; phase: "loading" | "playing" } | null>(null);
  // The main Play press while AudioContext.resume() is pending.
  const [playLoading, setPlayLoading] = useState(false);
  // The row whose engine initialization is in flight, readable inside async
  // continuations without waiting for a render.
  const noteLoadRef = useRef<number | null>(null);
  // Start of a tap on note-table text. A short lift previews even when the
  // browser never synthesizes a click on a table cell.
  const noteTapRef = useRef<{ pointerId: number; x: number; y: number } | null>(null);
  const [position, setPosition] = useState(0); // seconds
  // A Play or Download press with nothing to give yet answers with this short
  // status line, never with a silent no-op.
  const [pressNote, setPressNote] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  // The play tool answers an audio upload by playing the file itself: audio is
  // not printed music, so no recognition runs and no metered page is spent.
  const [passAudio, setPassAudio] = useState<{ url: string; name: string } | null>(null);

  const inputRef = useRef<HTMLInputElement | null>(null);
  // The visible file picker inside the drop zone: a Play press with nothing
  // recorded lands the visitor's eye here.
  const chooseRef = useRef<HTMLButtonElement | null>(null);
  const shortPreviewRef = useRef<HTMLDivElement | null>(null);
  const shortHearTimer = useRef<number | null>(null);
  // The tool's own pages-limit card: the scroll must land on the offer the
  // refusal just raised, never on the last upgrade link on the page (a footer
  // or export-card link sits screens away and would scroll the card out of
  // view with the visitor still looking at it).
  const pagesOfferRef = useRef<HTMLDivElement | null>(null);
  // The pages-limit card waits: a refused conversion still delivers the page
  // first, so the card renders only once that result is on screen and the
  // visitor has had it in reach (patrol chg_ux_920193553f50e665) — never as
  // an instant overlay on top of a result they have not seen.
  const [offerShown, setOfferShown] = useState(false);
  const OFFER_REVEAL_MS = 8000;
  // Only an explicit interaction reveal (a download or play press at the
  // point of intent) brings the card to the visitor; the timed reveal after a
  // conversion never scrolls — the visitor stays on the result they are
  // previewing, and the card sits quietly right below it.
  const offerScrollPending = useRef(false);
  const scrollOfferIntoView = useCallback(() => {
    if (pagesOfferRef.current) {
      pagesOfferRef.current.scrollIntoView({ block: "center", behavior: "smooth" });
      return;
    }
    const links = document.querySelectorAll('a[href*="/api/pay/checkout?plan=pro"]');
    links[links.length - 1]?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, []);
  // An upgrade prompt (a limit just hit) is brought to where the visitor is
  // looking on a phone, where the result's own card can sit below the fold.
  useEffect(() => {
    // Scroll only when the meter itself refused a free page and an explicit
    // press asked for the card. A quiet offer under a real result, and a
    // batch or library prompt, stay put.
    if (prompt !== "pages" || !limitHit || !offerShown || !offerScrollPending.current) return;
    offerScrollPending.current = false;
    const timer = window.setTimeout(scrollOfferIntoView, 150);
    return () => window.clearTimeout(timer);
  }, [prompt, limitHit, offerShown, scrollOfferIntoView]);
  // The card is revealed only after the result it was refused beside has been
  // on screen: the visitor sees, plays and downloads the page they just got
  // first. A download or play press (the point of intent) reveals it at once;
  // otherwise it waits briefly and never replaces the result.
  useEffect(() => {
    if (prompt !== "pages" || !limitHit) return;
    if (phase !== "done" || !result) return;
    const timer = window.setTimeout(() => setOfferShown(true), OFFER_REVEAL_MS);
    return () => window.clearTimeout(timer);
  }, [prompt, limitHit, phase, result]);
  // Bring the short hear-or-download into view as soon as the page is ready,
  // before the pages card appears. Do not scroll the paywall itself.
  useEffect(() => {
    if (phase !== "done" || !result) return;
    shortPreviewRef.current?.scrollIntoView({ block: "nearest" });
  }, [phase, result]);
  const primaryRef = useRef<HTMLButtonElement | null>(null);
  const audioRef = useRef<{ ctx: AudioContext; stop: () => void; length: number } | null>(null);
  // One generation per playback run. A press that lands while an earlier
  // run is still waiting on AudioContext.resume() invalidates it.
  const playGen = useRef(0);
  const rafRef = useRef<number | null>(null);
  const urlsRef = useRef<string[]>([]);

  useEffect(() => {
    fetch("/api/quota")
      .then((r) => (r.ok ? r.json() : null))
      .then((q) => {
        setQuota(q);
        // The converter stays usable on first paint. The pages upgrade card
        // appears only after a convert the meter refuses (limit_reached), and
        // never for a paid tier.
      })
      .catch(() => setQuota(null));
    return () => {
      if (shortHearTimer.current !== null) window.clearTimeout(shortHearTimer.current);
      urlsRef.current.forEach((u) => URL.revokeObjectURL(u));
    };
  }, []);

  const offer = { ...OFFER, button: t.toolUpgradeCta, terms: t.toolUpgradeTerms };

  // The export moment: one light in-page hint under the result, never a dialog. The patrol
  // (2026-12-26/27) saw the export card fire on every conversion and interrupt the flow; the
  // free allowance and the price are now stated before Convert (the tool-quota line) and the
  // upgrade path sits quietly beside the result. The limit cards stay the wall when the free
  // allowance is actually met. reportPaywallShown dedupes per page load.
  useEffect(() => {
    if (result && phase === "done" && !prompt) reportPaywallShown("export", offer.id, null, "download");
  }, [result, phase, prompt, offer.id]);

  const stopAudio = useCallback(() => {
    if (shortHearTimer.current !== null) {
      window.clearTimeout(shortHearTimer.current);
      shortHearTimer.current = null;
    }
    // Cancel any play() still waiting on an AudioContext.resume(): its
    // generation is stale and it must close its context without scheduling.
    playGen.current += 1;
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    audioRef.current?.stop();
    audioRef.current = null;
    setPlaying(false);
    // A stop from anywhere (pause, seek, reset, a newer row) must also clear
    // the loading/spinner states, or a cancelled press would spin forever.
    noteLoadRef.current = null;
    setNoteState(null);
    setPlayLoading(false);
  }, []);

  const onStage = useCallback((s: Stage) => setStage(s), []);

  const reset = useCallback(() => {
    stopAudio();
    setFileState(null);
    setResult(null);
    setMidiUrl(null);
    setXmlUrl(null);
    setShortMidiUrl(null);
    setShortNoteCount(0);
    setError(null);
    setLimitHit(false);
    setPrompt(null);
    setOfferShown(false);
    setBatch([]);
    setExtras([]);
    setBatchNote(null);
    setLibraryState("idle");
    setDecodeFailed(false);
    setFailStreak(0);
    setPressNote(null);
    setPhase("idle");
    setStage(null);
    setPosition(0);
    setPassAudio(null);
    if (inputRef.current) inputRef.current.value = "";
  }, [stopAudio]);

  const pro = Boolean(quota && quota.tier !== "free");

  const pickFile = (file: File | null | undefined) => {
    if (!file) return;
    stopAudio();
    setResult(null);
    setShortMidiUrl(null);
    setShortNoteCount(0);
    setError(null);
    setLimitHit(false);
    setPrompt(null);
    setOfferShown(false);
    setPressNote(null);
    setExtras([]);
    setBatchNote(null);
    setLibraryState("idle");
    setDecodeFailed(false);
    setFailStreak(0);
    setPhase("idle");
    setPosition(0);
    setPassAudio(null);
    setFileState({ file, name: file.name });
    setBatch([{ file, name: file.name }]);
  };

  // Several files at once: the free plan takes 1 per batch, a paid plan up to 10.
  const pickFiles = (list: FileList | File[] | null | null | undefined) => {
    const files = Array.from(list ?? []).filter((f) => f && f.size > 0);
    if (files.length <= 1) { pickFile(files[0]); return; }
    if (!pro) {
      pickFile(files[0]);
      setPrompt("batch");
      return;
    }
    const kept = files.slice(0, BATCH_MAX);
    pickFile(kept[0]);
    setBatch(kept.map((file) => ({ file, name: file.name })));
    if (files.length > BATCH_MAX) setBatchNote(formatMessage(t.toolBatchMax, { n: BATCH_MAX }));
  };

  const play = useCallback(async (startAt: number) => {
    const res = result;
    if (!res) return;
    const AudioCtor: typeof AudioContext | undefined =
      window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) {
      // Never a silent no-op: tell the visitor this browser cannot synthesize
      // audio instead of leaving Play looking dead.
      console.warn("[convert-tool] Web Audio unavailable; audio preview cannot play in this browser");
      setPressNote(t.toolPlayNoAudio);
      return;
    }
    const gen = ++playGen.current;
    setPlayLoading(true);
    const ctx = new AudioCtor();
    // Autoplay policy: a context Chrome or Safari hands back suspended has
    // ctx.currentTime frozen at 0, so every note scheduled against it fires at
    // the same instant or never — the silent first Play click. Resume inside
    // the click and wait for it before scheduling anything.
    if (ctx.state === "suspended") {
      try {
        await ctx.resume();
      } catch (err) {
        console.warn("[convert-tool] AudioContext.resume() rejected", err);
      }
    }
    if (gen !== playGen.current || ctx.state === "closed") {
      void ctx.close();
      setPlayLoading(false);
      return;
    }
    if (ctx.state === "suspended") {
      console.warn("[convert-tool] AudioContext still suspended after resume; playback may not start");
    }
    const tempo = 100;
    const beat = 60 / tempo;
    // Musical time: each note sounds at its own beat offset from the note's
    // data — exactly the timeline the MIDI export writes — not its pixel x.
    const length = musicalLength(res);
    const t0 = ctx.currentTime + 0.05;
    const start = Math.max(0, startAt);
    const startBeat = start / beat;
    const oscs: OscillatorNode[] = [];
    for (const note of res.notes) {
      if (note.beat + note.duration <= startBeat) continue;
      const when = t0 + (note.beat - startBeat) * beat;
      if (when < ctx.currentTime) continue;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.value = 440 * Math.pow(2, (note.midi - 69) / 12);
      gain.gain.setValueAtTime(0.0001, when);
      gain.gain.exponentialRampToValueAtTime(0.2, when + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, when + note.duration * beat * 0.9);
      osc.connect(gain).connect(ctx.destination);
      osc.start(when);
      osc.stop(when + note.duration * beat);
      oscs.push(osc);
    }
    const stop = () => { for (const o of oscs) { try { o.stop(); } catch { /* already stopped */ } } void ctx.close(); };
    audioRef.current = { ctx, stop, length };
    setPlaying(true);
    // The Play button's loading spinner ends the moment sound actually starts.
    setPlayLoading(false);
    const tick = () => {
      const elapsed = Math.max(0, ctx.currentTime - t0) + start;
      if (elapsed >= length) {
        stopAudio();
        setPosition(0);
        return;
      }
      setPosition(elapsed);
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  }, [result, stopAudio, t]);

  const togglePlay = () => {
    if (playing) {
      stopAudio();
      return;
    }
    if (!result) {
      // Never a silent no-op: a press with nothing recorded either reopens
      // the pages upgrade the meter just refused, or points at the picker.
      if (limitHit) {
        setPrompt("pages");
        setOfferShown(true);
        scrollOfferIntoView();
      } else {
        setPressNote(t.toolPlayStartIdle);
        chooseRef.current?.focus();
      }
      return;
    }
    setPressNote(null);
    void play(position);
  };

  // Hear only the opening of the page. The full Play control below still
  // plays the whole result; this one stops when the short excerpt ends.
  const hearShort = () => {
    if (!result) return;
    setPressNote(null);
    const notes = previewNotes(result);
    const endBeat = notes.length ? Math.max(...notes.map((note) => note.beat + note.duration)) : 2;
    const ms = Math.min(8000, Math.max(1200, Math.round(endBeat * 600)));
    stopAudio();
    void play(0);
    const gen = playGen.current;
    shortHearTimer.current = window.setTimeout(() => {
      shortHearTimer.current = null;
      if (playGen.current === gen) stopAudio();
    }, ms);
  };

  // A download with no result behind it must not be a dead "#" click: it
  // opens the pages upgrade explanation instead. With a real URL the download
  // proceeds as today — an obtained result stays fully downloadable.
  const downloadGuard = (url: string | null) => (e: ReactMouseEvent<HTMLAnchorElement>) => {
    if (url) {
      // A real file download is a browser save, which looks like a dead click
      // when nothing on the page changes. Say it started, next to the buttons.
      setPressNote(t.toolDownloadStarted);
      // At the point of intent with the result on screen: if the limit was
      // just hit, the pages card may now show (below the result, never on it).
      if (limitHit) setOfferShown(true);
      return;
    }
    e.preventDefault();
    setLimitHit(true);
    setPrompt("pages");
    setOfferShown(true);
    setPressNote(t.toolDownloadNeedsPages);
    scrollOfferIntoView();
  };

  // One row of the notes table (index `index`). The first click answers
  // visibly: it starts the audio engine right here in the click and keeps the
  // row's button in a loading state while AudioContext.resume() is pending
  // (patrol chg_ux_9695b103ed666f63: the silent first Play read as a dead
  // click). Duplicate clicks on the loading row are ignored instead of
  // re-triggering; a click on the sounding row stops the blip (P9).
  const previewNote = async (midi: number, index: number) => {
    if (noteLoadRef.current === index) return;
    if (noteState && noteState.index === index) {
      stopAudio();
      return;
    }
    stopAudio();
    const AudioCtor: typeof AudioContext | undefined =
      window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) {
      // Never a silent no-op: the note-check row looks clickable, so say why
      // nothing sounded.
      noteLoadRef.current = null;
      console.warn("[convert-tool] Web Audio unavailable; note preview cannot play in this browser");
      setPressNote(t.toolPlayNoAudio);
      setNoteState(null);
      return;
    }
    noteLoadRef.current = index;
    setNoteState({ index, phase: "loading" });
    const gen = ++playGen.current;
    const ctx = new AudioCtor();
    // Same autoplay rule as play(): resume inside the click before reading
    // currentTime, or a suspended context schedules the blip in the past.
    if (ctx.state === "suspended") {
      try {
        await ctx.resume();
      } catch (err) {
        console.warn("[convert-tool] AudioContext.resume() rejected", err);
      }
    }
    if (gen !== playGen.current || ctx.state === "closed") {
      void ctx.close();
      // A newer row owns the audio now (stopAudio already cleared the shared
      // state); only drop this row's loading state when nothing took over.
      if (noteLoadRef.current === index) noteLoadRef.current = null;
      setNoteState((cur) => (cur && cur.index === index && cur.phase === "loading" ? null : cur));
      return;
    }
    noteLoadRef.current = null;
    setNoteState({ index, phase: "playing" });
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const when = ctx.currentTime + 0.02;
    osc.type = "triangle";
    osc.frequency.value = 440 * Math.pow(2, (midi - 69) / 12);
    gain.gain.setValueAtTime(0.0001, when);
    gain.gain.exponentialRampToValueAtTime(0.22, when + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + 0.45);
    osc.connect(gain).connect(ctx.destination);
    osc.start(when);
    osc.stop(when + 0.5);
    const stop = () => { try { osc.stop(); } catch { /* already stopped */ } void ctx.close(); };
    audioRef.current = { ctx, stop, length: 0.5 };
    window.setTimeout(() => { if (audioRef.current?.ctx === ctx) stopAudio(); }, 520);
  };

  // Every cell of a note row is the same preview control. Mobile taps on the
  // cell text often never become a click (text selection, or a scroll parent),
  // so a short pointer-up with almost no movement calls previewNote too.
  const onNotePointerDown = (event: ReactPointerEvent<HTMLTableCellElement>) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    noteTapRef.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY };
  };
  const onNotePointerCancel = () => {
    noteTapRef.current = null;
  };
  const noteCellProps = (midi: number, index: number) => ({
    className: "note-check-cell",
    onPointerDown: onNotePointerDown,
    onPointerCancel: onNotePointerCancel,
    onPointerUp: (event: ReactPointerEvent<HTMLTableCellElement>) => {
      const start = noteTapRef.current;
      noteTapRef.current = null;
      if (!start || start.pointerId !== event.pointerId) return;
      if (Math.abs(event.clientX - start.x) > 18 || Math.abs(event.clientY - start.y) > 18) return;
      event.stopPropagation();
      void previewNote(midi, index);
    },
    onClick: (event: ReactMouseEvent<HTMLTableCellElement>) => {
      event.stopPropagation();
      void previewNote(midi, index);
    },
  });

  const seekTo = (fraction: number) => {
    const res = result;
    if (!res) return;
    const length = musicalLength(res);
    const next = Math.max(0, Math.min(length * 0.999, fraction * length));
    const wasPlaying = playing;
    stopAudio();
    setPosition(next);
    if (wasPlaying) setTimeout(() => void play(next), 0);
  };

  // One page in, MIDI + MusicXML out. An unreadable file or a page with no
  // readable staff is an error state, never a result. Resolves null when the
  // page could not be converted.
  const convertOne = async (target: FileState): Promise<{ res: OmrResult; mUrl: string; xUrl: string; shortUrl: string | null; shortCount: number } | null> => {
    try {
      // Read the page first: an unreadable file never costs a free page.
      // A failure that is not an unreadable file or a page without staff
      // (memory pressure on a large phone photo) gets one automatic second
      // attempt at a smaller decode width before the visitor sees an error.
      let res: OmrResult;
      try {
        const canvas = await decodeSource(target.file, onStage);
        setStage("notes");
        res = recognize(canvas, onStage);
      } catch (e) {
        // A retry cannot fix an unreadable file or a page with no staff.
        if (e instanceof OmrError && (e.kind === "decode" || e.kind === "no_staff")) throw e;
        // The automatic smaller-decode second attempt runs once per file and
        // never after two failures: from there the guidance panel leads and the
        // spinner must not keep cycling on a page the engine cannot read.
        if (failStreak >= 2) throw e;
        const canvas = await decodeSource(target.file, onStage, { maxWidth: RETRY_IMAGE_WIDTH });
        setStage("notes");
        res = recognize(canvas, onStage);
      }
      // A page with no notes is still a result: the visitor sees the staff, the
      // downloads and the retry, instead of a run that ends with nothing.
      // Meter the free pages once the page has actually been read: a paid
      // buyer's POST /api/quota succeeds because their limit is higher.
      let spent: { ok?: boolean; pages_used?: number; pages_remaining?: number; limit_reached?: boolean; pages_limit?: number; allowed?: boolean } | null = null;
      try {
        // One stable id per logical job (per metered page): the server derives
        // its production-measurement row from it, so a replay of the same job
        // settles the same row instead of a second one. The sample page is the
        // demo, never a measured conversion.
        const jobId = `job-${crypto.randomUUID()}`;
        const spend = await fetch("/api/quota", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ pages: 1, job_id: jobId, ...(target.name === "sample-page.png" ? { sample: true } : {}) }),
        });
        spent = await spend.json().catch(() => null);
        // Only a real metered refusal (402 quota_exhausted) stops the page.
        // A 401 (signed-out visitor; metering stays local), a 400, a 429 or a
        // 500 is not a paywall: the visitor keeps the result they just got.
        const refused =
          (spend.status === 402 || spend.status === 403) &&
          ((spent?.limit_reached === true && spent.ok !== true) || spent?.allowed === false);
        if (refused) {
          const q = await fetch("/api/quota").then((r) => (r.ok ? r.json() : null)).catch(() => null);
          if (q) setQuota(q);
          // Keep the result. The pages offer is the inline card under it, never
          // a dialog, checkout, or a prompt that replaces the result.
          setLimitHit(true);
          setPrompt("pages");
        }
      } catch {
        spent = null; // metering is best-effort
      }
      if (quota && spent && typeof spent.pages_remaining === "number") {
        setQuota({ ...quota, ...spent } as Quota);
      }
      const midi = writeMidi(res, 100);
      const xml = writeMusicXml(res, 100);
      const midiBlob = new Blob([midi as unknown as BlobPart], { type: "audio/midi" });
      const xmlBlob = new Blob([xml], { type: "application/vnd.recordare.musicxml+xml;charset=UTF-8" });
      const mUrl = URL.createObjectURL(midiBlob);
      const xUrl = URL.createObjectURL(xmlBlob);
      urlsRef.current.push(mUrl, xUrl);
      let shortUrl: string | null = null;
      let shortCount = 0;
      try {
        const excerpt = excerptMidi(res);
        if (excerpt) {
          shortUrl = URL.createObjectURL(new Blob([excerpt.bytes as unknown as BlobPart], { type: "audio/midi" }));
          shortCount = excerpt.count;
          urlsRef.current.push(shortUrl);
        }
      } catch {
        shortUrl = null;
        shortCount = 0;
      }
      setMidiUrl(mUrl);
      setXmlUrl(xUrl);
      setShortMidiUrl(shortUrl);
      setShortNoteCount(shortCount);
      setResult(res);
      // A conversion that landed resets the streak: the next failure starts a
      // fresh run of attempts before the guidance panel takes over.
      setFailStreak(0);
      setPhase("done");
      setPosition(0);
      return { res, mUrl, xUrl, shortUrl, shortCount };
    } catch (e) {
      const failedDecode = e instanceof OmrError && e.kind === "decode";
      // Count the failure: two in a row switch the error loop to the guidance
      // panel instead of another spin of the same message.
      setFailStreak((s) => s + 1);
      setError(messageFor(e, target.file, t));
      setDecodeFailed(failedDecode);
      // An unreadable file or a page with no readable staff is not a result.
      // Stay in the error state so the visitor sees why and can retry.
      setResult(null);
      setMidiUrl(null);
      setXmlUrl(null);
      setShortMidiUrl(null);
      setShortNoteCount(0);
      setPhase("error");
      setPosition(0);
      return null;
    }
  };

  // The queue: the sample, the picked batch, or the one picked file. A paid
  // visitor's batch converts in turn; a limit or a bad page stops the rest.
  const convert = async (source?: FileState | null) => {
    // Never return because a previous render still had working true. A second
    // press reconverts the same file and refreshes the result.
    const queue = source ? [source] : batch.length ? batch : fileState ? [fileState] : [];
    if (!queue.length) return;
    // The play tool answers an audio file honestly: it is not printed music,
    // so there are no notes to recognize — the file itself plays below.
    if (capability === "smt-play" && queue.length === 1 && isAudioFile(queue[0])) {
      stopAudio();
      const url = URL.createObjectURL(queue[0].file);
      urlsRef.current.push(url);
      setResult(null);
      setMidiUrl(null);
      setXmlUrl(null);
      setShortMidiUrl(null);
      setShortNoteCount(0);
      setError(null);
      setPrompt(null);
      setLibraryState("idle");
      setPhase("done");
      setPassAudio({ url, name: queue[0].name });
      return;
    }
    setPhase("working");
    setError(null);
    setLimitHit(false);
    setPrompt(null);
    setOfferShown(false);
    setLibraryState("idle");
    stopAudio();
    setExtras([]);
    const done: { name: string; res: OmrResult; mUrl: string; xUrl: string; shortUrl: string | null; shortCount: number }[] = [];
    for (const target of queue) {
      const one = await convertOne(target);
      if (!one) break;
      done.push({ name: target.name, ...one });
    }
    if (done.length) {
      const [first, ...rest] = done;
      setMidiUrl(first.mUrl);
      setXmlUrl(first.xUrl);
      setShortMidiUrl(first.shortUrl);
      setShortNoteCount(first.shortCount);
      setResult(first.res);
      setPhase("done");
      setExtras(rest);
      const left = queue.length - done.length;
      if (left > 0) setBatchNote(formatMessage(t.toolBatchSkipped, { n: left }));
    }
    // A failed decode already set the typed error and cleared the result.
    // Do not replace that with a blank recognized page or the generic string.
  };

  // The library is a Pro entitlement: a free visitor who taps Save gets the prompt.
  const saveToLibrary = async () => {
    if (libraryState === "saving") return;
    if (!pro || !result || !midiUrl || !xmlUrl) {
      setPrompt("library");
      return;
    }
    setLibraryState("saving");
    try {
      const base = (fileState?.name ?? "score").replace(/\.[^.]+$/, "");
      const toB64 = async (url: string) => {
        const buf = await fetch(url).then((r) => r.arrayBuffer());
        let bin = "";
        for (const b of new Uint8Array(buf)) bin += String.fromCharCode(b);
        return btoa(bin);
      };
      const sends = [
        { filename: `${base}.mid`, mime_type: "audio/midi", content_b64: await toB64(midiUrl) },
        { filename: `${base}.musicxml`, mime_type: "application/vnd.recordare.musicxml+xml", content_b64: await toB64(xmlUrl) },
      ];
      let ok = 0;
      for (const body of sends) {
        const r = await fetch("/api/library/save", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
        if (r.ok) ok += 1;
        else if (r.status === 401 || r.status === 402) { setLibraryState("idle"); setPrompt("library"); return; }
      }
      setLibraryState(ok ? "saved" : "failed");
    } catch {
      setLibraryState("failed");
    }
  };

  // The sample page is prefetched on mount so clicking it starts the
  // conversion at once, with no network fetch in the click path.
  const sampleRef = useRef<File | null>(null);
  useEffect(() => {
    let alive = true;
    fetch("/examples/sample-page.png")
      .then((r) => r.blob())
      .then((b) => { if (alive) sampleRef.current = new File([b], "sample-page.png", { type: "image/png" }); })
      .catch(() => {});
    return () => { alive = false; };
  }, []);

  const startSample = (file: File) => {
    sampleRef.current = file;
    // Set the file and the working phase in this click, before recognize.
    setFileState({ file, name: file.name });
    setBatch([]);
    setBatchNote(null);
    setPhase("working");
    setError(null);
    setPrompt(null);
    setLimitHit(false);
    void convert({ file, name: file.name });
  };

  const loadSample = () => {
    const cached = sampleRef.current;
    if (cached && cached.size > 0) {
      startSample(cached);
      return;
    }
    // Prefetch empty: fetch again in the click handler, then convert.
    // Phase goes to working immediately so the click is never a no-op.
    setPhase("working");
    setError(null);
    setPrompt(null);
    fetch("/examples/sample-page.png")
      .then((r) => {
        if (!r.ok) throw new Error("sample");
        return r.blob();
      })
      .then((b) => {
        if (!b || b.size < 32) throw new Error("sample");
        startSample(new File([b], "sample-page.png", { type: "image/png" }));
      })
      .catch(() => {
        setPhase("error");
        setError(t.toolErrorGeneric);
      });
  };

  const ready = Boolean(fileState);
  const readable = Boolean(fileState && fileState.file.size > 0);
  const startIdle = capability === "smt-play" ? t.toolPlayStartIdle : t.toolStartIdle;
  const startReady = capability === "smt-play" ? t.toolPlayStartReady : t.toolStartReady;
  const working = phase === "working";
  // From the second failure the error loop becomes a calm guidance panel:
  // the same typed error stays, but the advice replaces the bare alert so a
  // visitor is never left retrying a page the engine cannot read.
  const showGuidance = failStreak >= 2 && Boolean(error);
  const stageLabel = stage ? { load: t.toolStageLoad, scan: t.toolStageScan, notes: t.toolStageNotes, render: t.toolStageRender }[stage] : null;
  // ONE timeline: the playhead, the seek slider and the time label are all
  // functions of the same `position` seconds and the same musicalLength — the
  // length play()'s tick stops at — so they finish together exactly when
  // playback stops. The beats the MIDI export writes run through the staff
  // systems in order (system 1's notes, then system 2's, …), so the playhead
  // walks the drawn systems in that same order: within a system it
  // interpolates that system's beat→headX pairs, sweeps the lead-in before
  // its first note and the tail after its last one, then moves to the next.
  const trackLength = result ? musicalLength(result) : 0;
  const playhead = (() => {
    if (!result || !playing || position <= 0 || trackLength <= 0) return null;
    const systems = result.draw.systems;
    if (!systems.length) return null;
    const beatNow = position / (60 / 100);
    const trackBeats = trackLength / (60 / 100);
    for (let s = 0; s < systems.length; s++) {
      const xs = systems[s].headXs;
      if (!xs.length) continue;
      const sysNotes = result.notes.filter((n) => n.staff === s).slice(0, xs.length);
      if (!sysNotes.length) continue;
      // This system plays until the next system's first note sounds; the
      // last one plays until the track's musical length.
      const nextNotes = s + 1 < systems.length ? result.notes.filter((n) => n.staff === s + 1) : [];
      const endBeat = nextNotes.length ? nextNotes[0].beat : trackBeats;
      if (beatNow >= endBeat) continue;
      return { system: s, x: Math.max(0, Math.min(1, headXFor(xs, sysNotes, beatNow, endBeat))) };
    }
    // Past every system's notes (a rest-only ending): park at the last end.
    const s = systems.length - 1;
    const xs = systems[s].headXs;
    return xs.length ? { system: s, x: xs[xs.length - 1] } : null;
  })();

  return (
    <div className="tool-card ss-tool" id="convert" data-tool={phase} data-state={phase === "done" ? "success" : phase} data-capability={capability} data-operation={capability === "smt-play" ? "play" : "convert"}>
      <div className="tool-input">
        <label
          htmlFor="smt-file"
          className={`tool-choose-label drop-zone${dragOver ? " drop-zone-over" : ""}${fileState ? " drop-zone-has-file" : ""}`}
          onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
          onDragLeave={(e) => {
            const next = e.relatedTarget;
            if (next instanceof Node && e.currentTarget.contains(next)) return;
            setDragOver(false);
          }}
          onDrop={(e) => { e.preventDefault(); setDragOver(false); pickFiles(e.dataTransfer.files); }}
          onClick={(e) => {
            const input = inputRef.current;
            if (!input || e.target === input || (e.target instanceof Node && input.contains(e.target))) return;
            if (e.target instanceof Element && e.target.closest("button")) return;
            e.preventDefault();
            input.click();
          }}
        >
          <input
            ref={inputRef}
            id="smt-file"
            className="drop-zone-file"
            aria-label={t.toolChooseLabel}
            type="file"
            multiple
            data-tool-input="f"
            accept={capability === "smt-play" ? "image/*,application/pdf,.heic,.heif,.tif,.tiff,.bmp,audio/*,.mp3,.wav,.m4a,.ogg,.flac" : "image/*,application/pdf,.heic,.heif,.tif,.tiff,.bmp"}
            onChange={(e) => pickFiles(e.target.files)}
            onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
            onDrop={(e) => { e.preventDefault(); e.stopPropagation(); setDragOver(false); pickFiles(e.dataTransfer.files); }}
          />
          <span className="drop-zone-face">
            <span className="tool-choose-title">{t.toolChooseLabel}</span>
            <svg className="drop-icon" viewBox="0 0 24 24" width="34" height="34" aria-hidden="true" focusable="false">
              <path d="M12 3v11m0 0l-4-4m4 4l4-4M4 17v2a2 2 0 002 2h12a2 2 0 002-2v-2" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <span className="drop-word">{fileState ? `${t.toolFileName}: ${fileState.name}` : t.toolFormats}</span>
          </span>
          {/* The zone and its text are the file input. This button sits above
              that input, so it must open the picker itself and not let the
              label open a second dialog that cancels the first. */}
          <button ref={chooseRef} type="button" className="btn-ghost drop-zone-choose" onClick={(e) => { e.preventDefault(); e.stopPropagation(); inputRef.current?.click(); }}>
            {t.toolChooseButton}
          </button>
        </label>
        <div className="tool-actions">
          <button
            ref={primaryRef}
            data-tool-primary
            type="button"
            className={`btn-primary${readable ? "" : " btn-not-ready"}`}
            aria-disabled={!readable}
            aria-busy={working || undefined}
            onClick={() => {
              if (!fileState) { inputRef.current?.click(); return; }
              // A second press reconverts the same file. It never opens a
              // subscription page, checkout, dialog or paywall popup, and it
              // never returns early because a previous render had working true.
              setPhase("working");
              setPrompt(null);
              setOfferShown(false);
              void convert(fileState);
            }}
          >
            {working ? t.toolStartWorking : ready ? startReady : startIdle}
          </button>
          {phase !== "working" ? (
            <p className="tool-quota">
              {quota
                ? formatMessage(t.toolQuotaLeft, { n: Math.max(0, quota.pages_remaining), m: quota.pages_limit })
                : formatMessage(t.toolQuotaStatic, { n: FREE_PAGES })}
            </p>
          ) : null}
        </div>
        {/* The tool's public demo sits apart from the customer's own actions:
            one sample control with its verifiable output beside it. */}
        <div className="tool-demo" data-product-demo="public-sample">
          <button type="button" className="btn-ghost" onClick={loadSample} data-shipsite-sample data-demo-sample>
            {t.toolSample}
          </button>
          <p className="tool-demo-result" data-demo-result>{t.toolSampleOutput}</p>
        </div>
        {working ? (
          <div className="tool-progress" role="progressbar" aria-valuenow={stage === "render" ? 90 : stage === "notes" ? 60 : stage === "scan" ? 30 : 10} aria-valuemin={0} aria-valuemax={100}>
            <div className={`tool-progress-fill stage-${stage ?? "load"}`} />
            <p className="tool-stage" role="status">{stageLabel}</p>
          </div>
        ) : null}
        {error && prompt !== "pages" ? (
          showGuidance ? (
            <div className="tool-guidance" role="alert" data-tool-error>
              <p className="tool-guidance-title">{t.toolGuidanceTitle}</p>
              <p>{t.toolGuidanceLead}</p>
              <ul>
                <li>{t.toolGuidanceTip1}</li>
                <li>{t.toolGuidanceTip2}</li>
                <li>{t.toolGuidanceTip3}</li>
                <li>{t.toolGuidanceTip4}</li>
              </ul>
              <div className="tool-error-row">
                <button type="button" className="btn-ghost" onClick={loadSample} data-shipsite-sample>{t.toolSample}</button>
                {decodeFailed ? (
                  <button type="button" className="link-quiet" onClick={() => inputRef.current?.click()}>{t.toolChooseButton}</button>
                ) : (
                  <button type="button" className="link-quiet" onClick={() => void convert()}>{t.toolRetry}</button>
                )}
              </div>
            </div>
          ) : (
            <div className="tool-error-row" role="alert" data-tool-error>
              <p className="tool-error">{error}</p>
              <button type="button" className="btn-ghost" onClick={loadSample} data-shipsite-sample>{t.toolSample}</button>
              {decodeFailed ? (
                <button type="button" className="link-quiet" onClick={() => inputRef.current?.click()}>{t.toolChooseButton}</button>
              ) : (
                <button type="button" className="link-quiet" onClick={() => void convert()}>{t.toolRetry}</button>
              )}
            </div>
          )
        ) : null}
        {prompt === "batch" ? (
          <OfferCard
            moment="limit" where="batch"
            offer={offer}
            title={t.toolLimitBatchTitle}
            bullets={[t.toolProBulletBatch, t.toolProBulletPages, t.toolProBulletLibrary]}
            workaround={t.toolLimitBatchWorkaround}
            compare={t.toolUpgradeCompare}
            compareHref={offer.href}
          />
        ) : null}
        {prompt === "library" ? (
          <OfferCard
            moment="limit" where="library"
            offer={offer}
            title={t.toolLimitLibraryTitle}
            bullets={[t.toolProBulletLibrary, t.toolProBulletBatch, t.toolProBulletPages]}
            workaround={t.toolLimitLibraryWorkaround}
            compare={t.toolUpgradeCompare}
            compareHref={offer.href}
          />
        ) : null}
      </div>

      {result || phase === "error" || phase === "working" || phase === "done" ? (
        <div className="tool-result" data-tool-output data-state={phase === "done" ? "success" : phase === "error" ? "error" : "working"}>
          <h3 className="tool-result-heading">{passAudio ? t.toolAudioPassTitle : t.toolResultHeading}</h3>
          {result && phase === "done" ? (
            <div className="tool-short-result" data-short-preview ref={shortPreviewRef}>
              <p className="tool-playback-hint">{t.toolPlaybackHint}</p>
              <div className="tool-short-actions">
                <button type="button" className="btn-play" data-short-hear onClick={hearShort}>
                  <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><path d="M8 5l11 7-11 7z" fill="currentColor" /></svg>
                  {t.toolPlay}
                </button>
                {shortMidiUrl ? (
                  <a className="btn-ghost" href={shortMidiUrl} download="preview.mid" data-short-download onClick={() => setPressNote(t.toolDownloadStarted)}>
                    {t.toolDownloadMidi}
                  </a>
                ) : null}
                {shortNoteCount > 0 ? <span className="small-note">{formatMessage(t.toolNotesCount, { n: shortNoteCount })}</span> : null}
              </div>
            </div>
          ) : null}
          {result ? staffSvg(result, playhead) : passAudio ? null : <p className="tool-playback-hint">{stageLabel ?? t.toolStartWorking}</p>}
          {result ? (
            <p className="tool-stats">
              <strong>{formatMessage(t.toolNotesCount, { n: result.noteCount })}</strong>
              {" · "}
              <span>{t.toolKey}: {result.keyName}</span>
              {" · "}
              <span>{t.toolTime}: {result.timeSig}</span>
            </p>
          ) : null}
          {passAudio ? (
            <div className="tool-passaudio">
              <p className="tool-playback-hint">{t.toolAudioPassLine}</p>
              <audio controls src={passAudio.url} className="tool-audio" data-tool-audio />
            </div>
          ) : null}
          {passAudio ? null : <p className="tool-playback-hint">{t.toolPlaybackHint}</p>}
          {pressNote ? <p className="tool-playback-hint" role="status">{pressNote}</p> : null}
          {passAudio ? null : (
          <div className="tool-playback">
            <button
              type="button"
              className="btn-play"
              aria-label={playLoading ? t.toolAudioLoading : playing ? t.toolPause : t.toolPlay}
              aria-pressed={playing}
              aria-busy={playLoading || undefined}
              onClick={togglePlay}
            >
              {playLoading ? (
                <span className="tool-audio-spinner" aria-hidden="true" />
              ) : playing ? (
                <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><path d="M8 5h3v14H8zM13 5h3v14h-3z" fill="currentColor" /></svg>
              ) : (
                <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><path d="M8 5l11 7-11 7z" fill="currentColor" /></svg>
              )}
            </button>
            <input
              type="range"
              className="tool-seek"
              min={0}
              max={1000}
              value={result ? Math.round(1000 * (position / Math.max(0.001, trackLength))) : 0}
              aria-label={t.toolSeek}
              onChange={(e) => seekTo(Number(e.target.value) / 1000)}
            />
            <output className="tool-position">{formatTime(position)}</output>
          </div>
          )}
          {result && result.notes.length > 0 ? (
            <div className="note-check" role="region" aria-label={t.toolCheckHeading}>
              <h4 className="note-check-title">{t.toolCheckHeading}</h4>
              <p className="tool-playback-hint">{t.toolCheckHint}</p>
              <p className="note-check-sr" role="status">
                {noteState && result.notes[noteState.index]
                  ? `${noteState.phase === "loading" ? t.toolAudioLoading : t.toolStop} ${pitchName(result.notes[noteState.index].midi)}`
                  : ""}
              </p>
              <div className="ss-scroll">
                <table className="note-check-table">
                  <thead>
                    <tr>
                      <th>{t.toolCheckNote}</th>
                      <th>{t.toolCheckPitch}</th>
                      <th>{t.toolCheckBeat}</th>
                      <th>{t.toolCheckLength}</th>
                      <th>{t.toolPlay}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(() => {
                      return result.notes.map((note, i) => {
      const rowLoading = noteState?.index === i && noteState.phase === "loading";
      const rowPlaying = noteState?.index === i && noteState.phase === "playing";
                        const start = note.beat + 1;
                        return (
                      <tr
                        key={`${note.midi}-${note.x}-${i}`}
                        data-loading={rowLoading || undefined}
                        data-playing={rowPlaying || undefined}
                        aria-current={rowPlaying ? "true" : undefined}
                        aria-busy={rowLoading || undefined}
                        aria-label={rowLoading || rowPlaying ? `${rowLoading ? t.toolAudioLoading : t.toolStop} ${pitchName(note.midi)}` : undefined}
                        onClick={(event) => { event.stopPropagation(); void previewNote(note.midi, i); }}
                      >
                        <td {...noteCellProps(note.midi, i)}>
                          <span className="note-check-main">
                            {rowLoading ? <span className="tool-audio-spinner" aria-hidden="true" /> : null}
                            <span>{i + 1}</span>
                          </span>
                        </td>
                        <td {...noteCellProps(note.midi, i)}>
                          <span className="note-check-main">
                            <span>{pitchName(note.midi)}</span>
                            {rowLoading || rowPlaying ? <span className="note-check-now">{rowLoading ? t.toolAudioLoading : t.toolStop}</span> : null}
                          </span>
                        </td>
                        <td {...noteCellProps(note.midi, i)}>
                          <span className="note-check-main">{start.toFixed(1)}</span>
                        </td>
                        <td {...noteCellProps(note.midi, i)}>
                          <span className="note-check-main">{note.duration.toFixed(1)}</span>
                        </td>
                        <td {...noteCellProps(note.midi, i)}>
                          <button
                            type="button"
                            className="note-check-play"
                            data-loading={rowLoading || undefined}
                            data-playing={rowPlaying || undefined}
                            aria-busy={rowLoading || undefined}
                            aria-pressed={rowPlaying}
                            aria-label={`${rowLoading ? t.toolAudioLoading : rowPlaying ? t.toolStop : t.toolPlay} ${pitchName(note.midi)}`}
                            onClick={(event) => { event.stopPropagation(); void previewNote(note.midi, i); }}
                          >
                            {rowLoading ? <span className="tool-audio-spinner" aria-hidden="true" /> : rowPlaying ? t.toolStop : t.toolPlay}
                          </button>
                        </td>
                      </tr>
                        );
                      });
                    })()}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}
          {result ? (
          <div className="tool-downloads">
            {primaryDownload === "musicxml" ? (
              <>
                <a className="btn-primary" href={xmlUrl ?? "#"} download="recognized.musicxml" data-shipsite-export="musicxml" onClick={downloadGuard(xmlUrl)}>{t.toolDownloadXml}</a>
                <a className="btn-ghost" href={midiUrl ?? "#"} download="recognized.mid" data-shipsite-export="midi" onClick={downloadGuard(midiUrl)}>{t.toolDownloadMidi}</a>
              </>
            ) : (
              <>
                <a className="btn-primary" href={midiUrl ?? "#"} download="recognized.mid" data-shipsite-export="midi" onClick={downloadGuard(midiUrl)}>{t.toolDownloadMidi}</a>
                <a className="btn-ghost" href={xmlUrl ?? "#"} download="recognized.musicxml" data-shipsite-export="musicxml" onClick={downloadGuard(xmlUrl)}>{t.toolDownloadXml}</a>
              </>
            )}
            <button
              type="button"
              className="btn-ghost"
              onClick={() => void saveToLibrary()}
              disabled={libraryState === "saving"}
            >
              {libraryState === "saving" ? t.toolStartWorking : t.toolSaveLibrary}
            </button>
            <button type="button" className="link-quiet" onClick={reset}>{t.toolReset}</button>
          </div>
          ) : null}
          {libraryState === "saved" ? <p className="tool-quota" role="status">{t.toolLibrarySaved}</p> : null}
          {libraryState === "failed" ? (
            <div className="tool-error-row" role="alert">
              <p className="tool-error">{t.toolErrorGeneric}</p>
              <button type="button" className="btn-ghost" onClick={() => void saveToLibrary()}>{t.toolRetry}</button>
            </div>
          ) : null}
          {(error && !showGuidance) || (result && !result.noteCount) ? (
            <div className="tool-error-row" role="alert">
              <p className="tool-error">{error ?? t.toolErrorNoStaff}</p>
              <button type="button" className="btn-ghost" onClick={loadSample} data-shipsite-sample>{t.toolSample}</button>
              {decodeFailed ? (
                <button type="button" className="link-quiet" onClick={() => inputRef.current?.click()}>{t.toolChooseButton}</button>
              ) : (
                <button type="button" className="link-quiet" onClick={() => void convert()}>{t.toolRetry}</button>
              )}
            </div>
          ) : null}
          {/* The value just landed: one light in-page hint beside the result, never a card or
              dialog (owner patrol 2026-12-26/27: the export card fired on every conversion and
              interrupted the flow). Play and both downloads above stay live; the limit cards take
              over when the free allowance is actually met. */}
          {result && phase === "done" && !prompt ? (
            <p className="tool-upgrade" data-shipsite-paywall data-shipsite-moment="export" data-shipsite-offer={offer.id}>
              {quota
                ? formatMessage(t.toolQuotaLeft, { n: Math.max(0, quota.pages_remaining), m: quota.pages_limit })
                : t.toolFreeWorkaround}
              {" · "}
              <a
                href={offer.href}
                data-shipsite-cta
                data-shipsite-moment="export"
                data-shipsite-offer={offer.id}
                data-shipsite-checkout
                data-product={offer.tierId}
                onClick={() => {
                  reportCtaClick("export", offer.id, null);
                  reportCheckoutStarted(offer.tierId, "export", offer.id);
                }}
              >{t.toolUpgradeCta}</a>
            </p>
          ) : null}
          {batchNote ? <p className="tool-quota" role="status">{batchNote}</p> : null}
          {extras.length > 0 ? (
            <ul className="tool-extras" aria-label={t.toolResultHeading}>
              {extras.map((x) => (
                <li key={x.mUrl}>
                  <span className="tool-extras-name">{x.name}</span>
                  <span className="tool-extras-notes">{formatMessage(t.toolNotesCount, { n: x.res.noteCount })}</span>
                  <a className="link-quiet" href={x.mUrl} download="recognized.mid" data-shipsite-export="midi">{t.toolDownloadMidi}</a>
                  <a className="link-quiet" href={x.xUrl} download="recognized.musicxml" data-shipsite-export="musicxml">{t.toolDownloadXml}</a>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
      {prompt === "pages" && offerShown ? (
        <div ref={pagesOfferRef}>
          <OfferCard
            moment="limit" where="pages"
            offer={offer}
            title={formatMessage(t.toolLimitPagesTitle, { n: quota?.pages_limit ?? FREE_PAGES })}
            bullets={[t.toolProBulletBatch, t.toolProBulletPages, t.toolProBulletLibrary]}
            workaround={t.toolQuotaWorkaround}
            compare={t.toolUpgradeCompare}
            compareHref={offer.href}
          />
        </div>
      ) : null}
    </div>
  );
}

function isAudioFile(f: { file: File; name: string }): boolean {
  return f.file.type.startsWith("audio/") || /\.(mp3|wav|m4a|aac|ogg|oga|flac|mid|midi)$/i.test(f.name);
}

function pitchName(midi: number): string {
  const names = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
  const n = Math.round(midi);
  const octave = Math.floor(n / 12) - 1;
  return `${names[((n % 12) + 12) % 12]}${octave}`;
}

function formatTime(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
