// /pricing/ — the plans and the one honest comparison. The visitor deciding
// whether to pay lands on prices first: three plan cards side by side — the
// free browser song ($0), 1 Custom Song ($6 once, the pricing contract's
// entry offer) and 3 Custom Songs ($12 once, the value pick, carrying the
// site's gold band) — each paid card carrying its own checkout link
// (data-shipsite-checkout) that charges that card's tier through
// /api/pay/checkout. One-time buys: no billing toggle and no subscription,
// so nothing on this page renews.
// Copy verbatim from content/pricing.json; sections render in the content's order.

import type { ReactNode } from "react";
import { Faq, PlanCard, Plans, Section } from "../Layout";
import { PurchasesArea } from "./PurchasesArea";
import { SiteFooter, SiteHeader } from "../site/SiteChrome";
import { uiStringsFor } from "../../lib/ui-strings";
import type { NativeRouteProps } from "./registry";

type PricingSection = {
  id: string;
  title: string;
  body?: string;
  items?: { title: string; body: string }[];
  table?: {
    caption?: string;
    columns: string[];
    rows: { cells: string[] }[];
    lastCheckedAt?: string;
  };
};

export default function PricingPage({ content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  const doc = content as {
    h1?: string;
    title: string;
    heroText?: string;
    ctas?: { label: string; href: string; primary?: boolean; action?: string; product?: string }[];
    sections?: PricingSection[];
  };
  const sections = doc.sections ?? [];
  const faq = content.faq ?? [];

  // The cards read the way buyers expect: three plans side by side, each led
  // by its real price — the contract's number, the amount checkout charges.
  // The $2.99 single is the entry tier, so its card takes the gold fill and
  // its button names the price; the pack stands beside it as the comparison.
  // Every price on the page is said once, on its card, and equals
  // /api/pay/plan's number.
  const body: ReactNode[] = [];
  sections.forEach((section) => {
    if (section.id === "plans") {
      const items = section.items ?? [];
      // The tiers behind each content item, in the content's own order: the
      // free browser song first, then the contract's two one-time tiers.
      // The $12 triple is the value pick, so its card carries the gold band;
      // the $6 single beside it is the pricing contract's entry offer. Every
      // card's checkout link charges that card's tier, and every price on
      // the page is the contract's number — the same /api/pay/plan answers.
      const tiers: (string | null)[] = [null, "song-1", "song-3"];
      const buys = [t.planFreeAction, t.buySong1, t.buySong3];
      const priceOf: Record<string, string> = { "song-1": "$6", "song-3": "$12" };
      const price = (tier: string | null) => (tier ? (priceOf[tier] ?? "$0") : "$0");
      const nameOf = (title: string) => title.replace(/\s*—\s*\$\d+(?:\.\d{2})?\s*$/, "").trim();
      body.push(
        <Section key={section.id} id={section.id} title={section.title} lead={section.body}>
          <Plans>
            {items.map((item, index) => {
              const tier = tiers[index] ?? null;
              return (
                <PlanCard
                  key={tier ?? "free"}
                  name={nameOf(item.title)}
                  price={price(tier)}
                  period={tier ? "once" : undefined}
                  features={[item.body]}
                  featured={tier === "song-3"}
                  action={
                    tier ? (
                      <a
                        className="ss-primary ss-plan-checkout"
                        href={`/api/pay/checkout?plan=${tier}`}
                        data-shipsite-checkout=""
                        data-product={tier}
                        data-shipsite-cta=""
                        data-shipsite-moment="page"
                        data-shipsite-offer={tier}
                        rel="nofollow"
                      >
                        {buys[index]}
                      </a>
                    ) : (
                      <a className="ss-quiet-link" href="/#song-maker">{buys[index]}</a>
                    )
                  }
                />
              );
            })}
          </Plans>
          {/* The one-time terms are a fact about every plan, so they are said
              once under the cards, not repeated on each one. */}
          <p className="ss-note">{t.buyTerms}</p>
        </Section>,
      );
      return;
    }
    if (section.id === "comparison" && section.table) {
      const table = section.table;
      body.push(
        <Section key={section.id} id={section.id} title={section.title} lead={section.body}>
          <div className="ss-scroll">
            <table className="ss-compare">
              {table.caption ? <caption>{table.caption}</caption> : null}
              <thead>
                <tr>
                  <th scope="col" aria-label="What changes" />
                  {table.columns.map((column) => (
                    <th key={column} scope="col">{column}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {table.rows.map((row, index) => (
                  <tr key={index}>
                    <th scope="row">{row.cells[0]}</th>
                    {row.cells.slice(1).map((cell, cellIndex) => (
                      <td key={cellIndex}>{cell}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {table.lastCheckedAt ? (
            <p className="ss-note">
              Prices checked <time dateTime={table.lastCheckedAt}>{table.lastCheckedAt}</time>
            </p>
          ) : null}
        </Section>,
      );
      return;
    }
    if (section.id === "faq") {
      body.push(
        <Section key={section.id} id={section.id} title={section.title} lead={section.body}>
          {faq.length ? <Faq items={faq} /> : null}
        </Section>,
      );
      return;
    }
    body.push(
      <Section key={section.id} id={section.id} title={section.title} lead={section.body} />,
    );
  });

  return (
    <>
      <SiteHeader config={config} />
      <main id="main">
        <article className="ss-pricing">
          <Section id="about" title={doc.h1 ?? doc.title} level={1} lead={doc.heroText} className="ss-pricing-hero">
            {doc.ctas?.length ? (
              <p className="ss-inline-ctas">
                {doc.ctas.map((cta) => {
                  // A buy control that names a plan charges that plan: its
                  // link goes to that tier's checkout, never to this page.
                  const buysPlan = cta.action === "checkout" && !!cta.product;
                  const href = buysPlan ? `/api/pay/checkout?plan=${cta.product}` : cta.href;
                  return (
                    <a
                      key={cta.href}
                      className={cta.primary ? "ss-primary" : "ss-quiet-link"}
                      href={href}
                      rel={buysPlan ? "nofollow" : undefined}
                      data-shipsite-checkout={buysPlan ? "" : undefined}
                      data-product={buysPlan ? cta.product : undefined}
                      data-shipsite-cta={buysPlan ? "" : undefined}
                      data-shipsite-moment={buysPlan ? "page" : undefined}
                      data-shipsite-offer={buysPlan ? cta.product : undefined}
                    >
                      {cta.label}
                    </a>
                  );
                })}
              </p>
            ) : null}
          </Section>
          {body}
          <Section id="purchases" title={t.purchasesTitle} lead={t.purchasesLead}>
            <PurchasesArea t={t} />
          </Section>
        </article>
      </main>
      <SiteFooter config={config} />
    </>
  );
}
