// /pricing/ — the plans and the one honest comparison. The visitor deciding
// whether to pay lands on prices first: three plan cards side by side — the
// free browser song ($0), the AI Vocal Song ($2.99 once, the pricing
// contract's entry tier, featured) and the five-song vocal pack ($9.99 once)
// — each paid card carrying its own checkout link (data-shipsite-checkout)
// that charges that card's tier through /api/pay/checkout. One-time buys:
// no billing toggle and no subscription, so nothing on this page renews.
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
    ctas?: { label: string; href: string; primary?: boolean }[];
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
      body.push(
        <Section key={section.id} id={section.id} title={section.title} lead={section.body}>
          <Plans>
            <PlanCard
              name={items[0]?.title ?? "Free browser song"}
              price="$0"
              terms={t.planFreeTerms}
              features={items[0] ? [items[0].body] : undefined}
              action={<a className="ss-quiet-link" href="/#song-maker">{t.planFreeAction}</a>}
            />
            <PlanCard
              name={items[1]?.title ?? "AI Vocal Song"}
              price="$2.99"
              period="once"
              terms={t.planProTerms}
              features={items[1] ? [items[1].body] : undefined}
              featured
              action={
                <a
                  className="ss-primary ss-plan-checkout"
                  href="/api/pay/checkout?plan=vocal-single"
                  data-shipsite-checkout=""
                  data-product="vocal-single"
                  data-shipsite-cta=""
                  data-shipsite-moment="page"
                  data-shipsite-offer="vocal-single"
                  rel="nofollow"
                >
                  {t.planProAction}
                </a>
              }
            >
              <p className="ss-note">{t.planColSubNote}</p>
            </PlanCard>
            <PlanCard
              name={items[2]?.title ?? "AI Vocal Pack – 5 Songs"}
              price="$9.99"
              period="once"
              terms={t.planYearlyTerms}
              features={items[2] ? [items[2].body] : undefined}
              action={
                <a
                  className="ss-primary ss-plan-checkout"
                  href="/api/pay/checkout?plan=vocal-pack"
                  data-shipsite-checkout=""
                  data-product="vocal-pack"
                  data-shipsite-cta=""
                  data-shipsite-moment="page"
                  data-shipsite-offer="vocal-pack"
                  rel="nofollow"
                >
                  {t.planYearlyAction}
                </a>
              }
            >
              <p className="ss-note">{t.planColPackNote}</p>
            </PlanCard>
          </Plans>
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
                {doc.ctas.map((cta) =>
                  cta.primary ? (
                    <a key={cta.href} className="ss-primary" href={cta.href}>{cta.label}</a>
                  ) : (
                    <a key={cta.href} className="ss-quiet-link" href={cta.href}>{cta.label}</a>
                  ),
                )}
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
