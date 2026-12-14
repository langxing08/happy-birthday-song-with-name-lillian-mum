// /pricing/ — the four plans and the one honest comparison. The visitor
// deciding whether to pay lands on prices first: every card shows its real
// number (Pro $7 a month, the yearly plan $5.83/mo against $70 billed once
// a year, the pack's one-time $3.99), and every paid card's button goes
// straight to that plan's own checkout. Copy verbatim from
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

  // Every paid plan's action is its own checkout link — the click is that
  // link, so the browser leaves for the plan's checkout at once, tagged for
  // the selling funnel. The free plan needs no checkout.
  const checkoutAction = (tier: string, label: string) => (
    <a
      className="ss-primary ss-plan-checkout"
      href={`/api/pay/checkout?plan=${tier}`}
      data-shipsite-checkout
      data-product={tier}
      data-shipsite-cta
      data-shipsite-moment="page"
      data-shipsite-offer={tier}
    >
      {label}
    </a>
  );

  const body: ReactNode[] = [];
  sections.forEach((section) => {
    if (section.id === "plans") {
      const items = section.items ?? [];
      body.push(
        <Section key={section.id} id={section.id} title={section.title} lead={section.body}>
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
              name={items[1]?.title ?? "Pro"}
              price="$7"
              period="per month"
              terms={t.planProTerms}
              features={items[1] ? [items[1].body] : undefined}
              featured
              billing="month"
              action={checkoutAction("pro", t.planProAction)}
            />
            <PlanCard
              name={items[2]?.title ?? "Pro yearly"}
              price="$5.83"
              period="per month"
              terms={t.planYearlyTerms}
              features={items[2] ? [items[2].body] : undefined}
              billing="year"
              action={checkoutAction("pro-annual", t.planYearlyAction)}
            />
            <PlanCard
              name={items[3]?.title ?? "Credit pack"}
              price="$3.99"
              period="once"
              terms={t.planPackTerms}
              features={items[3] ? [items[3].body] : undefined}
              action={checkoutAction("pack", t.planPackAction)}
            />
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
                {doc.ctas.map((cta) => (
                  <a key={cta.href} className="ss-quiet-link" href={cta.href}>{cta.label}</a>
                ))}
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
