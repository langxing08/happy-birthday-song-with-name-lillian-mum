"use client";

// The site's shared chrome: the header and footer every page renders.
// Look is this site's (deep berry ground, candle-gold accent, the candle
// mark); the geometry is the layout kit's (components/Layout.tsx Header/Footer),
// which also mounts the site's event watcher on every page.

import { usePathname } from "next/navigation";
import { Brand, Footer as KitFooter, Header as KitHeader } from "../Layout";
import { AccountArea } from "../AccountArea";
import { CheckoutNotice } from "./CheckoutNotice";
import { uiStringsFor } from "../../lib/ui-strings";
import type { SiteConfig } from "../../lib/site-config";

/** The brand mark: one candle, drawn in the site's palette. */
export function CandleMark() {
  return (
    <svg width="30" height="34" viewBox="0 0 30 34" fill="none" aria-hidden="true">
      <path
        d="M15 1.5C18.6 6.2 21.2 9.4 21.2 13a6.2 6.2 0 0 1-12.4 0c0-3.6 2.6-6.8 6.2-11.5Z"
        fill="var(--flame, #ffb347)"
      />
      <path
        d="M15 8.8c1.7 2.3 2.7 3.8 2.7 5.6a2.7 2.7 0 1 1-5.4 0c0-1.8 1-3.3 2.7-5.6Z"
        fill="var(--flame-core, #ffe29a)"
      />
      <rect x="9" y="21.5" width="12" height="11" rx="3.5" fill="var(--text, #fff2ec)" stroke="var(--control-line, #c99bb1)" strokeWidth="2" />
      <rect x="11.4" y="25" width="7.2" height="2.8" rx="1.4" fill="var(--secondary, #ff5c8a)" opacity="0.85" />
    </svg>
  );
}

const normalizePath = (path: string) => {
  const trimmed = path.replace(/\/+$/, "");
  return trimmed === "" ? "/" : trimmed;
};

/** The header row: the brand and the config's nav; the kit folds both into its phone drawer. */
export function SiteHeader({ config, currentPath }: { config: SiteConfig; currentPath?: string }) {
  const pathname = usePathname();
  const t = uiStringsFor(config.language);
  const active = normalizePath(pathname ?? currentPath ?? "/");
  return (
    <>
      <a className="ss-skip" href="#main">
        {t.skipToContent}
      </a>
      <KitHeader
        brand={
          <Brand
            name={config.brandName}
            href="/"
            logo={
              config.brandLogo ? (
                <img className="brand-logo" src={config.brandLogo} alt="" width={30} height={34} />
              ) : (
                <CandleMark />
              )
            }
          >
            {/* Brand carries its own link home */}
          </Brand>
        }
        links={
          <>
            {config.nav.map((item) => (
              <a
                key={item.href}
                href={item.href}
                aria-current={normalizePath(item.href) === active ? "page" : undefined}
              >
                {item.label}
              </a>
            ))}
          </>
        }
        actions={<AccountArea />}
        menuLabel={t.mainNavLabel}
      />
      {/* The honest checkout bounce notice — every page it lands on, paid
          buttons stay visible beneath it. */}
      <CheckoutNotice language={config.language} />
    </>
  );
}

/** The footer: the config's link groups, the note and the small print. */
export function SiteFooter({ config }: { config: SiteConfig }) {
  const pathname = usePathname();
  const active = normalizePath(pathname ?? "/");
  return (
    <KitFooter
      smallprint={
        <>
          <p>{config.footerNote}</p>
          <p>
            © {new Date().getFullYear()} {config.brandName}. ·{" "}
            <a href="https://shipsite.ai">Made with ShipSite</a>
          </p>
        </>
      }
    >
      {(config.footerGroups ?? []).map((group) => (
        <section key={group.title} className="ss-footer-col">
          <h3>{group.title}</h3>
          <ul className="ss-footer-links">
            {group.links.map((link) => (
              <li key={link.href}>
                <a
                  href={link.href}
                  data-shipsite-billing-portal={link.href === "/api/pay/portal" ? "true" : undefined}
                  aria-current={normalizePath(link.href) === active ? "page" : undefined}
                >
                  {link.label}
                </a>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </KitFooter>
  );
}
