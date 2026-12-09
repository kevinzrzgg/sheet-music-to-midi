"use client";

// The owner's analytics tags, from lib/site-config.json's analyticsTags.
// Production builds only — a preview build must never report to analytics.
// Shipsite keeps analyticsTags current from the owner's settings, so every id
// and URL here is read from the config, never hard-coded.
import { useEffect } from "react";
import { siteConfig, isPreviewDeployment } from "@/lib/site-config";

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
    plausible?: (event: string, props?: Record<string, unknown>) => void;
    clarity?: ((...args: unknown[]) => void) & { q?: unknown[] };
  }
}

function appendScript(src: string, attributes: Record<string, string> = {}) {
  const script = document.createElement("script");
  script.src = src;
  script.async = true;
  for (const [name, value] of Object.entries(attributes)) {
    script.setAttribute(name, value);
  }
  document.head.appendChild(script);
}

export default function AnalyticsTags() {
  useEffect(() => {
    if (isPreviewDeployment()) return;
    const tags = siteConfig.analyticsTags;
    if (!tags) return;

    // Google Analytics 4: gtag bootstrap, then the loader script.
    if (tags.ga4) {
      window.dataLayer = window.dataLayer || [];
      // gtag.js reads the arguments object itself: a rest parameter (an
      // array) is ignored and GA4 records nothing.
      window.gtag = function gtag() {
        window.dataLayer?.push(arguments);
      };
      window.gtag("js", new Date());
      window.gtag("config", tags.ga4);
      appendScript(`https://www.googletagmanager.com/gtag/js?id=${tags.ga4}`);
    }

    // Microsoft Clarity.
    if (tags.clarity) {
      window.clarity =
        window.clarity ||
        function clarity(...args: unknown[]) {
          if (!window.clarity) return;
          window.clarity.q = window.clarity.q || [];
          window.clarity.q.push(args);
        };
      appendScript(`https://www.clarity.ms/tag/${tags.clarity}`);
    }

    // Google Tag Manager.
    if (tags.gtm) {
      window.dataLayer = window.dataLayer || [];
      window.dataLayer.push({ "gtm.start": Date.now(), event: "gtm.js" });
      appendScript(`https://www.googletagmanager.com/gtm.js?id=${tags.gtm}`);
    }

    // Cloudflare Web Analytics.
    if (tags.cloudflare) {
      appendScript("https://static.cloudflareinsights.com/beacon.min.js", {
        "data-cf-beacon": JSON.stringify({ token: tags.cloudflare }),
      });
    }

    // Plausible.
    if (tags.plausible?.src) {
      appendScript(tags.plausible.src, tags.plausible.domain ? { "data-domain": tags.plausible.domain } : {});
    }
  }, []);

  return null;
}
