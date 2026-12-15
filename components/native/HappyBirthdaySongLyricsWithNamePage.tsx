// /happy-birthday-song-lyrics-with-name/ — the lyrics-with-name guide, the
// /funny-birthday-song/ family's third editorial page: the full lyric with the
// name woven through it, verse templates by recipient, how to personalize,
// then the copyright answer and the questions. The lyric stanzas render their
// own line breaks (the kit's variant-card grid); the templates keep their
// inline " / " runs. Copy verbatim from
// content/happy-birthday-song-lyrics-with-name.json, sections in array order.

import type { ReactNode } from "react";
import { Faq, inline, Points, Section } from "../Layout";
import { SiteFooter, SiteHeader } from "../site/SiteChrome";
import { uiStringsFor } from "../../lib/ui-strings";
import type { NativeRouteProps } from "./registry";

type GuideSection = {
  id?: string;
  title?: string;
  body?: string;
  items?: { title?: string; body?: string }[];
};

export default function HappyBirthdaySongLyricsWithNamePage({ content, config, route }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  const ctas = content.ctas ?? [];
  const faq = content.faq ?? [];
  const sections = (content.sections ?? []) as GuideSection[];
  const primary = ctas.find((cta) => cta.primary) ?? ctas[0];
  const updated = route.lastModified;

  // A section whose items are lyric stanzas (the copy carries real "\n" line
  // breaks) renders as cards that keep those breaks; every other item list is
  // the kit's point list.
  const isLyricSheet = (section: GuideSection) => section.id === "full-lyrics";

  const body: ReactNode[] = [];
  sections.forEach((section, index) => {
    const key = section.id ?? `section-${index}`;
    if (section.items && isLyricSheet(section)) {
      body.push(
        <Section key={key} id={section.id} title={section.title} lead={section.body}>
          <div className="ss-var-grid">
            {section.items.map((item) => (
              <article key={item.title} className="ss-var-card">
                <h3>{item.title}</h3>
                <p style={{ whiteSpace: "pre-line" }}>{inline(item.body)}</p>
              </article>
            ))}
          </div>
        </Section>,
      );
      return;
    }
    if (section.items) {
      body.push(
        <Section key={key} id={section.id} title={section.title} lead={section.body}>
          <Points items={section.items.map((item) => ({ title: item.title, text: item.body ?? "" }))} />
        </Section>,
      );
      return;
    }
    body.push(
      <Section key={key} id={section.id} title={section.title} lead={section.body} />,
    );
  });

  // The content's questions render after the sections, under the shared FAQ
  // heading the other guide pages use.
  if (faq.length) {
    body.push(
      <Section key="faq" title={t.faqTitle}>
        <Faq items={faq} />
      </Section>,
    );
  }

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
