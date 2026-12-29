// The legal documents (privacy, terms, aup, cookies, refund): one plain,
// readable document system — a compact headline hero, the sections in the
// content's own order (prose, titled items, or the one packs table), the
// page's own call to action, and the quiet way back to the tool. Each route's
// own file passes its approved copy; nothing here adds or drops a word.

import type { ReactNode } from "react";
import { inline, Points, Section } from "../Layout";
import { uiStringsFor } from "../../lib/ui-strings";
import type { PageContent } from "../../lib/content";

type DocItem = { title?: string; body?: string };
type DocTable = {
  caption: string;
  columns: string[];
  rows: { cells: string[]; recordKey?: string; observedAt?: string; status?: string }[];
  lastCheckedAt?: string;
};
type DocSection = {
  id: string;
  title: string;
  body?: string;
  items?: DocItem[];
  table?: DocTable;
};
type DocContent = {
  title: string;
  h1?: string;
  heroText?: string;
  ctas?: { label: string; href: string; primary?: boolean }[];
  sections?: DocSection[];
  schema?: { dateModified?: string };
};

/** Body prose as real paragraphs; markdown links stay links via inline(). */
function Prose({ text }: { text?: string }): ReactNode {
  if (!text) return null;
  const paras = text.split(/\n{2,}/).filter((part) => part.trim());
  return (
    <>
      {paras.map((part, index) => (
        <p key={index}>{inline(part)}</p>
      ))}
    </>
  );
}

export function LegalDoc({ content, language }: { content: PageContent; language: string }) {
  const t = uiStringsFor(language);
  const doc = content as unknown as DocContent;
  const updated = doc.schema?.dateModified;
  const sections = doc.sections ?? [];
  const ctas = doc.ctas ?? [];
  const primaryCta = ctas.find((cta) => cta.primary) ?? ctas[0];
  return (
    <main id="main">
      <header className="ss-article-hero">
          <div className="ss-article-hero-inner">
            <h1>{doc.h1 ?? doc.title}</h1>
            {doc.heroText ? <p className="ss-article-lead">{inline(doc.heroText)}</p> : null}
            {updated ? (
              <p className="ss-doc-updated">
                {t.legalUpdated} <time dateTime={updated}>{updated}</time>
              </p>
            ) : null}
            {primaryCta ? (
              <p className="ss-article-cta">
                <a className="ss-primary" href={primaryCta.href}>
                  {primaryCta.label}
                </a>
              </p>
            ) : null}
          </div>
        </header>

        <article>
          {sections.map((section) => (
            <Section key={section.id} id={section.id} title={section.title} className="ss-narrow">
              <Prose text={section.body} />
              {section.table ? (
                <>
                  <div className="ss-scroll">
                    <table className="ss-doc-table">
                      <caption>{section.table.caption}</caption>
                      <thead>
                        <tr>
                          {section.table.columns.map((col) => (
                            <th key={col} scope="col">
                              {col}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {section.table.rows.map((row, index) => (
                          <tr key={row.recordKey ?? `row-${index}`}>
                            {row.cells.map((cell, i) => (
                              <td key={i}>{inline(cell)}</td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {section.table.lastCheckedAt ? (
                    <p className="ss-doc-checked">
                      {t.docTableChecked}{" "}
                      <time dateTime={section.table.lastCheckedAt}>
                        {section.table.lastCheckedAt}
                      </time>
                    </p>
                  ) : null}
                </>
              ) : null}
              {section.items?.length ? (
                <Points
                  items={section.items.map((item) => ({ title: item.title, text: item.body }))}
                />
              ) : null}
            </Section>
          ))}
          <p className="ss-doc-back">
            <a href="/">{t.backToTool}</a>
          </p>
        </article>
    </main>
  );
}
