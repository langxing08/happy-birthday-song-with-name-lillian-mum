// /funny-birthday-song/ — the funny-birthday-song guide. Pure content in the
// site's chrome: the same header, footer, Section/Points/Faq kit and palette
// as the rest of the site. It renders its approved copy as written and hands
// the reader to the generator on the homepage, which already sings any name.

import { Faq, inline, Points, Section } from "../Layout";
import { SiteFooter, SiteHeader } from "../site/SiteChrome";
import { uiStringsFor } from "../../lib/ui-strings";
import type { PageContent } from "../../lib/content";
import type { SiteConfig } from "../../lib/site-config";

type GuideItem = { title?: string; body?: string };
type GuideSection = { id: string; title?: string; body?: string; items?: GuideItem[] };
type GuideCta = { label?: string; href?: string; primary?: boolean };
type GuideContent = {
  title?: string;
  h1?: string;
  heroText?: string;
  ctas?: GuideCta[];
  sections?: GuideSection[];
  faq?: { question?: string; answer?: string }[];
};

export default function FunnyBirthdaySongPage({ content, config }: { content: PageContent; config: SiteConfig }) {
  const t = uiStringsFor(config.language);
  const doc = content as unknown as GuideContent;
  const primaryCta = (doc.ctas ?? []).find((cta) => cta.primary) ?? (doc.ctas ?? [])[0];
  return (
    <>
      <SiteHeader config={config} />
      <main id="main">
        <article className="ss-doc">
          <Section
            id="opening"
            title={doc.h1 ?? doc.title}
            level={1}
            lead={doc.heroText || undefined}
          >
            {primaryCta?.label ? (
              <p className="ss-doc-cta">
                <a className="ss-button" href={primaryCta.href ?? "/"}>
                  {primaryCta.label}
                </a>
              </p>
            ) : null}
          </Section>
          {(doc.sections ?? []).map((section) => (
            <Section key={section.id} id={section.id} title={section.title} lead={section.body}>
              {section.items?.length ? (
                <Points
                  items={section.items.map((item, index) => ({
                    key: item.title ?? String(index),
                    title: item.title,
                    text: item.body ? inline(item.body) : undefined,
                  }))}
                />
              ) : null}
            </Section>
          ))}
          {doc.faq?.length ? (
            <Section id="faq" title={t.faqTitle}>
              <Faq
                items={doc.faq.map((entry, index) => ({
                  key: entry.question ?? String(index),
                  question: entry.question,
                  answer: entry.answer ? inline(entry.answer) : undefined,
                }))}
              />
            </Section>
          ) : null}
          <p className="ss-doc-back">
            <a href="/">{t.backToTool}</a>
          </p>
        </article>
      </main>
      <SiteFooter config={config} />
    </>
  );
}
