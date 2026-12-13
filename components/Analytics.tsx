"use client";
// The owner's analytics tags (lib/site-config.json, key analyticsTags, kept
// current by Shipsite) load on the production build only. This component
// renders nothing; a useEffect appends each configured tag to document.head.
// Every URL in this file is one of the vendors' bootstrap addresses below.
import { useEffect } from "react";
import { siteConfig } from "@/lib/site-config";

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
    clarity?: ((...args: unknown[]) => void) & { q?: unknown[] };
  }
}

let loaded = false;

function loadAnalytics() {
  if (loaded || typeof document === "undefined") return;
  loaded = true;
  const tags = siteConfig.analyticsTags;
  if (!tags) return;

  const script = (src: string) => {
    const s = document.createElement("script");
    s.src = src;
    s.async = true;
    document.head.appendChild(s);
    return s;
  };

  // GA4 — gtag bootstrap + the gtag.js loader.
  if (tags.ga4) {
    window.dataLayer = window.dataLayer || [];
    window.gtag = function gtag(...args: unknown[]) {
      window.dataLayer!.push(args);
    };
    window.gtag("js", new Date());
    window.gtag("config", tags.ga4);
    script(`https://www.googletagmanager.com/gtag/js?id=${tags.ga4}`);
  }

  // Microsoft Clarity — the clarity q shim + its tag loader.
  if (tags.clarity) {
    window.clarity =
      window.clarity ||
      function clarity(...args: unknown[]) {
        (window.clarity!.q = window.clarity!.q || []).push(args);
      };
    script(`https://www.clarity.ms/tag/${tags.clarity}`);
  }

  // Google Tag Manager — the gtm.js boot push + its loader.
  if (tags.gtm) {
    window.dataLayer = window.dataLayer || [];
    window.dataLayer.push({ "gtm.start": Date.now(), event: "gtm.js" });
    script(`https://www.googletagmanager.com/gtm.js?id=${tags.gtm}`);
  }

  // Cloudflare Web Analytics — the beacon with its token attribute.
  if (tags.cloudflare) {
    script("https://static.cloudflareinsights.com/beacon.min.js").setAttribute(
      "data-cf-beacon",
      JSON.stringify({ token: tags.cloudflare }),
    );
  }

  // Plausible — the script address comes from the config, never written here.
  const plausible =
    typeof tags.plausible === "string"
      ? { src: tags.plausible, domain: undefined }
      : tags.plausible;
  if (plausible?.src) {
    const s = script(plausible.src);
    if (plausible.domain) s.setAttribute("data-domain", plausible.domain);
  }
}

export function Analytics() {
  useEffect(() => {
    if (process.env.NEXT_PUBLIC_BUILD_ENV !== "production") return;
    loadAnalytics();
  }, []);
  return null;
}

export default Analytics;
