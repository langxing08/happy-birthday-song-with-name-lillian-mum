// /about-happy-birthday-song-with-name/ — the explainer guide, the
// /how-to-make-a-birthday-song-with-name/ family's newest editorial page:
// where the song comes from, who owns it now, the two ways a name gets
// sung, what our generator does, the uses, free vs paid studio and the
// questions. Copy verbatim from
// content/about-happy-birthday-song-with-name.json, sections in array
// order; bodies carry inline markdown links, which Section's lead and the
// point list keep as links (inline()).

import type { ReactNode } from "react";
import { Faq, Points, Section } from "../Layout";
import { SiteFooter, SiteHeader } from "../site/SiteChrome";
import { uiStringsFor } from "../../lib/ui-strings";
import type { NativeRouteProps } from "./registry";

type GuideSection = {
  id?: string;
  title?: string;
  body?: string;
  items?: { title?: string; body?: string }[];
};

export default function AboutHappyBirthdaySongWithNamePage({ content, config, route }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  const ctas = content.ctas ?? [];
  const faq = content.faq ?? [];
  const sections = (content.sections ?? []) as GuideSection[];
  const primary = ctas.find((cta) => cta.primary) ?? ctas[0];
  const updated = route.lastModified;

  const body: ReactNode[] = [];
  sections.forEach((section, index) => {
    const key = section.id ?? `section-${index}`;
    body.push(
      <Section key={key} id={section.id} title={section.title} lead={section.body}>
        {section.items ? (
          <Points items={section.items.map((item) => ({ title: item.title, text: item.body ?? "" }))} />
        ) : null}
      </Section>,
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
              <a className="ss-quiet-link" href="/happy-birthday-song-download-with-name/">Download the song with the name sung in it</a>
            </div>
          </Section>
        ) : null}
      </main>
      <SiteFooter config={config} />
    </>
  );
}
