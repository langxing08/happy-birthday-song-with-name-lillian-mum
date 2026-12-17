// /pricing/ — the plans and the one honest comparison. The visitor deciding
// whether to pay lands on prices first: one billing toggle, then the plan
// cards side by side, each with its real number from the pricing contract
// as the card's big price (the free tool $0, the pack $3.99 once — the
// cheapest way in, Pro $7 a month featured as the contract's highlighted
// tier, the yearly plan $70 billed once a year), and every paid card
// carries its own checkout link (data-shipsite-checkout): the owner sells
// from the page, one link per card, charging that card's tier.
// Copy verbatim from content/pricing.json; sections render in the content's order.

import type { ReactNode } from "react";
import { Faq, PlanCard, Plans, Section } from "../Layout";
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

  // The plans read the way buyers expect: one billing toggle, then the plan
  // cards side by side, each card led by its real price — the contract's
  // number, not a small row inside a column. Monthly and yearly Pro are both
  // in the HTML; the toggle ( Plans periods ) shows one at a time and the
  // card's own checkout link (data-shipsite-checkout) charges that card's
  // tier through /api/pay/checkout.

  // The pricing contract's entry offer, named where the visitor decides with
  // it: under the plan cards, the Credit pack is the cheapest way in. The
  // lead points at the pack without restating its numbers — the pack's card
  // in the grid directly above is the one place that states the price
  // ($3.99 once) and the allowance (120 cloud generations that never
  // expire), so the page says the fact once.
  const entryLead = (
    <p className="ss-note ss-entry-offer">
      The entry offer, first:{" "}
      <strong>Get Credit pack</strong>. Start there if a season is all you need; go Pro when you want 500 a month.
    </p>
  );

  const body: ReactNode[] = [];
  sections.forEach((section) => {
    if (section.id === "plans") {
      const items = section.items ?? [];
      body.push(
        <Section key={section.id} id={section.id} title={section.title} lead={section.body}>
          <Plans periods={{ month: "Monthly", year: "Yearly", label: "Billing period" }}>
            <PlanCard
              name={items[0]?.title ?? "Free"}
              price="$0"
              period="always"
              terms={t.planFreeTerms}
              features={items[0] ? [items[0].body] : undefined}
              action={<a className="ss-quiet-link" href="/">{t.planFreeAction}</a>}
            />
            <PlanCard
              name={items[1]?.title ?? "Pro"}
              price="$7"
              period="a month"
              terms={t.planProTerms}
              features={items[1] ? [items[1].body] : undefined}
              featured
              billing="month"
              action={
                <a className="ss-primary ss-plan-checkout" href="/api/pay/checkout?plan=pro" data-shipsite-checkout="" data-product="pro">
                  {t.planProAction}
                </a>
              }
            >
              <p className="ss-note">{t.planColSubNote}</p>
            </PlanCard>
            <PlanCard
              name={items[2]?.title ?? "Pro (yearly)"}
              price="$70"
              period="a year"
              terms={t.planYearlyTerms}
              features={items[2] ? [items[2].body] : undefined}
              featured
              billing="year"
              action={
                <a className="ss-primary ss-plan-checkout" href="/api/pay/checkout?plan=pro-annual" data-shipsite-checkout="" data-product="pro-annual">
                  {t.planYearlyAction}
                </a>
              }
            >
              <p className="ss-note">{t.planColSubNote}</p>
            </PlanCard>
            <PlanCard
              name={items[3]?.title ?? "Credit pack"}
              price="$3.99"
              period="once"
              terms={t.planPackTerms}
              features={items[3] ? [items[3].body] : undefined}
              action={
                <a className="ss-primary ss-plan-checkout" href="/api/pay/checkout?plan=pack" data-shipsite-checkout="" data-product="pack">
                  {t.planPackAction}
                </a>
              }
            >
              <p className="ss-note">{t.planColPackNote}</p>
            </PlanCard>
          </Plans>
          {entryLead}
          <p className="ss-note ss-billing-manage">
            Already on a paid plan?{" "}
            <a data-shipsite-billing-portal="true" href="/api/pay/portal">Manage or cancel your plan</a>{" "}
            opens the billing portal: cancelling stops the next charge and keeps your credits to the end of the period you paid for.
          </p>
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
          <Section id="about" title={doc.h1 ?? doc.title} level={1} lead={doc.heroText}>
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
        </article>
      </main>
      <SiteFooter config={config} />
    </>
  );
}
