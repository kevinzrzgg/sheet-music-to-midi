"use client";

import { useEffect, useState } from "react";

type Recovery = { plan: string; label: string; exp: number; href: string };

// A return visit after an abandoned checkout sees the plan they left, once,
// until that session's real expiry. Accepting opens checkout; declining clears
// the cookie so the offer is not shown again.
export function ResumeCheckout() {
  const [offer, setOffer] = useState<Recovery | null>(null);
  const [left, setLeft] = useState("");

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("upgraded") === "1" || params.get("checkout") === "cancelled" || params.get("canceled") === "1") return;
    let cancelled = false;
    fetch("/api/pay/recovery", { credentials: "same-origin" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { offer?: Recovery | null } | null) => {
        const next = data?.offer ?? null;
        if (!cancelled && next && next.plan && next.exp > Date.now()) setOffer(next);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!offer) return;
    const tick = () => {
      const ms = offer.exp - Date.now();
      if (ms <= 0) {
        setOffer(null);
        setLeft("");
        return;
      }
      const minutes = Math.floor(ms / 60000);
      const seconds = Math.floor((ms % 60000) / 1000);
      setLeft(`${minutes}:${String(seconds).padStart(2, "0")}`);
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [offer]);

  if (!offer) return null;
  return (
    <div className="ss-container" role="region" aria-label="Unfinished checkout">
      <div className="recovery-banner">
        <p>You left checkout for {offer.label}. The hosted page is still open for {left || "a short while"}.</p>
        <a className="manage-link" href={offer.href} data-shipsite-checkout={offer.plan}>Continue to payment</a>
        <button type="button" className="offer-dismiss" onClick={() => {
          setOffer(null);
          void fetch("/api/pay/recovery", { method: "POST", credentials: "same-origin" });
        }}>Not now</button>
      </div>
    </div>
  );
}
