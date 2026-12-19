"use client";

// Beside the offers on the pricing page: the number of real conversions the
// tool completed in the last 7 days, read from the site's own event table
// (GET /api/public/results). Never a made-up figure: when the count cannot be
// read, or is 0 (which would read as negative social proof), the line is not
// shown until a real positive count can honestly be displayed.

import { useEffect, useState } from "react";

export function WeeklyResults() {
  const [count, setCount] = useState<number | null>(null);
  useEffect(() => {
    let alive = true;
    fetch("/api/public/results")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (alive && d && d.ok && typeof d.count === "number") setCount(d.count);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  if (count === null || count <= 0) return null;
  return (
    <p className="offer-note weekly-results">
      {count} real conversion{count === 1 ? "" : "s"} completed on this site in the last 7 days.
    </p>
  );
}
