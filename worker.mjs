// CSP script-src (CSP_SCRIPT_SRC wrangler var):
//   unset / anything else -> no script-src of either kind (the default). The
//                            enforced header still carries base-uri,
//                            object-src, frame-src, frame-ancestors and
//                            form-action on every response.
//   "enforce"             -> script-src joins the enforced header, by an
//                            explicit per-site decision.
// The default used to be Content-Security-Policy-Report-Only with no report
// endpoint: it enforced nothing, reported nowhere, and every browser logged a
// console error about it on every page, which the QA tester reported as the
// site's defect (Mashup Creator run_0a7bd2d5-2e9-infra-qa, 2026-11-14).
// Enforcing by default is not safe yet: the sites' ad and analytics tags load
// scripts the allowlist cannot foresee, and a blocked script is a broken tool
// or lost revenue that nothing on the page reports.
// The enforce allowlist comes from dist/__shipsite/csp.json (written by the
// postbuild generate-csp-manifest.mjs): per-route sha256 hashes for inline
// scripts plus the sanctioned external script hosts, with 'wasm-unsafe-eval'
// and blob: for the in-browser tools (WebAssembly decoders, blob-URL workers
// and audio worklets). A missing manifest or an unmapped route fails open: no
// script-src is sent for that response, with a console note so the gap is
// observable.
import { handleContact } from "./backend/contact.mjs";
import { handleEvents } from "./backend/events.mjs";
import { authConfig, authStart, authCallback, authMe, authLogout } from "./backend/auth.mjs";
import { payPlan, payCheckout, payReturn, payWebhook, payPortal, payRestore, payStatus, payDiag } from "./backend/pay.mjs";
import { waffoStoresDebug, waffoProductsDebug, waffoSubscriptionsDebug, waffoDeleteStoreDebug, waffoCreateProductDebug, waffoUpdateProductDebug } from "./backend/waffo-debug.mjs";
import { waffoSync } from "./backend/waffo-sync.mjs";
import { songGeneratePost, songSamplePost, songSampleGet, songGet, songAudioGet } from "./backend/songs.mjs";
import { vocalPreviewPost, vocalPreviewGet, vocalAudio } from "./backend/vocal.mjs";

const cspManifestCache = new WeakMap();

// The site's analytics report through its own Content-Security-Policy. A
// feature that reaches another host (sign-in, payments, a model download)
// adds that host to the header's connect-src or script-src; the measurement
// hosts stay beside it, whatever else the header names. Pitch Changer
// (2026-12-10): the build that turned sign-in on wrote `connect-src 'self'`
// plus Google's sign-in hosts, and every GA4 and Plausible hit was refused
// while the page still carried both tags. withMeasurementHosts runs on the
// final header, so the header can grow anywhere above it. A directive the
// header leaves out allows everything already; with default-src only, the
// directive is spelled out from it. Must stay a superset of what
// shared/measurement-csp.ts reads on the live page.
const MEASUREMENT_SCRIPT_HOSTS = [
  "https://www.googletagmanager.com", "https://*.googletagmanager.com",
  "https://www.google-analytics.com", "https://*.google-analytics.com",
  "https://www.clarity.ms", "https://*.clarity.ms",
  "https://static.cloudflareinsights.com",
  "https://plausible.io",
];
const MEASUREMENT_CONNECT_HOSTS = [
  ...MEASUREMENT_SCRIPT_HOSTS,
  "https://*.analytics.google.com", "https://www.google.com",
  "https://cloudflareinsights.com",
];

