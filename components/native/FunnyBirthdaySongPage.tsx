// /funny-birthday-song/ — the funny variant's own page. Same tool, same
// skeleton as home (shared language), but the song card arrives preset to
// the Funny style with a funny-suiting example name, so a visitor who came
// for the joke hears it one press earlier. Copy verbatim from
// content/funny-birthday-song.json; sections render in the content's order
// and the page ends back at the tool.

import type { ReactNode } from "react";
import { Faq, HeroTool, inline, Points, Section } from "../Layout";
import { SiteFooter, SiteHeader } from "../site/SiteChrome";
import { uiStringsFor } from "../../lib/ui-strings";
import { imageDerivatives } from "../../lib/images";
import type { NativeRouteProps } from "./registry";
import SongMaker from "./SongMaker";
import { CandlesFigure } from "./CandlesFigure";

export default function FunnyBirthdaySongPage({ content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  const ctas = content.ctas ?? [];
  const updated = (content as { schema?: { dateModified?: string } }).schema?.dateModified;
  const faq = content.faq ?? [];

  // Sections render in the content array's order. Steps become the numbered
  // steps, items become points with the candle figure beside them, the faq
  // section carries the page's FAQ items, and the remaining (last) section
  // is the closing band with the content's own call-to-action links.
  const body: ReactNode[] = [];
  let closingNode: ReactNode = null;
  content.sections.forEach((section) => {
    if (section.steps) {
      body.push(
        <Section
          key={section.id}
          id={section.id}
          title={section.title}
          lead={section.body}
          aside={
            <figure className="ss-figure">
              <picture>
                {(imageDerivatives("/images/singalong-candles.png")?.sources ?? []).map((source) => (
                  <source key={source.type} type={source.type} srcSet={source.srcSet} />
                ))}
                <img
                  src="/images/singalong-candles.png"
                  width={900}
                  height={500}
                  loading="lazy"
                  alt="A candle-lit singalong sheet, drawn in the site's berry and candle-gold illustration style"
                />
              </picture>
              <figcaption>
                The singalong sheet, candle-lit — drawn for this site; reuse it freely with credit.
              </figcaption>
            </figure>
          }
        >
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
    if (section.items) {
      body.push(
        <Section key={section.id} id={section.id} title={section.title} lead={section.body} aside={<CandlesFigure />}>
          <Points items={section.items.map((item) => ({ title: item.title, text: item.body }))} />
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
        <HeroTool id="song-maker" title={content.h1} intro={content.heroText}>
          <SongMaker uiStrings={t} initialName="Uncle Ray" initialStyle="funny" />
        </HeroTool>
        {updated ? (
          <p className="ss-doc-updated ss-home-updated">
            {t.legalUpdated} <time dateTime={updated}>{updated}</time>
          </p>
        ) : null}
        <article>{body}{closingNode}</article>
      </main>
      <SiteFooter config={config} />
    </>
  );
}
