// /funny-birthday-song-generator/: the home's real song card, preset to the
// Funny style (the comp's drawing), with the variant's own copy — the steps
// and the example cards side by side on a desktop, then the questions and the
// way back to the card. Copy comes verbatim from
// content/funny-birthday-song-generator.json.

import type { ReactNode } from "react";
import { Faq, HeroTool, inline, Section } from "../Layout";
import { SiteFooter, SiteHeader } from "../site/SiteChrome";
import { uiStringsFor } from "../../lib/ui-strings";
import { LandingTable } from "./LandingTable";
import type { NativeRouteProps } from "./registry";
import SongMaker from "./SongMaker";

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
  const duo: ReactNode[] = [];
  let closingNode: ReactNode = null;

  content.sections.forEach((section) => {
    // The variant's steps and its example cards share one row (the drawing).
    if (section.id === "how-it-works" || section.id === "examples") {
      if (section.steps) {
        duo.push(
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
            <LandingTable
              caption="Classic vs funny: the words stay the same — the delivery carries the joke"
              columns={["What changes", "Classic", "Funny"]}
              rows={[
                ["Tempo", "Crawls politely", "Noticeably faster"],
                ["Rhythm", "Even, march-like beats", "Swings: long-short, long-short"],
                ["The name", "Straight", "Stretched over twice the notes"],
              ]}
            />
          </Section>,
        );
      } else if (section.items) {
        duo.push(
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
      }
      return;
    }
    if (section.id === "faq") {
      body.push(
        <Section key={section.id} id={section.id} title={section.title} lead={section.body}>
          {faq.length ? <Faq items={faq} /> : null}
        </Section>,
      );
      return;
    }
    // The last section is the closing band. Its one action says the tool's own
    // verb and lands on this page's tool, not on a page reload.
    closingNode = (
      <Section key={section.id} id={section.id} className="ss-closing" band title={section.title} lead={section.body}>
        <div className="ss-closing-action">
          {ctas.map((cta) => (
            <a
              key={cta.href}
              className={cta.primary ? "ss-primary" : "ss-quiet-link"}
              href={cta.href === "/funny-birthday-song-generator/" ? "#song-maker" : cta.href}
            >
              {cta.label}
            </a>
          ))}
          <a className="ss-quiet-link" href="/happy-birthday-song-lyrics-with-name/">
            Full lyrics with any name
          </a>
        </div>
      </Section>
    );
  });

  if (duo.length) {
    // The kit's own container: the two-up row reads from the same content
    // edge as every section, header and footer on the page.
    body.unshift(
      <div className="ss-container" key="ss-duo">
        <div className="ss-duo">{duo}</div>
      </div>,
    );
  }

  return (
    <>
      <SiteHeader config={config} />
      <main id="main">
        <HeroTool id="song-maker" title={content.h1} intro={content.heroText}>
          <SongMaker uiStrings={t} initialName="Uncle Ray" initialStyle="funny" />
        </HeroTool>
        {updated ? (
          <p className="ss-doc-updated ss-home-updated">
            {t.legalUpdated} <time dateTime={updated}>{updated}</time>
          </p>
        ) : null}
        {body}
        {closingNode}
      </main>
      <SiteFooter config={config} />
    </>
  );
}
