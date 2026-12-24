"use client";

import { useCallback, useEffect, useState } from "react";

type State = "idle" | "busy" | "done" | "none";

// A guest buyer paid without an account, so their plan lives on the buyer
// cookie of the device they paid from. Signing in recovers it: the server
// matches the account's verified email to the buyer email the signed webhook
// recorded on the checkout — this control never grants anything by itself,
// and the grant follows the account onto any other device.
export function RestorePurchase() {
  const [state, setState] = useState<State>("idle");

  const restore = useCallback(async () => {
    setState("busy");
    try {
      const res = await fetch("/api/pay/restore", { method: "POST", credentials: "same-origin" });
      if (res.status === 401) {
        window.location.href = `/api/auth/google/start?returnTo=${encodeURIComponent("/pricing/?restored=1")}`;
        return;
      }
      const data = (await res.json().catch(() => null)) as { restored?: boolean } | null;
      setState(res.ok && data?.restored ? "done" : "none");
    } catch {
      setState("none");
    }
  }, []);

  // Coming back from sign-in: attempt the same server-side match once, then
  // drop the marker from the address bar.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("restored") === "1") {
      window.history.replaceState(null, "", "/pricing/");
      void restore();
    }
  }, [restore]);

  if (state === "done") {
    return (
      <p className="restore-line">
        Your paid plan is back on this account and works on every device you sign in from.
      </p>
    );
  }
  if (state === "none") {
    return (
      <p className="restore-line">
        No purchase found for this account. Paid as a guest with a different email? Sign in with that account and try again.
      </p>
    );
  }
  return (
    <p className="restore-line">
      Paid as a guest and switched devices?{" "}
      <button type="button" className="manage-link" data-shipsite-restore-purchase onClick={restore} disabled={state === "busy"}>
        {state === "busy" ? "Checking…" : "Restore your purchase"}
      </button>
    </p>
  );
}