/** `policy` with the measurement hosts (plus `extraHosts`: the site's own Plausible and ad hosts from csp.json) in its connect-src and script-src. */
export function withMeasurementHosts(policy, extraHosts = []) {
  const parts = String(policy ?? "").split(";").map((part) => part.trim()).filter(Boolean);
  const named = (name) => parts.findIndex((part) => part.split(/\s+/)[0].toLowerCase() === name);
  const fallback = named("default-src");
  for (const [directive, hosts] of [["connect-src", MEASUREMENT_CONNECT_HOSTS], ["script-src", MEASUREMENT_SCRIPT_HOSTS]]) {
    let at = named(directive);
    if (at < 0) {
      if (fallback < 0) continue;
      parts.push(`${directive} ${parts[fallback].split(/\s+/).slice(1).join(" ")}`.trim());
      at = parts.length - 1;
    }
    const [name, ...sources] = parts[at].split(/\s+/);
    const kept = sources.filter((source) => source.toLowerCase() !== "'none'");
    const have = new Set(kept.map((source) => source.toLowerCase()));
    const added = [...hosts, ...extraHosts.filter((host) => /^https:\/\/[a-z0-9*.-]+$/i.test(String(host)))].filter((host) => !have.has(host.toLowerCase()) && have.add(host.toLowerCase()));
    if (!added.length && kept.length === sources.length) continue;
    parts[at] = [name, ...(kept.length || added.length ? [...kept, ...added] : ["'none'"])].join(" ");
  }
  return parts.join("; ");
}

function loadCspManifest(env, requestUrl) {
  let cached = cspManifestCache.get(env.ASSETS);
  if (!cached) {
    cached = env.ASSETS.fetch(new URL("/__shipsite/csp.json", requestUrl))
      .then(async (response) => {
        if (!response.ok) throw new Error(`status_${response.status}`);
        const manifest = await response.json();
        if (!manifest || typeof manifest !== "object" || typeof manifest.routes !== "object" || manifest.routes === null) {
          throw new Error("malformed_manifest");
        }
        return manifest;
      })
      .catch((error) => {
        console.warn(`csp-manifest-unavailable: withholding script-src (fail-open): ${error?.message ?? error}`);
        return null;
      });
    cspManifestCache.set(env.ASSETS, cached);
  }
  return cached;
}

// Request pathname -> manifest route key. Must stay behavior-identical to
// routeKeyForDistPath in scripts/generate-csp-manifest.mjs.
export function cspRouteKey(pathname) {
  let path = pathname;
  if (path.endsWith("/index.html")) path = path.slice(0, -"/index.html".length);
  else if (path.endsWith(".html")) path = path.slice(0, -".html".length);
  while (path.length > 1 && path.endsWith("/")) path = path.slice(0, -1);
  return path === "" ? "/" : path;
}

// huggingface.co answers a model download whose Referer is a *.workers.dev
// page with a 404 and no CORS header, while the same request with no Referer,
// or with a custom-domain or pages.dev Referer, gets its CDN redirect and
// Access-Control-Allow-Origin (measured 2026-11-17). Under
// strict-origin-when-cross-origin every preview's on-device model failed to
// load and the tool fell back silently (Mashup Creator HTDemucs). A page on
// workers.dev (previews, dev Workers, a site with no domain yet) therefore
// sends no Referer off its own origin; a site on its own domain keeps the
// default policy, so ad networks, partners' referral reports and API keys
// restricted by referrer still see where the visitor came from. Must stay
// behavior-identical to referrerPolicyFor in worker.backend.mjs.
export function referrerPolicyFor(requestUrl) {
  let host = "";
  try { host = new URL(requestUrl).hostname.toLowerCase(); } catch { /* unparsable: strictest */ return "same-origin"; }
  return host === "workers.dev" || host.endsWith(".workers.dev") ? "same-origin" : "strict-origin-when-cross-origin";
}

// Search hygiene the asset layer leaves out (claude-seo audit of Beat Maker,
// 2026-11-18). Must stay behavior-identical to the same functions in
// worker.backend.mjs.
// - A visitor or crawler on plain http is sent to https once, permanently.
//   HSTS only works after a first https visit, and http answered 200, so
//   every page also existed at a second, insecure URL. Local hosts
//   (wrangler dev, the local stack) keep http.
export function httpsRedirectFor(requestUrl) {
  let url;
  try { url = new URL(requestUrl); } catch { return null; }
  if (url.protocol !== "http:") return null;
  const host = url.hostname.toLowerCase();
  if (host === "localhost" || host.endsWith(".localhost") || /^[\d.]+$/.test(host) || host.startsWith("[")) return null;
  url.protocol = "https:";
  return url.toString();
}

