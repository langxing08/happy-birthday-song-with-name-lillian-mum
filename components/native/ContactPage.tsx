// /contact/ — the page's one job: a message reaches the owner. The working
// form sits where the eye lands; what to write, how to write it usefully and
// what the site cannot help with sit beside it in the approved prose,
// sections in the content's order.

import { Fragment } from "react";
import { inline, Section } from "../Layout";
import ContactForm from "./ContactForm";
import { MessageSketch } from "./MessageSketch";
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
  sections?: TopicSection[];
  schema?: { dateModified?: string };
};

export default function ContactPage({ content, config }: { content: PageContent; config: SiteConfig }) {
  const t = uiStringsFor(config.language);
  const doc = content as unknown as ContactContent;
  const sections = doc.sections ?? [];
  return (
    <>
    <SiteHeader config={config} />
    <main id="main">
      <Section id="opening" title={doc.h1 ?? doc.title} level={1} lead={doc.heroText || undefined}>
        {doc.schema?.dateModified ? (
          <p className="ss-doc-updated">
            {t.legalUpdated}{" "}
            <time dateTime={doc.schema.dateModified}>{doc.schema.dateModified}</time>
          </p>
        ) : null}
      </Section>
      <div className="ss-contact-grid">
        <div className="ss-contact-card">
          <h2>{t.contactFormTitle}</h2>
          <p className="ss-contact-lead">{t.contactFormLead}</p>
          <ContactForm t={t} />
        </div>
        <article className="ss-contact-topics">
          {sections.map((section) => (
            <Fragment key={section.id}>
              <section id={section.id} className="ss-contact-topic">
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
              {section.id === "what-to-write" ? <MessageSketch /> : null}
            </Fragment>
          ))}
        </article>
      </div>
    </main>
    <SiteFooter config={config} />
    </>
  );
}
