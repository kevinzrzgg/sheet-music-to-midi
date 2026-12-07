"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { analyzePage, buildMidi, buildMusicXml, fileImageBytes, playNotes } from "@/lib/smtm-engine";
import type { Player, SmtmResult } from "@/lib/smtm-engine";
import { formatMessage, type UiStrings } from "@/lib/ui-strings";
import { LimitCard, PaywallMoments } from "@/components/Paywall";
import type { PaywallOffer } from "@/components/Paywall";
import { track } from "@/lib/track";

const QUOTA_KEY = "smtm_q";
const FREE_PAGES = 3;
const SAMPLES = [{ value: "bach-chorale", label: "Bach chorale (public domain)", src: "/samples/bach-chorale.png" }];

function monthKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${d.getMonth() + 1}`;
}

function usedThisMonth(): number {
  try {
    const raw = window.localStorage.getItem(QUOTA_KEY);
    if (!raw) return 0;
    const q = JSON.parse(raw) as { m?: string; n?: number };
    return q.m === monthKey() ? (q.n ?? 0) : 0;
  } catch {
    return 0;
  }
}

function bumpQuota(): number {
  const n = usedThisMonth() + 1;
  try {
    window.localStorage.setItem(QUOTA_KEY, JSON.stringify({ m: monthKey(), n }));
  } catch {
    /* private mode: this session keeps its own count */
  }
  return n;
}

function fmtTime(s: number): string {
  const t = Math.max(0, Math.round(s));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
}

type State = "idle" | "working" | "success" | "error";

/** The page as the reader found it: the staves and note heads, drawn from the result, with the playhead walking. */
function ScoreSvg({ result, frac }: { result: SmtmResult; frac: number }) {
  const pad = 24;
  const rows = [...new Set(result.staves.map((s) => s.top))].sort((a, b) => a - b);
  const byTop = new Map(result.staves.map((s) => [s.top, s]));
  const height = (rows.at(-1) ?? 0) + 60;
  const staffColor = "#b9c8bd";
  return (
    <svg viewBox={`0 0 ${result.width} ${height}`} role="img"
      aria-label={`The page as read: ${result.notes.length} notes across ${result.staves.length} staves`}>
      <rect x="0" y="0" width={result.width} height={height} fill="#ffffff" />
      {rows.map((top) => {
        const st = byTop.get(top)!;
        return [0, 1, 2, 3, 4].map((i) => (
          <line key={`${top}-${i}`} x1={pad} x2={result.width - pad}
            y1={st.top + i * st.sp} y2={st.top + i * st.sp} stroke={staffColor} strokeWidth="1.4" />
        ));
      })}
      {result.notes.map((n, i) => {
        const st = result.staves[n.staff];
        const di = n.oct * 7 + "CDEFGAB".indexOf(n.step);
        const y = st.top + (38 - di) * (st.sp / 2);
        const seen = frac > 0 && i / result.notes.length <= frac;
        return (
          <ellipse key={i} cx={n.x} cy={y} rx="7" ry="5.4"
            fill={seen ? "var(--accent)" : "var(--text)"} transform={`rotate(-14 ${n.x} ${y})`}
            style={{ transition: "fill 120ms" }} />
        );
      })}
      {frac > 0 && (
        <line x1={pad + (result.width - 2 * pad) * frac} x2={pad + (result.width - 2 * pad) * frac}
          y1={Math.max(0, (rows[0] ?? 0) - 18)} y2={(rows.at(-1) ?? height) + 18}
          stroke="var(--secondary)" strokeWidth="2.5" />
      )}
    </svg>
  );
}

export default function ConverterTool({ t }: { t: UiStrings }) {
  const [fileName, setFileName] = useState<string | null>(null);
  const [sample, setSample] = useState("");
  const [state, setState] = useState<State>("idle");
  const [stage, setStage] = useState("");
  const [pct, setPct] = useState(0);
  const [result, setResult] = useState<SmtmResult | null>(null);
  const [error, setError] = useState<{ title: string; fix: string } | null>(null);
  const [playing, setPlaying] = useState(false);
  const [frac, setFrac] = useState(0);
  const [pos, setPos] = useState(0);
  const [used, setUsed] = useState(0);
  const [duration, setDuration] = useState(0);
  const fileRef = useRef<File | null>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<Player | null>(null);
  const urlsRef = useRef<{ midi: string; xml: string } | null>(null);

  useEffect(() => { setUsed(usedThisMonth()); }, []);
  useEffect(() => () => { playerRef.current?.stop(); }, []);

  const quotaLeft = Math.max(0, FREE_PAGES - used);
  const ready = Boolean(fileName) && state !== "working" && used < FREE_PAGES;

  const clearPlayer = useCallback(() => {
    playerRef.current?.stop();
    playerRef.current = null;
    setPlaying(false);
    setFrac(0);
    setPos(0);
  }, []);

  const takeFile = useCallback((file: File) => {
    fileRef.current = file;
    setFileName(file.name);
    setState("idle");
    setError(null);
    setResult(null);
    clearPlayer();
  }, [clearPlayer]);

  const loadSample = useCallback(async (value: string) => {
    setSample(value);
    if (!value) return;
    const src = SAMPLES.find((s) => s.value === value)?.src;
    if (!src) return;
    const res = await fetch(src);
    const blob = await res.blob();
    takeFile(new File([blob], "bach-chorale.png", { type: "image/png" }));
  }, [takeFile]);

  const start = useCallback(async () => {
    const file = fileRef.current;
    if (!file) {
      setError({ title: t.toolStartIdle, fix: t.toolDropNote });
      setState("error");
      return;
    }
    if (used >= FREE_PAGES || state === "working") return;
    track("task_start", result || error ? { retry: true } : {});
    clearPlayer();
    setResult(null);
    setError(null);
    setState("working");
    setStage(t.toolStageFinding);
    setPct(5);
    const timer = window.setInterval(() => setPct((p) => Math.min(92, p + 4)), 250);
    try {
      const bytes = await fileImageBytes(file);
      const r = await analyzePage(bytes, { stage: (label: string) => setStage(label) });
      setStage(t.toolStageBuilding);
      setUsed(bumpQuota());
      setPct(100);
      setResult(r);
      setState("success");
      track("task_complete", { pages: 1, notes: r.notes.length, staves: r.staves.length });
      window.setTimeout(() => resultRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }), 50);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setError(
        /staff|note head/i.test(msg)
          ? { title: t.toolErrorNoMusic, fix: t.toolErrorNoMusicFix }
          : { title: t.toolErrorRead, fix: t.toolErrorReadFix },
      );
      setState("error");
      track("task_error", { reason: /staff|note head/i.test(msg) ? "no_music_found" : "read_failed" });
    } finally {
      window.clearInterval(timer);
    }
  }, [t, used, state, clearPlayer]);

  const downloads = useMemo(() => {
    if (!result) return null;
    const midi = URL.createObjectURL(new Blob([buildMidi(result.notes) as unknown as BlobPart], { type: "audio/midi" }));
    const xml = URL.createObjectURL(new Blob([buildMusicXml(result.notes, result.key.fifths)], { type: "application/xml" }));
    urlsRef.current = { midi, xml };
    return { midi, xml };
  }, [result]);
  useEffect(() => () => {
    if (urlsRef.current) { URL.revokeObjectURL(urlsRef.current.midi); URL.revokeObjectURL(urlsRef.current.xml); }
  }, []);

  const togglePlay = useCallback(() => {
    if (!result) return;
    if (playing) { playerRef.current?.pause(); setPlaying(false); return; }
    if (!playerRef.current) {
      const ac = new AudioContext();
      const p = playNotes(result.notes, ac, (f, sec) => { setFrac(f); setPos(sec); }, () => {
        setPlaying(false);
        setFrac(0);
        setPos(0);
        // the player is spent: drop it so the next play starts a fresh one
        p.stop();
        playerRef.current = null;
      });
      playerRef.current = p;
      setDuration(p.duration);
    } else {
      playerRef.current.resume();
    }
    setPlaying(true);
  }, [result, playing]);

  const seek = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const time = Number(e.target.value);
    if (!playerRef.current) return;
    playerRef.current.seek(time);
    setPos(time);
    setFrac(time / playerRef.current.duration);
  }, []);

  const reset = useCallback(() => {
    fileRef.current = null;
    setFileName(null);
    setSample("");
    setState("idle");
    setResult(null);
    setError(null);
    clearPlayer();
  }, [clearPlayer]);

  const startLabel = !fileName ? t.toolStartIdle : used >= FREE_PAGES ? t.toolQuotaUsed : t.toolStartReady;

  return (
    <PaywallMoments>
      <div className="toolcard" data-capability="smtm-converter" data-operation="tool-spec" data-tool-output data-tool-state={state} data-state={state}>
      <label className="dropzone">
        <input
          type="file"
          accept="image/*,.pdf"
          data-tool-input="smtm-file"
          className="sr-file"
          onChange={(e) => { const f = e.target.files?.[0]; if (f) takeFile(f); }}
        />
        <strong>{fileName ?? t.toolChooseFile}</strong>
        <span className="dz-note">{fileName ?? t.toolDropHere}</span>
        <span className="dz-note">{t.toolDropNote}</span>
      </label>

      <label className="samplesel">
        <span>{t.toolSampleLink}</span>
        <select data-tool-input="sample" value={sample} onChange={(e) => void loadSample(e.target.value)}>
          <option value="">—</option>
          {SAMPLES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
        </select>
      </label>

      <button type="button" className="btn-primary" data-tool-primary
        aria-disabled={!ready} onClick={() => void start()}>
        {startLabel}
      </button>

      {state === "working" && (
        <div className="stage" role="status">
          <p>{stage}</p>
          <div className="track" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
            <div className="fill" style={{ width: `${pct}%` }} />
          </div>
        </div>
      )}

      {error && (
        <div className="errorbox" role="alert">
          <strong>{error.title}</strong>
          <p>{error.fix}</p>
        </div>
      )}

      {used >= FREE_PAGES && state !== "success" && (
        <LimitCard
          id="free-pages"
          title={t.payLimitTitle}
          offer={{
            id: "pro-intro",
            tierId: "pro",
            button: t.payOfferButton,
            terms: t.payOfferTerms,
            href: "/api/pay/checkout?plan=pro",
          } satisfies PaywallOffer}
          limit={{ free: FREE_PAGES, paid: 60, unit: t.payLimitUnit }}
          formatValue={(v) => `${v} ${t.payLimitUnit}`}
          freeLabel={formatMessage(t.toolQuotaLeft, { left: quotaLeft })}
          paidLabel={`${t.payProPlan}: 60 ${t.payLimitUnit}`}
          workaround={t.payLimitWorkaround}
        />
      )}

      {result && state === "success" && (
        <div ref={resultRef}>
          <div className="readout">
            <span className="chip">{t.toolResultKey} {result.key.name}</span>
            <span className="chip">{result.notes.length} {t.toolResultNotes}</span>
          </div>
          <div className="scorebox"><ScoreSvg result={result} frac={frac} /></div>
          <div className="transport">
            <button type="button" className="btn-play" aria-pressed={playing}
              aria-label={playing ? t.toolPause : t.toolPlay}
              onClick={togglePlay}>
              {playing ? "❚❚" : "▶"}
            </button>
            <span className="timecode">{fmtTime(pos)} / {fmtTime(duration)}</span>
            <input type="range" min={0} max={Math.max(1, Math.floor(duration))} step={1}
              value={Math.floor(pos)} aria-label={t.toolSeek} onChange={seek} />
          </div>
          <div className="downloads">
            <a href={downloads?.midi} download="score.mid" data-tool-download="midi"
              onClick={() => track("export", { format: "midi" })}>{t.toolDownloadMidi}</a>
            <a href={downloads?.xml} download="score.musicxml" data-tool-download="musicxml"
              onClick={() => track("export", { format: "musicxml" })}>{t.toolDownloadMusicXml}</a>
            <button type="button" className="quiet-link" onClick={reset}>{t.toolReset}</button>
          </div>
          <p className="privacy-line">
            {quotaLeft > 0 ? formatMessage(t.toolQuotaLeft, { left: quotaLeft }) : t.toolQuotaUsed}
          </p>
        </div>
      )}

      {state === "idle" && !result && <p className="privacy-line">{t.toolPrivacyLine}</p>}
    </div>
    </PaywallMoments>
  );
}
