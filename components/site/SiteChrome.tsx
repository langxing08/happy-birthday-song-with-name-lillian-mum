// The site's shared chrome: the header and footer every page renders.
// Look is this site's (ivory paper, rose accent, the candle mark); the
// geometry is the layout kit's (components/Layout.tsx Header/Footer),
// which also mounts the site's event watcher on every page.

import { Brand, Footer as KitFooter, Header as KitHeader } from "../Layout";
import siteConfig from "../../lib/site-config.json";
import { uiStringsFor } from "../../lib/ui-strings";

/** The brand mark: one candle, drawn in the site's palette. */
export function CandleMark() {
  return (
    <svg width="30" height="34" viewBox="0 0 30 34" fill="none" aria-hidden="true">
      <path
        d="M15 1.5C18.6 6.2 21.2 9.4 21.2 13a6.2 6.2 0 0 1-12.4 0c0-3.6 2.6-6.8 6.2-11.5Z"
        fill="var(--flame, #e8a013)"
      />
      <path
        d="M15 8.8c1.7 2.3 2.7 3.8 2.7 5.6a2.7 2.7 0 1 1-5.4 0c0-1.8 1-3.3 2.7-5.6Z"
        fill="var(--flame-core, #ffd9a8)"
      />
      <rect x="9" y="21.5" width="12" height="11" rx="3.5" fill="var(--surface, #ffffff)" stroke="var(--control-line, #8a6f5f)" strokeWidth="2" />
      <rect x="11.4" y="25" width="7.2" height="2.8" rx="1.4" fill="var(--accent, #c2255c)" opacity="0.85" />
    </svg>
  );
}

/** The header row: the brand, the tool link, Contact; the kit folds both into its phone drawer. */
export function SiteHeader({ route }: { route: string }) {
  const t = uiStringsFor(siteConfig.language);
  const contactRoute = siteConfig.routes.find((candidate) => candidate.path === "/contact/");
  return (
    <>
      <a className="ss-skip" href="#main">
        {t.skipToContent}
      </a>
      <KitHeader
        brand={
          <Brand name={siteConfig.brandName} logo={<CandleMark />} href="/">
            {/* Brand carries its own link home */}
          </Brand>
        }
        links={
          <>
            {siteConfig.nav.map((item) => (
              <a key={item.href} href={item.href} aria-current={route === item.href ? "page" : undefined}>
                {item.label}
              </a>
            ))}
            <a href="/contact/" aria-current={route === "/contact/" ? "page" : undefined}>
              {contactRoute?.navLabel || "Contact"}
            </a>
          </>
        }
        menuLabel={t.mainNavLabel}
      />
    </>
  );
}

/** The footer: the config's link groups, the note and the small print. */
export function SiteFooter({ route }: { route: string }) {
  const t = uiStringsFor(siteConfig.language);
  return (
    <KitFooter
      smallprint={
        <>
          <p>{siteConfig.footerNote}</p>
          <p>
            © {new Date().getFullYear()} {siteConfig.brandName}. ·{" "}
            <a href="https://shipsite.ai">Made with ShipSite</a>
          </p>
        </>
      }
    >
      {siteConfig.footerGroups.map((group) => (
        <section key={group.title} className="ss-footer-col">
          <h3>{group.title}</h3>
          <ul className="ss-footer-links">
            {group.links.map((link) => (
              <li key={link.href}>
                <a href={link.href} aria-current={route === link.href ? "page" : undefined}>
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
