"use client";

import { useEffect } from "react";
import { siteConfig } from "@/lib/site-config";
import { installShipsiteFunnel } from "@/lib/shipsite-funnel";

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
    plausible?: (name: string, opts?: { props?: Record<string, unknown> }) => void;
    clarity?: (action: string, name?: string) => void;
  }
}

/**
 * The site's event record (owner-accounts.md "Events"):
 * installs the one `track` helper on window.__shipsiteTrack, fires page_view
 * for this page load, and loads the owner's analytics platforms on the
 * production site only. Nothing here runs on a preview.
 */
export default function SiteEvents() {
  useEffect(() => {
    const production = process.env.NEXT_PUBLIC_BUILD_ENV === "production";
    const tags = (siteConfig as Record<string, unknown>).analyticsTags as
      | { ga4?: { id?: string } | null; clarity?: { id?: string } | null; gtm?: { id?: string } | null; plausible?: { src?: string } | null; cloudflare?: { token?: string } | null }
      | null
      | undefined;

    // Production only: the owner's analytics platforms, from analyticsTags.
    if (production && tags) {
      const add = (src: string) => {
        if (document.querySelector(`script[src="${src}"]`)) return;
        const s = document.createElement("script");
        s.async = true;
        s.src = src;
        document.head.appendChild(s);
      };
      if (typeof tags.ga4?.id === "string" && tags.ga4.id) {
        add(`https://www.googletagmanager.com/gtag/js?id=${tags.ga4.id}`);
        window.dataLayer ??= [];
        function gtag(...args: unknown[]) { window.dataLayer!.push(args); }
        window.gtag = gtag as typeof window.gtag;
        window.gtag!("js", new Date());
        window.gtag!("config", tags.ga4.id);
      }
      if (typeof tags.gtm?.id === "string" && tags.gtm.id) {
        window.dataLayer ??= [];
        window.dataLayer!.push(["gtm.start", new Date().getTime(), { event: "gtm.js" }]);
        add(`https://www.googletagmanager.com/gtm.js?id=${tags.gtm.id}`);
      }
      if (typeof tags.clarity?.id === "string" && tags.clarity.id) {
        add(`https://www.clarity.ms/tag/${tags.clarity.id}`);
      }
      if (typeof tags.plausible?.src === "string" && tags.plausible.src) {
        add(tags.plausible.src);
      }
      if (typeof tags.cloudflare?.token === "string" && tags.cloudflare.token) {
        add(`https://static.cloudflareinsights.com/beacon.min.js?v=${tags.cloudflare.token}`);
      }
    }

    // The one helper. Aggregate mode (runtimePrivacy.analytics = "aggregate",
    // requiresConsent = false): no sid, nothing kept in the browser, events
    // sent to the site's own Worker as they happen.
    const send = (name: string, props: Record<string, unknown> = {}) => {
      try {
        (window.__shipsiteEvents ??= []).push({ name, path: window.location.pathname, at: new Date().toISOString(), props });
      } catch { /* the record above must never break the page */ }
      if (production) {
        try { window.gtag?.("event", name, props); } catch { /* no gtag */ }
        try { window.plausible?.(name, { props }); } catch { /* no plausible */ }
        try { window.clarity?.("event", name); } catch { /* no clarity */ }
      }
      try {
        const body = JSON.stringify({ name, path: window.location.pathname, props });
        if (navigator.sendBeacon) {
          navigator.sendBeacon("/api/_site/events", new Blob([body], { type: "application/json" }));
        } else {
          fetch("/api/_site/events", { method: "POST", body, keepalive: true })
            .then((r) => r.body?.cancel())
            .catch(() => { /* offline: the event is lost, not retried */ });
        }
      } catch { /* never break the page over an event */ }
    };
    window.__shipsiteTrack = send;
    installShipsiteFunnel(send);

    // page_view, once per page load, at the moment the page is seen —
    // never on a script import or a later client navigation shadow.
    let entrance = false;
    try {
      const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
      let sameHost = false;
      try { sameHost = document.referrer ? new URL(document.referrer).host === window.location.host : false; } catch { sameHost = false; }
      entrance = !sameHost && nav?.type !== "reload";
    } catch { entrance = false; }
    send("page_view", entrance ? { entrance: true } : {});
  }, []);

  return null;
}
