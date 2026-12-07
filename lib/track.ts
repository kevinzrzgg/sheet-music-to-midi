// The site's one event helper (owner-accounts.md "Events"). Components call
// track(name, props) at the moment each thing happens, never on page load;
// components/SiteEvents.tsx installs the sender (window.__shipsiteTrack) once,
// on every page, beside the analytics-tag loader.

type TrackFn = (name: string, props?: Record<string, unknown>) => void;

declare global {
  interface Window {
    __shipsiteTrack?: TrackFn;
    __shipsiteEvents?: { name: string; path: string; at: string; props?: unknown }[];
    __shipsiteFunnel?: unknown;
  }
}

let attemptId = "";
function attempt(): string {
  if (!attemptId && typeof crypto !== "undefined") {
    attemptId = Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, "0")).join("");
  }
  return attemptId;
}

const TASK_EVENTS = new Set(["task_start", "task_complete", "task_error"]);

export function track(name: string, props: Record<string, string | number | boolean | undefined> = {}) {
  if (typeof window === "undefined") return;
  const fn = window.__shipsiteTrack;
  if (!fn) return;
  const extra: Record<string, unknown> = TASK_EVENTS.has(name) ? { attempt_id: attempt() } : {};
  fn(name, { ...extra, ...props });
}