// - A page or crawler request is moved with 301. Any other method (a
//   webhook or form POST sent to http) gets 308, because a 301 lets the
//   client resend it as a GET without its body.
export function httpsRedirectStatus(method) {
  return method === "GET" || method === "HEAD" ? 301 : 308;
}

// - The asset layer's trailing-slash redirect (/pricing -> /pricing/) is a
//   307, which says "temporary"; the slash URL is the canonical one for
//   good, so the redirect says so (308 keeps the method like 307 does).
export function permanentRedirectStatus(status) {
  return status === 307 ? 308 : status;
}

// - Next's hashed build output (/_next/static/), and the platform files
//   emit-static-assets.mjs names by their hash (/__shipsite/static/), never
//   change under their name, yet they were served max-age=0, so every page
//   view re-checked every script and stylesheet. Hashed files are cached for
//   a year, on a 304 too, since a revalidation answer replaces the cached
//   headers.
export function cacheControlFor(pathname, status) {
  return (status === 200 || status === 304) && (pathname.startsWith("/_next/static/") || pathname.startsWith("/__shipsite/static/")) ? "public, max-age=31536000, immutable" : null;
}

// Production host canonicalization for static public pages only. The apex is
// canonical (NEXT_PUBLIC_SITE_URL); its www twin is answered with a redirect
// to the same path. Every uncertain or conflicting case — non-production
// (previews, the dev Worker), non-GET/HEAD, a non-https or ported canonical,
// a workers.dev/pages.dev/localhost canonical, an unrelated host, a path that
// is not a simple static page, and anything that smells like an API, auth,
// payment or session-bearing request — returns null and is served as-is, so
// sign-in callbacks, checkout returns, webhooks and previews are never moved.
export function publicHostRedirect(request, env) {
  if (env.SHIPSITE_ENVIRONMENT !== "production" || !["GET", "HEAD"].includes(request.method)) return null;
  const url = new URL(request.url);
  let site;
  try { site = new URL(env.NEXT_PUBLIC_SITE_URL); } catch { return null; }
  if (site.protocol !== "https:" || site.port || site.pathname !== "/" || url.port || url.protocol !== "https:" ||
      !site.hostname.includes(".") || /(?:^|\.)(?:workers\.dev|pages\.dev|localhost)$/.test(site.hostname)) return null;
  const twin = site.hostname.startsWith("www.") ? site.hostname.slice(4) : "www." + site.hostname;
  if (url.hostname !== twin || !/^\/(?:[a-z0-9-]+\/)*[a-z0-9-]*$|^\/(?:robots\.txt|sitemap\.xml)$/i.test(url.pathname) ||
      /\/(?:api|auth|oauth|callback|login|logout|sign-?in|sign-?up|account|billing|checkout|pay|payment|webhook|admin)(?:\/|$)/i.test(url.pathname) ||
      /(?:^|[?&])(?:code|token|state|session_id)=/i.test(url.search)) return null;
  url.hostname = site.hostname;
  return url.href;
}

// Cache-aperture for public hashed stylesheets. In production a GET of an
// exactly hashed CSS path (/_next/static/{chunks,css} or /__shipsite/static,
// hashed name, no query, no Authorization or Range) whose assets layer answer
// is a 404 — e.g. mid-propagation of a fresh deploy — is served from the
// edge cache's copy of the same URL instead, so a browser holding the old
// page still gets its styles while the new bundle lands. A 200 text/css
// answer is written into that cache for the next time (via ctx.waitUntil, so
// delivery never waits on it). Cache trouble never blocks asset delivery.
// The Cache-Control the cache copy carries is shorter than the asset layer's
// own hashed-asset max-age, which cacheControlFor still applies on the live
// answer — this only widens the window where an old deploy's CSS keeps
// working.
export async function retainedStyle(request, response, env, ctx) {
  const url = new URL(request.url);
  if (env.SHIPSITE_ENVIRONMENT !== "production" || request.method !== "GET" || url.search ||
      request.headers.has("Authorization") || request.headers.has("Range") ||
      !/^\/(?:_next\/static\/(?:chunks|css)|__shipsite\/static)\/(?:recipe\.)?[a-z0-9_-]{8,}\.css$/i.test(url.pathname)) return response;
  try {
    const cache = globalThis.caches?.default;
    if (!cache) return response;
    if (response.status === 404) {
      const old = await cache.match(url.href);
      if (old?.status === 200 && old.headers.get("X-Shipsite-Style") === "1" && /^text\/css\b/i.test(old.headers.get("Content-Type"))) return old;
    }
    if (ctx?.waitUntil && response.status === 200 && /^text\/css\b/i.test(response.headers.get("Content-Type")) &&
        !response.headers.has("Set-Cookie") && !/private|no-store/i.test(response.headers.get("Cache-Control"))) {
      const copy = new Response(response.clone().body, { headers: {
        "Content-Type": "text/css; charset=utf-8", "Cache-Control": "public, max-age=2592000, immutable", "X-Shipsite-Style": "1",
      } });
      ctx.waitUntil(cache.put(url.href, copy).catch(() => {}));
    }
  } catch { /* Cache availability never blocks asset delivery. */ }
  return response;
}

