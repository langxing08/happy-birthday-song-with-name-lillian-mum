// /contact/ — one job: a message reaches the owner. The working form lands
// where the eye arrives (first on a phone, before any guidance), what to
// write and what the site cannot help with sit beside it, and the way back
// to the song maker closes the page. Copy verbatim from content/contact.json,
// sections in array order.

import { inline } from "../Layout";
import ContactForm from "./ContactForm";
import { SiteFooter, SiteHeader } from "../site/SiteChrome";
import { uiStringsFor } from "../../lib/ui-strings";
import type { PageContent } from "../../lib/content";
import type { SiteConfig } from "../../lib/site-config";

type TopicItem = { title?: string; body?: string };
type TopicSection = { id: string; title?: string; body?: string; items?: TopicItem[] };
type ContactContent = {
  title?: string;
  h1?: string;
  heroText?: string;
  ctas?: { label: string; href: string; primary?: boolean }[];
  sections?: TopicSection[];
};

export default function ContactPage({ content, config }: { content: PageContent; config: SiteConfig }) {
  const t = uiStringsFor(config.language);
  const doc = content as unknown as ContactContent;
  const sections = doc.sections ?? [];
  const ctas = doc.ctas ?? [];
  const primaryCta = ctas.find((cta) => cta.primary) ?? ctas[0];
  return (
    <>
      <SiteHeader config={config} />
      <main id="main">
        <header className="ss-article-hero">
          <div className="ss-article-hero-inner">
            <h1>{doc.h1 ?? doc.title}</h1>
            <p className="ss-article-lead">{inline(doc.heroText ?? "")}</p>
          </div>
        </header>

        <div className="ss-contact-grid">
          <div className="ss-contact-card">
            <h2>{t.contactFormTitle}</h2>
            <p className="ss-contact-lead">{t.contactFormLead}</p>
            <ContactForm t={t} />
          </div>
          <article className="ss-contact-topics">
            {sections.map((section) => (
              <section key={section.id} id={section.id} className="ss-contact-topic">
                <h2>{section.title}</h2>
                {section.body ? <p>{inline(section.body)}</p> : null}
                {section.items?.length ? (
                  <ul className="ss-contact-points">
                    {section.items.map((item, index) => (
                      <li key={item.title ?? index}>
                        <h3>{item.title}</h3>
                        <p>{inline(item.body)}</p>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </section>
            ))}
            {primaryCta ? (
              <p className="ss-article-cta">
                <a className="ss-primary" href={primaryCta.href}>
                  {primaryCta.label}
                </a>
              </p>
            ) : null}
          </article>
        </div>
      </main>
      <SiteFooter config={config} />
    </>
  );
}
