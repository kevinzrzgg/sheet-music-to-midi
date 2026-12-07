"use client";

// The site's tracking beacon (platform event template): exactly one page_view
// per client-side page load to the site's own POST /api/_site/events route.
// Tracking only — nothing visible, no third-party script, so the CSP script
// allowlist is untouched (this file ships as a self-hosted /_next/static
// module and fires no inline script).
import { useEffect } from "react";

const ENDPOINT = "/api/_site/events";

export default function TrackingBeacon() {
  useEffect(() => {
    const w = window as typeof window & { __shipsitePageViewSent?: boolean };
    if (w.__shipsitePageViewSent) return;
    w.__shipsitePageViewSent = true;

    const url = new URL(window.location.href);
    // Environment follows the host: the production domain is production,
    // everything else (preview, dev) is preview. When no domain is
    // configured yet, the build environment decides. The Worker stamps the
    // stored value from its own SHIPSITE_ENVIRONMENT as well, so a preview
    // can never record a live-environment event even if a client lies.
    const configured = (process.env.NEXT_PUBLIC_SITE_URL ?? "").trim();
    let environment = "preview";
    if (configured) {
      try {
        environment = url.hostname === new URL(configured).hostname ? "production" : "preview";
      } catch {
        environment = (process.env.NEXT_PUBLIC_BUILD_ENV ?? "") === "production" ? "production" : "preview";
      }
    } else {
      environment = (process.env.NEXT_PUBLIC_BUILD_ENV ?? "") === "production" ? "production" : "preview";
    }

    // Entrance = a visitor's arrival from off-site or a fresh load, not an
    // in-site click or a reload. Aggregate privacy mode keeps nothing in the
    // browser and sends no session id (lib/site-config.json runtimePrivacy).
    const nav = (window.performance && window.performance.getEntriesByType) ? window.performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined : undefined;
    const documentReferrer = document.referrer ? new URL(document.referrer, url.origin) : null;
    const entrance = !documentReferrer || documentReferrer.hostname !== url.hostname || nav?.type === "reload";

    const w2 = window as typeof window & { __shipsiteEvents?: unknown[] };
    (w2.__shipsiteEvents ??= []).push({
      name: "page_view",
      path: url.pathname,
      at: new Date().toISOString(),
    });

    const props = { entrance, environment };
    const body = JSON.stringify({ name: "page_view", path: url.pathname, props });
    try {
      if (navigator.sendBeacon && navigator.sendBeacon(ENDPOINT, new Blob([body], { type: "application/json" }))) return;
    } catch {
      // sendBeacon refused the payload type; fall through to fetch.
    }
    // The response body is never read, so cancel it and free the request.
    fetch(ENDPOINT, { method: "POST", keepalive: true, headers: { "Content-Type": "application/json" }, body })
      .then((response) => response.body?.cancel())
      .catch(() => {});
  }, []);

  return null;
}
