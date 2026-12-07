"use client";

// The owner's analytics tags, rendered on the production build only (never on
// a preview). Reads every id from lib/site-config.json's analyticsTags at run
// time — Shipsite keeps that object current, so an id change needs no code.
// Each vendor's bootstrap is ordinary code in the effect; only the vendor's
// own loader URL is appended as a script element.

import { useEffect } from "react";
import { siteConfig } from "@/lib/site-config";

type AnalyticsTags = {
  ga4?: string;
  clarity?: string;
  gtm?: string;
  cloudflare?: string;
  plausible?: { src?: string; domain?: string };
};

function appendScript(src: string, attrs: Record<string, string> = {}) {
  const script = document.createElement("script");
  script.src = src;
  script.async = true;
  for (const [name, value] of Object.entries(attrs)) script.setAttribute(name, value);
  document.head.appendChild(script);
}

export default function AnalyticsTags() {
  const production = process.env.NEXT_PUBLIC_BUILD_ENV === "production";

  useEffect(() => {
    if (!production) return;
    const tags = (siteConfig.analyticsTags ?? {}) as AnalyticsTags;

    if (tags.ga4) {
      const w = window as unknown as { dataLayer?: unknown[]; gtag?: (...args: unknown[]) => void };
      w.dataLayer = w.dataLayer || [];
      // The official snippet pushes `arguments` — keep that exact shape.
      w.gtag = function gtag(this: unknown) {
        w.dataLayer!.push(arguments);
      };
      w.gtag("js", new Date());
      w.gtag("config", tags.ga4);
      appendScript(`https://www.googletagmanager.com/gtag/js?id=${tags.ga4}`);
    }

    if (tags.clarity) {
      const w = window as unknown as { clarity?: ((...args: unknown[]) => void) & { q?: unknown[] } };
      w.clarity =
        w.clarity ||
        function (this: unknown) {
          (w.clarity!.q = w.clarity!.q || []).push(arguments);
        };
      appendScript(`https://www.clarity.ms/tag/${tags.clarity}`);
    }

    if (tags.gtm) {
      const w = window as unknown as { dataLayer?: unknown[] };
      w.dataLayer = w.dataLayer || [];
      w.dataLayer.push({ "gtm.start": Date.now(), event: "gtm.js" });
      appendScript(`https://www.googletagmanager.com/gtm.js?id=${tags.gtm}`);
    }

    if (tags.cloudflare) {
      appendScript("https://static.cloudflareinsights.com/beacon.min.js", {
        "data-cf-beacon": JSON.stringify({ token: tags.cloudflare }),
      });
    }

    if (tags.plausible?.src) {
      appendScript(tags.plausible.src, { "data-domain": tags.plausible.domain ?? "" });
    }
  }, [production]);

  return null;
}
