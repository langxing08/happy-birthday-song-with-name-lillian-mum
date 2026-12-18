// /funny-birthday-song-generator/: the home's real song card, preset to the
// Funny style (the comp's drawing), with the variant's own copy — the preset
// steps, then when funny fits, then the questions, and the closing actions
// back to the card. Copy comes verbatim from
// content/funny-generator.json.

import type { ReactNode } from "react";
import { Faq, HeroTool, inline, Section } from "../Layout";
import { SiteFooter, SiteHeader } from "../site/SiteChrome";
import { uiStringsFor } from "../../lib/ui-strings";
import type { NativeRouteProps } from "./registry";

export default function FunnyBirthdaySongGeneratorPage({ content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  const ctas = content.ctas ?? [];
  const faq = content.faq ?? [];
  // The strategy commits to showing when the page was last checked and
  // refreshed: the date the content was last reviewed, from the page's own
  // schema (top level, or the graph's main entity), reads next to the tool.
  const schema = (content as {
    schema?: { dateModified?: string; "@graph"?: Array<{ "@type"?: string | string[]; dateModified?: string }> };
  }).schema;
  const updated = schema?.dateModified
    ?? schema?.["@graph"]?.find((node) => (Array.isArray(node["@type"]) ? node["@type"] : [node["@type"]]).includes("SoftwareApplication"))?.dateModified;

  const body: ReactNode[] = [];
  content.sections.forEach((section) => {
    // The preset's steps: how the funny setting changes the same tool.
    if (section.steps) {
      body.push(
        <Section key={section.id} id={section.id} title={section.title} lead={section.body}>
          <ol className="ss-steps">
            {section.steps.map((step, index) => (
              <li key={step.title}>
                <span className="ss-step-num" aria-hidden="true">{index + 1}</span>
                <div>
                  <h3>{step.title}</h3>
                  <p>{inline(step.body)}</p>
                </div>
              </li>
            ))}
          </ol>
        </Section>,
      );
      return;
    }
    // When-funny: three plain cards (great for, skip it for, make it land).
    if (section.items) {
      body.push(
        <Section key={section.id} id={section.id} title={section.title} lead={section.body}>
          <div className="ss-var-grid">
            {section.items.map((item) => (
              <article key={item.title} className="ss-var-card">
                <h3>{item.title}</h3>
                <p>{inline(item.body)}</p>
              </article>
            ))}
          </div>
        </Section>,
      );
      return;
    }
    // Any other approved section renders in place, so copy is never dropped.
    body.push(<Section key={section.id} id={section.id} title={section.title} lead={section.body} />);
  });

  return (
    <>
      <SiteHeader config={config} />
      <main id="main">
        <article>
          <HeroTool id="song-maker" title={content.h1} intro={content.heroText}>
            {/* The tool lives on the home page (/#song-maker); this guide
                teaches the task and hands the reader there with one CTA. */}
            <div className="ss-closing-action">
              <a className="ss-primary" href="/#song-maker">
                {ctas.find((cta) => cta.primary)?.label}
              </a>
            </div>
          </HeroTool>
          {updated ? (
            <p className="ss-doc-updated ss-home-updated">
              {t.legalUpdated} <time dateTime={updated}>{updated}</time>
            </p>
          ) : null}
          {body}
          {faq.length ? (
            <Section id="faq" title="Questions about the funny generator">
              <Faq items={faq} />
            </Section>
          ) : null}
          {/* The comp's closing actions: one path to the tool's own page. */}
          <Section id="actions" className="ss-closing" band>
            <div className="ss-closing-action">
              {ctas.map((cta) => (
                <a
                  key={cta.href}
                  className={cta.primary ? "ss-primary" : "ss-quiet-link"}
                  href={cta.href === "/funny-birthday-song-generator/" ? "/#song-maker" : cta.href}
                >
                  {cta.label}
                </a>
              ))}
            </div>
          </Section>
        </article>
      </main>
      <SiteFooter config={config} />
    </>
  );
}
