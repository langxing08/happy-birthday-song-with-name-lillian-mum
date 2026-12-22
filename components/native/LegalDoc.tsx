// The legal documents (privacy, terms, cookies). The plan drew all three the
// same way — a plain, readable document in the site's chrome, type and
// palette — so they share this one document renderer, and each route's own
// file passes its approved copy. Sections render in the content's order.

import { Faq, Section } from "../Layout";
import { uiStringsFor } from "../../lib/ui-strings";
import type { PageContent } from "../../lib/content";

type DocContent = {
  title: string;
  h1?: string;
  heroText?: string;
  sections?: { id: string; title: string; body?: string }[];
  ctas?: { label: string; href: string; primary?: boolean }[];
  faq?: { question: string; answer: string }[];
  schema?: { dateModified?: string };
};

export function LegalDoc({ content, language }: { content: PageContent; language: string }) {
  const t = uiStringsFor(language);
  const doc = content as unknown as DocContent;
  const updated = doc.schema?.dateModified;
  const ctas = doc.ctas ?? [];
  const faq = doc.faq ?? [];
  return (
    <main id="main">
      <article className="ss-doc">
      <Section
        id="about"
        title={doc.h1 ?? doc.title}
        level={1}
        lead={doc.heroText || undefined}
      >
        {updated ? (
          <p className="ss-doc-updated">
            {t.legalUpdated}{" "}
            <time dateTime={updated}>{updated}</time>
          </p>
        ) : null}
        {ctas.length ? (
          <div className="ss-cta-row">
            {ctas.map((cta) => (
              <a key={cta.href} className={cta.primary ? "ss-primary" : "ss-quiet-link"} href={cta.href}>
                {cta.label}
              </a>
            ))}
          </div>
        ) : null}
      </Section>
      {(doc.sections ?? []).map((section) => (
        <Section key={section.id} id={section.id} title={section.title} lead={section.body} />
      ))}
      {faq.length ? (
        <Section key="faq" title={t.faqTitle}>
          <Faq items={faq} />
        </Section>
      ) : null}
      <p className="ss-doc-back">
        <a href="/">{t.backToTool}</a>
      </p>
      </article>
    </main>
  );
}
