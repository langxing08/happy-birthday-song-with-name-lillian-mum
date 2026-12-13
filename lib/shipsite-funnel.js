// The selling funnel's one delegate (lib/shipsite-funnel.js, platform-owned: the build rewrites it from
// shared/selling-funnel.ts FUNNEL_RUNTIME_SOURCE every time). It reports paywall_shown and cta_click from the
// data-shipsite-paywall / data-shipsite-cta marks; the first install on a page wins. This tree's copy stands in
// until the builder writes its own: same marks, same props, no identifiers.
export const eventAliases = {
  paywall_shown: "paywall_shown",
  paywallView: "paywall_shown",
  paywall_view: "paywall_shown",
  upgrade_shown: "paywall_shown",
  cta_click: "cta_click",
  ctaClick: "cta_click",
  buy_click: "cta_click",
  upgrade_click: "cta_click",
};

const PROPS = ["offer", "product", "moment", "where", "variant", "experiment", "reason"];

/** The element's funnel props: its own data-shipsite-* marks, empty entries dropped. */
function propsOf(el) {
  const props = {};
  for (const key of PROPS) {
    let value = el.getAttribute("data-shipsite-" + key);
    if (!value && key === "product") value = el.getAttribute("data-product");
    if (!value && key === "variant") value = el.getAttribute("data-variant");
    if (!value && key === "experiment") value = el.getAttribute("data-experiment");
    if (value) props[key] = value;
  }
  return props;
}

const PAYWALL = "[data-shipsite-paywall]";
const CTA = "[data-shipsite-cta]";

export function installShipsiteFunnel(track, mayReport) {
  const w = typeof window === "undefined" ? null : window;
  if (!w) return null;
  if (w.__shipsiteFunnel) return w.__shipsiteFunnel; // first install on a page wins
  const seen = new WeakSet();
  const allowed = () => (typeof mayReport === "function" ? mayReport() : true);

  function reportPaywall(el) {
    if (seen.has(el)) return;
    seen.add(el);
    const props = propsOf(el);
    const moment = el.getAttribute("data-shipsite-paywall");
    if (moment && !props.moment && !props.where) props.where = moment;
    if (allowed()) track("paywall_shown", props);
    else seen.delete(el); // consent may still arrive; refresh() re-reads it
  }

  function scan() {
    for (const el of document.querySelectorAll(PAYWALL)) reportPaywall(el);
  }

  const observer = new MutationObserver(() => scan());

  function onClick(event) {
    const target = event.target;
    const el = target && target.closest ? target.closest(CTA) : null;
    if (!el) return;
    const label = el.getAttribute("data-shipsite-cta") || (el.textContent || "").trim().slice(0, 80);
    const props = propsOf(el);
    if (label) props.cta = label;
    if (allowed()) track("cta_click", props);
  }

  const handle = {
    refresh() {
      seen.clear();
      scan();
    },
    stop() {
      observer.disconnect();
      document.removeEventListener("click", onClick, true);
    },
  };
  w.__shipsiteFunnel = handle;

  function start() {
    scan();
    observer.observe(document.body, { childList: true, subtree: true });
    document.addEventListener("click", onClick, true);
  }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start, { once: true });
  } else {
    start();
  }
  return handle;
}