export default {
  async fetch(request, env, ctx) {
    const secureUrl = httpsRedirectFor(request.url);
    if (secureUrl) return new Response(null, { status: httpsRedirectStatus(request.method), headers: { Location: secureUrl, "Cache-Control": "public, max-age=3600" } });
    // The contact form's API (backend contract: POST /api/_site/contact).
    // Liveness for the backend checker and monitors: always a plain 200.
    if (new URL(request.url).pathname === "/api/health") {
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
      });
    }
    if (new URL(request.url).pathname === "/api/_site/contact") return handleContact(request, env);
    // The page kit's telemetry (aggregate funnel events into D1
    // shipsite_events). POST only; a visitor who opens it lands on the site.
    if (new URL(request.url).pathname === "/api/_site/events") return handleEvents(request, env);
    // Accounts (Google sign-in) and the paid tiers' routes, the backend
    // contract's surface. Each handler answers its own honest error while
    // the owner's keys or database are not there yet.
    const pathname = new URL(request.url).pathname;
    if (pathname === "/api/auth/config") return authConfig(request, env);
    if (pathname === "/api/auth/google/start") return authStart(request, env);
    if (pathname === "/api/auth/google/callback") return authCallback(request, env);
    if (pathname === "/api/auth/me") return authMe(request, env);
    if (pathname === "/api/auth/logout") return authLogout(request, env);
    if (pathname === "/api/pay/plan") return payPlan(request, env);
    if (pathname === "/api/pay/checkout") return payCheckout(request, env);
    if (pathname === "/api/pay/return") return payReturn(request, env);
    if (pathname === "/api/pay/webhook") return payWebhook(request, env);
    if (pathname === "/api/pay/portal") return payPortal(request, env);
    if (pathname === "/api/pay/restore") return payRestore(request, env);
    if (pathname === "/api/pay/status") return payStatus(request, env);
    if (pathname === "/api/pay/diag") return payDiag(request, env);
    // TEMPORARY DIAGNOSTIC (WaffoStoresDebug): lists the merchant's Waffo
    // test stores as JSON, to diagnose the checkout 403/product_not_found
    // failures. No page links to it; returns no key material. Remove or
    // tighten once the store diagnosis is closed.
    if (pathname === "/api/waffo-stores") return waffoStoresDebug(request, env);
    // TEMPORARY DIAGNOSTIC (WaffoStoresDebug), same rules as above: read-only
    // store/product/subscription listings (no keys, no buyer personal data)
    // and admin-token-gated, whitelist-limited cleanup actions for the
    // duplicate IISH test stores. No page links to any of them.
    if (pathname === "/api/waffo-products") return waffoProductsDebug(request, env);
    if (pathname === "/api/waffo-subscriptions") return waffoSubscriptionsDebug(request, env);
    if (pathname === "/api/waffo-delete-store") return waffoDeleteStoreDebug(request, env);
    if (pathname === "/api/waffo-create-product") return waffoCreateProductDebug(request, env);
    if (pathname === "/api/waffo-update-product") return waffoUpdateProductDebug(request, env);
    if (pathname === "/api/waffo-sync") return waffoSync(request, env);
    // The standalone funny-song intro page merged into the generator page:
    // the old address is a permanent redirect to the merged page. Literal
    // same-site target, query kept; GET and HEAD move with 301, other
    // methods with 308.
    if (pathname === "/funny-birthday-song" || pathname === "/funny-birthday-song/") {
      const movedTo = "/funny-birthday-song-generator/" + new URL(request.url).search;
      const movedHeaders = new Headers({
        Location: movedTo,
        "Cache-Control": "public, max-age=31536000",
        "Strict-Transport-Security": "max-age=31536000; includeSubDomains; preload",
        "X-Content-Type-Options": "nosniff",
      });
      // Previews stay out of search engines, redirects included
      // (transport rule preview_noindex).
      if (env.SHIPSITE_ENVIRONMENT === "preview") movedHeaders.set("X-Robots-Tag", "noindex, nofollow");
      return new Response(null, { status: httpsRedirectStatus(request.method), headers: movedHeaders });
    }
    // The paid-song contract: POST /api/song/sample renders the 10-second
    // sung preview (2 per account per day), POST /api/song/generate spends
    // one credit on the full song, and the buyer-only poll/audio routes
    // deliver it. GET /api/song/sample continues a queued clip.
    if (pathname === "/api/song/sample" && request.method === "POST") return songSamplePost(request, env, ctx);
    if (pathname === "/api/song/sample") return songSampleGet(request, env);
    if (pathname === "/api/song/generate" && request.method === "POST") return songGeneratePost(request, env, ctx);
    const songMatch = /^\/api\/song\/([A-Za-z0-9_-]{1,80})(\/audio)?$/.exec(pathname);
    // The backend manifest's plural aliases for the same paid-song routes:
    // same handlers, same auth barrier (browser → sign-in 302, script → 401).
    if (pathname === "/api/songs/render" && request.method === "POST") return songGeneratePost(request, env, ctx);
    if (pathname === "/api/songs/sample" && request.method === "POST") return songSamplePost(request, env, ctx);
    if (pathname === "/api/songs/sample") return songSampleGet(request, env);
    const songsMatch = /^\/api\/songs\/([A-Za-z0-9_-]{1,80})(\/audio)?$/.exec(pathname);
    // The free sung preview: the home tool's free lane (server-side, 20 s,
    // name only; cached per name×style, per-IP capped).
    if (pathname === "/api/vocal" && request.method === "POST") return vocalPreviewPost(request, env);
    if (pathname === "/api/vocal") return vocalPreviewGet(request, env);
    const vocalMatch = /^\/api\/vocal\/audio\/([A-Za-z0-9._-]{1,120})$/.exec(pathname);
    if (vocalMatch) return vocalAudio(request, env, vocalMatch[1]);
    if (songMatch) {
      const songId = decodeURIComponent(songMatch[1]);
      return songMatch[2] ? songAudioGet(request, env, songId) : songGet(request, env, songId);
    }
    if (songsMatch) {
      const songId = decodeURIComponent(songsMatch[1]);
      return songsMatch[2] ? songAudioGet(request, env, songId) : songGet(request, env, songId);
    }
    // An environment without the assets binding (the backend contract
    // smoke's miniflare, a bare run of this file alone) has no dist to
    // serve. Its page request gets a minimal honest page instead of a
    // TypeError 500 — a handler redirect followed back to "/" must not die
    // here (pay/return sample answered 500, 2026-12-14).
    // Production-only canonical-host redirect for static public pages,
    // placed after every custom route so /api, auth, payment, webhook and
    // preview paths are never redirected; publicHostRedirect returns null
    // itself for uncertain or conflicting host rules (non-https, ports,
    // workers.dev/pages.dev/localhost, query secrets, protected paths).
    const hostRedirect = publicHostRedirect(request, env);
    if (hostRedirect) return new Response(null, { status: 308, headers: { Location: hostRedirect } });

    if (!env.ASSETS || typeof env.ASSETS.fetch !== "function") {
      return new Response(
        '<!doctype html><html lang="en"><meta charset="utf-8"><title>Happy Birthday Song with Name</title><p>This environment has no page bundle to serve. <a href="/">Open the site</a>.</p>',
        { status: 200, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } },
      );
    }
    // Public hashed-CSS retention: on a production 404 for an exact hashed
    // stylesheet path, the last cached public copy is restored; a fresh 200
    // is put into cache. Awaited before the response headers below are
    // applied, so the headers follow whichever response is kept.
    const response = await retainedStyle(request, await env.ASSETS.fetch(request), env, ctx);
    const headers = new Headers(response.headers);
    const cacheControl = cacheControlFor(new URL(request.url).pathname, response.status);
    if (cacheControl) headers.set("Cache-Control", cacheControl);
    // The assets layer answers a miss (404) with no Content-Type header at
    // all. Paired with the nosniff header this worker always sets, firefox
    // reports any such script/style miss as `blocked due to MIME type ("")
    // mismatch` — which reads like a serving bug and buried a propagation
    // 404 behind a MIME mystery (run_2873ca24-9c0-infra, 2026-08-12). A body
    // without a declared type is served as plain text, so the block message
    // names an honest type and the 404 stays diagnosable as a 404.
    if (!headers.has("Content-Type")) headers.set("Content-Type", "text/plain; charset=utf-8");
    const preview = env.SHIPSITE_ENVIRONMENT === "preview";
    headers.set("Content-Security-Policy", `base-uri 'self'; object-src 'none'; frame-src 'self' https://www.youtube-nocookie.com; frame-ancestors ${preview ? "https://shipsite.ai https://www.shipsite.ai" : "'none'"}; form-action 'self' https://accounts.google.com https://connect.stripe.com`);
    headers.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains; preload");
    headers.set("X-Content-Type-Options", "nosniff");
    if (!preview) headers.set("X-Frame-Options", "DENY");
    else headers.delete("X-Frame-Options");
    headers.set("Referrer-Policy", referrerPolicyFor(request.url));
    headers.set("Permissions-Policy", "camera=(), microphone=(self), geolocation=()");
    // Previews stay out of search engines (transport rule preview_noindex).
    if (preview) headers.set("X-Robots-Tag", "noindex, nofollow");
    if (env.CF_VERSION_METADATA?.id) headers.set("X-Shipsite-Worker-Version", env.CF_VERSION_METADATA.id);
    const enforceScriptSrc = String(env.CSP_SCRIPT_SRC ?? "").toLowerCase() === "enforce";
    if (enforceScriptSrc && (headers.get("Content-Type") ?? "").toLowerCase().includes("text/html")) {
      const manifest = await loadCspManifest(env, request.url);
      // Unknown paths serve the exported 404 page, so its hashes are the
      // right ones for every 404 response regardless of the requested path.
      const routeKey = response.status === 404 ? "/404" : cspRouteKey(new URL(request.url).pathname);
      const hashes = manifest?.routes?.[routeKey];
      if (Array.isArray(hashes)) {
        const hosts = Array.isArray(manifest.hosts) ? manifest.hosts : [];
        const scriptSrc = ["script-src 'self' 'wasm-unsafe-eval' blob:", ...hosts, ...hashes.map((hash) => `'${hash}'`)].join(" ");
        headers.set("Content-Security-Policy", `${headers.get("Content-Security-Policy")}; ${scriptSrc}; worker-src 'self' blob:`);
      } else if (manifest) {
        console.warn(`csp-route-unmapped:${routeKey} — withholding script-src (fail-open)`);
      }
    }
    const policy = headers.get("Content-Security-Policy") ?? "";
    if (/(^|;)\s*(connect-src|script-src|default-src)\s/i.test(policy) && (headers.get("Content-Type") ?? "").toLowerCase().includes("text/html")) {
      const manifest = await loadCspManifest(env, request.url);
      headers.set("Content-Security-Policy", withMeasurementHosts(policy, Array.isArray(manifest?.hosts) ? manifest.hosts : []));
    }
    const status = permanentRedirectStatus(response.status);
    return new Response(response.body, { status, statusText: status === response.status ? response.statusText : "Permanent Redirect", headers });
  },
};
