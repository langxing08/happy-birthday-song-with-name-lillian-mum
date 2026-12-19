// /funny-birthday-song/ — the funny variant's guide. The plan draws it as an
// editorial page: verse ideas by recipient in a record table, how to make one
// as numbered steps, verses to write your own, then the FAQ. The guide never
// embeds the whole tool again — the sticky aside beside the table is the one
// way into the funny generator, and the page closes on that same action.
// Copy verbatim from content/funny-birthday-song.json, sections in array
// order; the record table states its checked date once, beside itself.

import type { ReactNode } from "react";
import { Faq, inline, Points, Section } from "../Layout";
import { SiteFooter, SiteHeader } from "../site/SiteChrome";
import { uiStringsFor } from "../../lib/ui-strings";
import { LandingTable } from "./LandingTable";
import type { NativeRouteProps } from "./registry";

type GuideTable = {
  caption?: string;
  columns?: string[];
  headers?: string[];
  lastCheckedAt?: string;
  rows?: unknown[];
};

type GuideSection = {
  id?: string;
  title?: string;
  body?: string;
  steps?: { title: string; body?: string }[];
  items?: { title?: string; body?: string }[];
  table?: GuideTable;
};

export default function FunnyBirthdaySongPage({ content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  const ctas = content.ctas ?? [];
  const faq = content.faq ?? [];
  const sections = (content.sections ?? []) as GuideSection[];
  const primary = ctas.find((cta) => cta.primary) ?? ctas[0];
  const updated = (content as { schema?: { dateModified?: string } }).schema?.dateModified;

  // The table copy may carry either arrays or named records; the internal
  // bookkeeping keys (recordKey, observedAt) never render as cells.
  const cells = (row: unknown, headers: string[]): string[] => {
    if (Array.isArray(row)) return row.map((cell) => String(cell ?? ""));
    const record = row as Record<string, unknown>;
    // The draft's records carry their visible text in "cells"; the other
    // keys (recordKey, status, observedAt) are internal bookkeeping.
    if (Array.isArray(record.cells)) {
      return (record.cells as unknown[]).map((cell) => String(cell ?? ""));
    }
    let values = headers.map((header) => record[header]);
    if (values.some((value) => value === undefined || value === null)) {
      values = Object.entries(record)
        .filter(([key]) => key !== "recordKey" && key !== "observedAt" && key !== "status" && key !== "cells")
        .map(([, value]) => value);
    }
    return values.map((value) => String(value ?? ""));
  };

  const tableNode = (section: GuideSection): ReactNode => {
    const table = section.table as GuideTable;
    const columns = table.columns ?? table.headers ?? [];
    const rows = table.rows ?? [];
    const headerRow =
      columns.length > 0
        ? columns
        : rows.length && !Array.isArray(rows[0])
          ? Object.keys(rows[0] as Record<string, unknown>).filter(
              (key) => key !== "recordKey" && key !== "observedAt" && key !== "status" && key !== "cells",
            )
          : [];
    const checked =
      table.lastCheckedAt ??
      (rows.length && !Array.isArray(rows[0])
        ? ((rows[0] as Record<string, unknown>).observedAt as string | undefined)
        : undefined);
    return (
      <Section id={section.id} title={section.title} lead={section.body}>
        <figure className="ss-figure ss-table-figure">
          <div className="ss-scroll">
            <table>
              {table.caption ? <caption>{table.caption}</caption> : null}
              <thead>
                <tr>
                  {headerRow.map((header) => (
                    <th key={header} scope="col">{header}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row, rowIndex) => (
                  <tr key={rowIndex}>
                    {cells(row, headerRow).map((cell, cellIndex) =>
                      cellIndex === 0 ? (
                        <th key={cellIndex} scope="row">{cell}</th>
                      ) : (
                        <td key={cellIndex}>{cell}</td>
                      ),
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {checked ? (
            <figcaption className="ss-table-note">
              {t.tableChecked} <time dateTime={checked}>{checked}</time>
            </figcaption>
          ) : null}
        </figure>
      </Section>
    );
  };

  // Sections render in the content array's order; the record-table section
  // sits in the guide grid with the sticky way-in beside it.
  const body: ReactNode[] = [];
  sections.forEach((section, index) => {
    const key = section.id ?? `section-${index}`;
    if (section.table) {
      body.push(
        <div key={key} className="ss-guide-grid">
          <article className="ss-guide-main">{tableNode(section)}</article>
          <aside className="ss-guide-aside">
            <div className="ss-aside-card">
              <h2>{t.guideAsideTitle}</h2>
              <p>{t.guideAsideBody}</p>
              {primary ? (
                <a className="ss-primary" href={primary.href}>{primary.label}</a>
              ) : null}
              <p className="ss-aside-more">
                Prefer the plain song? Read the full{" "}
                <a href="/happy-birthday-song-lyrics-with-name/">happy birthday song with name lyrics</a>.
              </p>
              <p className="ss-aside-more">
                Starting from scratch? Follow{" "}
                <a href="/how-to-make-a-birthday-song-with-name/">how to make a birthday song with a name</a>, step by step.
              </p>
            </div>
          </aside>
        </div>,
      );
      return;
    }
    if (section.steps) {
      body.push(
        <Section key={key} id={section.id} title={section.title} lead={section.body}>
          <ol className="ss-steps">
            {section.steps.map((step, stepIndex) => (
              <li key={step.title}>
                <span className="ss-step-num" aria-hidden="true">{stepIndex + 1}</span>
                <div>
                  <h3>{step.title}</h3>
                  <p>{inline(step.body ?? "")}</p>
                </div>
              </li>
            ))}
          </ol>
        </Section>,
      );
      return;
    }
    if (section.items) {
      body.push(
        <Section key={key} id={section.id} title={section.title} lead={section.body}>
          <Points items={section.items.map((item) => ({ title: item.title, text: item.body ?? "" }))} />
          {section.items.some((item) => item.title === "Keep the meter") ? (
            <LandingTable
              caption={"Does the line fit the tune? Lines of about six syllables do."}
              columns={["Line to sing", "About six syllables?", "Verdict"]}
              rows={[
                ["\u201cYou're older than the wifi\u201d", "Yes", "Fits"],
                ["\u201cYou have aged remarkably since last December\u201d", "No", "Does not fit"],
              ]}
            />
          ) : null}
        </Section>,
      );
      return;
    }
    body.push(
      <Section key={key} id={section.id} title={section.title} lead={section.body}>
        {section.id === "faq" && faq.length ? <Faq items={faq} /> : null}
      </Section>,
    );
  });

  // The guide's own answers, rendered even when the content keeps the FAQ as
  // a separate key with no matching section (the frozen copy stores it there).
  if (faq.length && !sections.some((s) => s.id === "faq")) {
    body.push(
      <Section key="faq" id="faq" title="Questions people ask">
        <Faq items={faq} />
      </Section>,
    );
  }

  // Related guides render on every layout of this page: the aside card that
  // also carries them only appears beside the record table.
  body.push(
    <Section key="related-guides" id="related-guides" title="Related guides">
      <p className="ss-aside-more">
        Starting from scratch? Follow{" "}
        <a href="/how-to-make-a-birthday-song-with-name/">how to make a birthday song with a name</a>, step by step — free, in your browser.
      </p>
    </Section>,
  );

  return (
    <>
      <SiteHeader config={config} />
      <main id="main">
        <Section id="opening" title={content.h1 ?? content.title} level={1} lead={content.heroText}>
          {ctas.length ? (
            <div className="ss-cta-row">
              {ctas.map((cta) => (
                <a key={cta.href} className={cta.primary ? "ss-primary" : "ss-quiet-link"} href={cta.href}>
                  {cta.label}
                </a>
              ))}
            </div>
          ) : null}
          {updated ? (
            <p className="ss-doc-updated">
              {t.legalUpdated} <time dateTime={updated}>{updated}</time>
            </p>
          ) : null}
        </Section>
        <article>{body}</article>
        {primary ? (
          <Section id="get-yours" className="ss-closing" band>
            <div className="ss-guide-closing">
              <a className="ss-primary" href={primary.href}>{primary.label}</a>
            </div>
          </Section>
        ) : null}
      </main>
      <SiteFooter config={config} />
    </>
  );
}
