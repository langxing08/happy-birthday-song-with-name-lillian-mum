// /how-to-make-a-birthday-song-with-name/ — the how-to guide. Its reader
// wants the steps, in order, with the worked example beside them: a compact
// opening, the three checked steps (plainly numbered at text size), the
// spelling tips, the quiet $6 custom-song panel that hands the big-version
// reader to pricing, the questions, and one closing action back at the
// maker. The guide links; it never carries the tool again. Copy verbatim
// from content/how-to.json, sections in array order.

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
  steps?: { title?: string; body?: string }[];
};

/** Body prose as real paragraphs; markdown links stay links (inline()). */
function Prose({ text }: { text?: string }) {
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

export default function HowToMakeABirthdaySongWithNamePage({ content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  const faq = (content.faq ?? []) as { question: string; answer: string }[];
  const sections = (content.sections ?? []) as GuideSection[];
  const ctas = (content.ctas ?? []) as { label: string; href: string; primary?: boolean }[];
  const primaryCta = ctas.find((cta) => cta.primary) ?? ctas[0];

  return (
    <>
      <SiteHeader config={config} />
      <main id="main">
        <header className="ss-article-hero">
          <div className="ss-article-hero-inner">
            <h1>{content.h1}</h1>
            <p className="ss-article-lead">{inline(content.heroText)}</p>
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
          {sections.map((section, index) => {
            const key = section.id ?? `section-${index}`;
            // The $6 studio version gets a quiet tone-step panel — the one
            // aside on the page, sitting between the steps and the FAQ.
            const quietPanel = section.id === "bigger-gift";
            return (
              <Section
                key={key}
                id={section.id}
                title={section.title}
                lead={section.steps || section.items?.length ? section.body : undefined}
                className="ss-narrow"
              >
                {section.steps?.length ? (
                  <ol className="ss-steps">
                    {section.steps.map((step, stepIndex) => (
                      <li key={step.title}>
                        <span className="ss-step-num" aria-hidden="true">
                          {stepIndex + 1}
                        </span>
                        <div>
                          <h3>{step.title}</h3>
                          <p>{inline(step.body)}</p>
                        </div>
                      </li>
                    ))}
                  </ol>
                ) : null}
                {section.items?.length ? (
                  <Points
                    items={section.items.map((item) => ({ title: item.title, text: item.body }))}
                  />
                ) : null}
                {!section.steps?.length && !section.items?.length ? (
                  quietPanel ? (
                    <aside className="ss-gift-note">
                      <Prose text={section.body} />
                    </aside>
                  ) : (
                    <Prose text={section.body} />
                  )
                ) : null}
              </Section>
            );
          })}

          {faq.length ? (
            <Section id="faq" title={t.faqTitle} className="ss-narrow">
              <Faq items={faq} />
            </Section>
          ) : null}
        </article>

        {primaryCta ? (
          <Section id="get-yours" className="ss-closing" band>
            <div className="ss-closing-action">
              <a className="ss-primary" href={primaryCta.href}>
                {primaryCta.label}
              </a>
            </div>
          </Section>
        ) : null}
      </main>
      <SiteFooter config={config} />
    </>
  );
}
