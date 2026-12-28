// The home page: the tool's own page. First screen = the h1 and the song
// maker (the comp's drawing); below it the short answer, then the questions
// a visitor asks in order — what it is, how it works, the answers, and the
// way back to the tool. Copy comes verbatim from content/home.json.

import type { ReactNode } from "react";
import { Faq, HeroTool, inline, Points, Section } from "../Layout";
import { SiteFooter, SiteHeader } from "../site/SiteChrome";
import { uiStringsFor } from "../../lib/ui-strings";
import { LandingTable } from "./LandingTable";
import type { NativeRouteProps } from "./registry";
import SongMaker from "./SongMaker";
import { SampleFillButton } from "./SampleFillButton";
import { relLabelFor, styleLabelFor } from "../../lib/ui-strings";
import { CandlesFigure } from "./CandlesFigure";

export default function HomePage({ content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  const ctas = content.ctas ?? [];
  // The strategy commits to showing when the page was last checked and
  // refreshed: the date the content was last reviewed, from the page's own
  // schema (top level, or the graph's main entity), reads next to the tool.
  const schema = (content as {
    schema?: { dateModified?: string; "@graph"?: Array<{ "@type"?: string | string[]; dateModified?: string }> };
  }).schema;
  const updated = schema?.dateModified
    ?? schema?.["@graph"]?.find((node) => (Array.isArray(node["@type"]) ? node["@type"] : [node["@type"]]).includes("SoftwareApplication"))?.dateModified;
  const faq = content.faq ?? [];

  // Sections render in the content array's order. Steps become the numbered
  // steps, items become points with the candle figure beside them, the faq
  // section carries the page's FAQ items, and the remaining (last) section
  // is the closing band with the content's own call-to-action links.
  const body: ReactNode[] = [];
  let closingNode: ReactNode = null;
  // The candle figure illustrates one items section, not each of them: the
  // first keeps it, the rest read beside their own tables and points (the
  // page stays one screen shorter for it).
  let figureUsed = false;
  content.sections.forEach((section) => {
    if (section.steps) {
      body.push(
        <Section key={section.id} id={section.id} title={section.title} lead={section.body}
          // Landing point for the scanning eye: the same three steps at a
          // glance, drawn as a small flow card. Duplicated content, so it
          // stays out of the accessibility tree; the list below is the real
          // one.
          aside={
            <div className="ss-aside-card" aria-hidden="true">
              <ol className="ss-glance">
                {section.steps.map((step, index) => (
                  <li key={step.title}>
                    <span className="ss-glance-num">{index + 1}</span>
                    <span>{step.title}</span>
                  </li>
                ))}
              </ol>
            </div>
          }>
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
    if (section.lyricLines) {
      // Verification example: the verse one line per row; the typed name
      // reads in the accent pill wherever it appears.
      const name = section.exampleName ?? "";
      body.push(
        <Section key={section.id} id={section.id} title={section.title} lead={section.body}>
          <div className="ss-lyric-sheet">
            {section.lyricLines.map((line, index) => {
              const parts = name && line.includes(name)
                ? line.split(name).flatMap((part, i, all) =>
                    i < all.length - 1
                      ? [part, <span key={i} className="ss-lyric-name">{name}</span>]
                      : [part],
                  )
                : [line];
              return (
                <p key={index} className="ss-verse">
                  <span>{parts}</span>
                </p>
              );
            })}
          </div>
        </Section>,
      );
      return;
    }
    if (section.items) {
      body.push(
        <Section key={section.id} id={section.id} title={section.title} lead={section.body} className={figureUsed ? "ss-narrow" : undefined} aside={figureUsed ? undefined : <CandlesFigure />}>
          <Points items={section.items.map((item) => ({ title: item.title, text: item.body }))} />
          {section.items.some((item) => item.title.startsWith("One tune")) ? (
            <LandingTable
              caption="The four lines — the name takes the third"
              columns={["Line", "Words"]}
              rows={[
                ["1", "Happy birthday to you"],
                ["2", "Happy birthday to you"],
                ["3", "Happy birthday dear [name]"],
                ["4", "Happy birthday to you"],
              ]}
            />
          ) : null}
        </Section>,
      );
      figureUsed = true;
      return;
    }
    if (section.samples) {
      // Hear-the-difference cards: each sample shows its style and who it is
      // for, and "Make one like this" back-fills both into the tool above.
      body.push(
        <Section key={section.id} id={section.id} title={section.title} lead={section.body}>
          <div className="ss-sample-grid">
            {section.samples.map((sample) => (
              <div key={sample.name} className="ss-sample-card">
                <p className="ss-sample-name">{sample.name}</p>
                <p className="ss-sample-meta">
                  {styleLabelFor(t, sample.style)} · {relLabelFor(t, sample.who)}
                </p>
                <SampleFillButton t={t} name={sample.name} style={sample.style} who={sample.who} />
              </div>
            ))}
          </div>
        </Section>,
      );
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
    closingNode = (
      <Section key={section.id} id={section.id} className="ss-closing" band title={section.title} lead={section.body}>
        <div className="ss-closing-action">
          {ctas.map((cta) => (
            <a
              key={cta.href}
              className={cta.primary ? "ss-primary" : "ss-quiet-link"}
              href={cta.href}
            >
              {cta.label}
            </a>
          ))}
        </div>
      </Section>
    );
  });

  return (
    <>
      <SiteHeader config={config} />
      <main id="main">
        <HeroTool
          title={content.h1}
          // The short answer under the tool: the page's own lede plus the
          // free-preview microcopy, so the first screen's explanation lives
          // below the tool, not above it.
          intro={
            <>
              <p>{inline(content.heroText)}</p>
              <p className="ss-micro">{t.singMicro}</p>
            </>
          }
        >
          {content.heroHint ? <p className="ss-hint">{content.heroHint}</p> : null}
          <SongMaker uiStrings={t} initialName="Mateo" initialStyle="classic" />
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
