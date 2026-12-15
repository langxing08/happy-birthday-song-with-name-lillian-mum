// /pricing/ — the four plans and the one honest comparison. The visitor
// deciding whether to pay lands on prices first: every card shows its real
// number from the pricing contract (the free tool $0, the pack $3.99 once —
// the cheapest way in, Pro $7 a month featured as the contract's highlighted
// tier, the yearly plan $5.83/mo against $70 billed once a year), and every
// paid card carries its own checkout link straight to that plan's hosted
// checkout — never a detour through another page. Copy verbatim from
// content/pricing.json; sections render in the content's order.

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

  // Every paid plan carries its own checkout link straight to that tier's
  // hosted checkout — pro, pro-annual and pack alike; each card is one
  // tier with one price, so one link per card buys it. The same place
  // also hands a paying visitor the billing portal, where they manage or
  // cancel the subscription.
  const checkout = (planId: string, label: string): ReactNode => (
    <a
      className="ss-primary"
      href={`/api/pay/checkout?plan=${planId}`}
      data-shipsite-checkout=""
      data-product={planId}
    >
      {label}
    </a>
  );

  // The pricing contract's entry offer, led before every paid button: the
  // Credit pack is the cheapest way in ($3.99 once, 120 cloud generations
  // that never expire), so a visitor reaches it before the Pro buttons.
  const entryLead = (
    <p className="ss-note ss-entry-offer">
      The entry offer, first:{" "}
      <a href="/api/pay/checkout?plan=pack" data-shipsite-checkout="" data-product="pack">Get Credit pack — $3.99 once</a>{" "}
      — 120 cloud generations that never expire. Start there if a season is all you need; go Pro when you want 500 a month.
    </p>
  );
  const entryFeature = (
    // One wrapper so the feature li's 2-column checkmark grid (1.25em + 1fr)
    // gets a single item: unwrapped, the anchor auto-placed into the
    // 1.25em column and squeezed to a few characters a line.
    <span>
      Entry offer first:{" "}
      <a href="/api/pay/checkout?plan=pack" data-shipsite-checkout="" data-product="pack">Get Credit pack — $3.99 once</a>{" "}
      — 120 cloud generations that never expire.
    </span>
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
            <PlanCard
              name={items[3]?.title ?? "Credit pack"}
              price="$3.99"
              period="once"
              terms={t.planPackTerms}
              features={items[3] ? [items[3].body] : undefined}
              action={checkout("pack", t.planPackAction)}
            />
            <PlanCard
              name={items[1]?.title ?? "Pro"}
              price="$7"
              period="per month"
              terms={t.planProTerms}
              features={[entryFeature, ...(items[1] ? [items[1].body] : [])]}
              featured
              billing="month"
              action={checkout("pro", t.planProAction)}
            />
            <PlanCard
              name={items[2]?.title ?? "Pro yearly"}
              price="$5.83"
              period="per month"
              terms={t.planYearlyTerms}
              features={[entryFeature, ...(items[2] ? [items[2].body] : [])]}
              billing="year"
              action={checkout("pro-annual", t.planYearlyAction)}
            />
          </Plans>
          <p className="ss-note ss-billing-portal">
            Already paying?{" "}
            <a href="/api/pay/portal" data-shipsite-billing-portal="">Manage or cancel your plan</a>{" "}
            in the billing portal — cancelling stops the next charge and keeps your credits to the end of the period.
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
