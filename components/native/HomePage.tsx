// The home page: the tool's own page, composed to the approved drawing.
// First screen: the one compact h1 line and the song maker's cream stage
// card; the short answer sits under the tool. Below it, the questions this
// page answers in order, paired two by two as the drawing lays them out:
// how it works | the candles photograph beside "made on your device", then
// the two style cards | the Custom Lyrics prose, then the FAQ, then one
// closing action back at the tool. Sections render in content/home.json's
// array order; the drawing decides only how each shape is presented.

import type { ReactNode } from "react";
import { Container, Faq, HeroTool, inline, Points, Section } from "../Layout";
import { SiteFooter, SiteHeader } from "../site/SiteChrome";
import { uiStringsFor } from "../../lib/ui-strings";
import type { NativeRouteProps } from "./registry";
import SongMaker from "./SongMaker";
import { CandlesFigure } from "./CandlesFigure";

type AnySection = {
  id: string;
  title?: string;
  body?: string;
  steps?: Array<{ title: string; body: string }>;
  items?: Array<{ title: string; body: string }>;
};

export default function HomePage({ content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  const ctas = content.ctas ?? [];
  const faq = content.faq ?? [];

  // The faq section carries the page's FAQ items; every other section
  // becomes one block of the pair of rows under the tool.
  const rows: ReactNode[][] = [];
  let current: ReactNode[] = [];
  let faqNode: ReactNode = null;

  (content.sections as AnySection[]).forEach((section) => {
    if (section.id === "faq") {
      faqNode = (
        <Section key={section.id} id={section.id} title={section.title} lead={section.body}>
          <Faq items={faq} />
        </Section>
      );
      return;
    }

    let block: ReactNode;
    if (section.id === "made-on-your-device") {
      // The site's one real photograph (Mikhail Nilov via Pexels), set as
      // the attributed full-column figure the drawing gives this section,
      // with the section's own points under it.
      block = (
        <div id={section.id} className="ss-col">
          <h2>{section.title}</h2>
          <p className="ss-col-lead">{inline(section.body ?? "")}</p>
          <figure className="ss-photo-figure">
            <img
              src="/images/party-table-candles.png"
              alt="A woman leaning in to blow out lit birthday candles on a strawberry cake at a restaurant table, a man beside her smiling"
              loading="lazy"
            />
            <figcaption>
              The moment the song is for. Photo: Mikhail Nilov via Pexels, free to use under the Pexels licence.
            </figcaption>
          </figure>
          {section.items ? (
            <Points
              items={section.items.map((item) => ({ key: item.title, title: item.title, text: item.body }))}
            />
          ) : null}
        </div>
      );
    } else if (section.steps) {
      // The walk-through: plain numbers at text size, not padded labels.
      block = (
        <div id={section.id} className="ss-col">
          <h2>{section.title}</h2>
          <p className="ss-col-lead">{inline(section.body ?? "")}</p>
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
        </div>
      );
    } else if (section.items) {
      // The two styles: cards on the quiet cream step, the funny card
      // carrying its link to the funny generator.
      block = (
        <div id={section.id} className="ss-col">
          <h2>{section.title}</h2>
          <p className="ss-col-lead">{inline(section.body ?? "")}</p>
          <div className="ss-row-cards">
            {section.items.map((item) => (
              <article key={item.title} className="ss-aside-card ss-style-card">
                <h3>{item.title}</h3>
                <p>{inline(item.body)}</p>
              </article>
            ))}
          </div>
        </div>
      );
    } else {
      // Prose-only section (Custom Lyrics): title and its paragraphs.
      block = (
        <div id={section.id} className="ss-col ss-col-prose">
          <h2>{section.title}</h2>
          <p className="ss-col-lead">{inline(section.body ?? "")}</p>
        </div>
      );
    }

    current.push(block);
    if (current.length === 2) {
      rows.push(current);
      current = [];
    }
  });
  if (current.length) rows.push(current);

  return (
    <>
      <SiteHeader config={config} />
      <main id="main">
        <HeroTool
          title={content.h1}
          // The short answer under the tool: the page's own lede. (The
          // free-preview microcopy lives inside the tool, under its button —
          // not repeated here.)
        >
          <SongMaker t={t} />
        </HeroTool>
        {rows.map((pair, index) => (
          <Container
            key={index}
            className={`ss-row ${index === 1 ? "ss-row-wide" : "ss-row-even"}`}
          >
            {pair}
          </Container>
        ))}
        {faqNode}
        {/* The closing: the content's own calls to action, the primary one
            scrolling back to the tool on this page. */}
        <Section band className="ss-actions-band" id="make-your-song">
          <div className="ss-actions-row">
            {ctas.map((cta, index) => (
              <a
                key={cta.label}
                className={cta.primary ? "ss-primary ss-cta-link" : "ss-quiet-link"}
                href={cta.primary ? "#song-maker" : cta.href}
                data-shipsite-cta={index === 0 ? "home-closing" : undefined}
              >
                {cta.label}
              </a>
            ))}
          </div>
        </Section>
      </main>
      <SiteFooter config={config} />
    </>
  );
}
