// /pricing/ — the plans and the one honest comparison. The visitor deciding
// whether to pay lands on prices first: three plan cards side by side — the
// free browser preview ($0), Pro ($2.49 for the first month, then $4.99/mo,
// the contract's entry offer, carrying the gold band) and Birthday Pass
// ($6.99 once, nothing renews) — each paid card carrying its own checkout
// link (data-shipsite-checkout) that charges that card's tier through
// /api/pay/checkout. Pro is the contract's highlighted tier; the Pass is the
// one-birthday pick. No billing toggle: the contract sells one monthly plan
// and one one-time pass, and no plan on this page renews without saying so.
// Copy verbatim from content/pricing.json; sections render in the content's order.

import type { ReactNode } from "react";
import { Faq, inline, PlanCard, Plans, Section } from "../Layout";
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
  // Pro is the contract's highlighted tier (about seven buyers in ten pick
  // it), so its card takes the gold band and its headline figure is the
  // first month's $2.49 with the regular $4.99 struck beside it; the
  // Birthday Pass beside it is the one-payment pick. Every price on the page
  // is said once, on its card, and equals /api/pay/plan's number.
  const body: ReactNode[] = [];
  sections.forEach((section) => {
    if (section.id === "plans") {
      const items = section.items ?? [];
      // The tiers behind each content item, in the content's own order: the
      // free browser preview first, then Pro, then the Birthday Pass. On a
      // phone they stack Free, Birthday Pass, Pro (the stylesheet's order
      // rules) so the pass a one-off buyer wants sits between them.
      const tiers: (string | null)[] = [null, "pro", "birthday-pass"];
      const buys = [t.planFreeAction, t.buyPro, t.buyPass];
      // Pro's headline figure is the first month's price — the amount a new
      // customer pays today; the regular monthly price is struck beside it
      // and the terms line says what follows. Pass and Free are plain.
      const priceOf = (tier: string | null): ReactNode =>
        tier === "pro" ? (
          <>
            <s className="ss-plan-was">$4.99</s> $2.49
          </>
        ) : tier ? (
          "$6.99"
        ) : (
          "$0"
        );
      const periodOf = (tier: string | null) =>
        tier === "pro" ? "first month" : tier ? "once" : "always free";
      const termsOf = (tier: string | null) =>
        tier === "pro"
          ? "New customers only — then $4.99/mo, cancel anytime."
          : tier
            ? "One payment — nothing renews."
            : undefined;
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
                  price={priceOf(tier)}
                  period={periodOf(tier)}
                  terms={termsOf(tier)}
                  featured={tier === "pro"}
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
                >
                  <p className="ss-plan-desc">{inline(item.body)}</p>
                </PlanCard>
              );
            })}
          </Plans>
          {/* The billing facts are one story about the two sold plans, so
              they are said once under the cards, not repeated on each one. */}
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
