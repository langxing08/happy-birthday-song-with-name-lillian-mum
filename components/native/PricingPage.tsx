// /pricing/ — the four plans and the one honest comparison. The visitor
// deciding whether to pay lands on prices first: every card shows its real
// number from the pricing contract (the free tool $0, the pack $3.99 once —
// the cheapest way in, Pro $7 a month featured as the contract's highlighted
// tier, the yearly plan $5.83/mo against $70 billed once a year), and every
// paid column carries its own checkout link (data-shipsite-checkout): the
// owner sells from the page, so each size's row selects what its buy button
// charges.
// Copy verbatim from
// content/pricing.json; sections render in the content's order.

import type { ReactNode } from "react";
import { Faq, PlanCard, Plans, Section } from "../Layout";
import PlanOptionsColumn from "./PlanOptionsColumn";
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

  // The paid tiers are shown in two columns (PlanOptionsColumn below): each
  // column lists the sizes it sells as visible rows — generations, price and
  // price per generation on every row — and its buy button buys the selected
  // row through /api/pay/checkout. The note under each button stays: it says
  // how far the column's allowance goes, not whether anything is sold.

  // The pricing contract's entry offer, named where the visitor decides with
  // it: before the plan grid, the Credit pack is the cheapest way in. The
  // lead points at the pack without restating its numbers — the pack's row
  // in the grid directly below is the one place that states the price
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
          {entryLead}
          <Plans>
            <PlanCard
              name={items[0]?.title ?? "Free"}
              price="$0"
              period="always"
              terms={t.planFreeTerms}
              features={items[0] ? [items[0].body] : undefined}
              action={<a className="ss-quiet-link" href="/">{t.planFreeAction}</a>}
            />
            <PlanOptionsColumn
              title={items[1]?.title ?? "Pro"}
              lead={t.planColSubLead}
              featured
              rows={[
                { id: "pro", name: t.planRowPro, size: t.planRowProSize, price: t.planRowProPrice, action: t.planProAction },
                { id: "pro-annual", name: t.planRowYearly, size: t.planRowYearlySize, price: t.planRowYearlyPrice, action: t.planYearlyAction },
              ]}
              actionNote={t.planColSubNote}
            />
            <PlanOptionsColumn
              title={items[3]?.title ?? "Credit pack"}
              lead={t.planColPackLead}
              rows={[
                { id: "pack", name: t.planRowPack, size: t.planRowPackSize, price: t.planRowPackPrice, action: t.planPackAction },
              ]}
              actionNote={t.planColPackNote}
            />
          </Plans>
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
