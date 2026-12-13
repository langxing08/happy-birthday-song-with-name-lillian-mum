// The home page: the tool's own page. First screen = the h1 and the song
// maker (the comp's drawing); below it the short answer, then the questions
// a visitor asks in order — what it is, how it works, the answers, and the
// way back to the tool. Copy comes verbatim from content/home.json.

import type { ReactNode } from "react";
import { Faq, HeroTool, inline, Points, Section } from "../Layout";
import { SiteFooter, SiteHeader } from "../site/SiteChrome";
import { uiStringsFor } from "../../lib/ui-strings";
import type { NativeRouteProps } from "./registry";
import SongMaker from "./SongMaker";

/** The comp's candle illustration, drawn here in the site's palette. */
function CandlesFigure() {
  const candles = [
    { x: 100, h: 58 },
    { x: 190, h: 78 },
    { x: 280, h: 96 },
    { x: 370, h: 78 },
    { x: 460, h: 58 },
  ];
  return (
    <figure className="ss-figure">
      <svg
        className="ss-figure-art"
        viewBox="0 0 560 240"
        role="img"
        aria-label="Five lit birthday candles in the site's rose-red and ivory illustration style"
      >
        <rect x="40" y="196" width="480" height="26" rx="13" fill="var(--line)" />
        {candles.map((candle) => {
          const baseY = 194;
          const topY = baseY - candle.h;
          return (
            <g key={candle.x}>
              <rect x={candle.x - 14} y={topY} width={28} height={candle.h} rx={9} fill="#ffffff" stroke="var(--control-line)" strokeWidth={3} />
              <rect x={candle.x - 11} y={topY + 12} width={22} height={10} rx={3} fill="var(--accent)" opacity={0.85} />
              <line x1={candle.x} y1={topY - 8} x2={candle.x} y2={topY - 1} stroke="#5a4632" strokeWidth={2.5} />
              <path
                d={`M ${candle.x} ${topY - 34} C ${candle.x + 9} ${topY - 24}, ${candle.x + 8} ${topY - 16}, ${candle.x} ${topY - 10} C ${candle.x - 8} ${topY - 16}, ${candle.x - 9} ${topY - 24}, ${candle.x} ${topY - 34} Z`}
                fill="var(--flame)"
              />
              <path
                d={`M ${candle.x} ${topY - 26} C ${candle.x + 4.5} ${topY - 20}, ${candle.x + 4} ${topY - 16}, ${candle.x} ${topY - 13} C ${candle.x - 4} ${topY - 16}, ${candle.x - 4.5} ${topY - 20}, ${candle.x} ${topY - 26} Z`}
                fill="var(--flame-core)"
              />
            </g>
          );
        })}
      </svg>
      <figcaption>Five candles — the song plays, the flames light one by one.</figcaption>
    </figure>
  );
}

export default function HomePage({ content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  const closingCta = content.ctas[0];
  // The strategy commits to showing when the page was last checked and
  // refreshed: the date the content was last reviewed, from the page's own
  // schema, reads next to the tool.
  const updated = (content as { schema?: { dateModified?: string } }).schema?.dateModified;

  // Sections render in the content array's order; the closing block (the one
  // with neither items nor steps) moves after the FAQ so the page ends back
  // at the tool.
  const before: ReactNode[] = [];
  let closingNode: ReactNode = null;
  content.sections.forEach((section) => {
    if (section.steps) {
      before.push(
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
    if (section.items) {
      before.push(
        <Section key={section.id} id={section.id} title={section.title} lead={section.body} aside={<CandlesFigure />}>
          <Points items={section.items.map((item) => ({ title: item.title, text: item.body }))} />
        </Section>,
      );
      return;
    }
    closingNode = (
      <Section key={section.id} id={section.id} className="ss-closing" band title={section.title} lead={section.body}>
        <div className="ss-closing-action">
          <a className="ss-primary" href="#song-maker">{closingCta?.label ?? t.backToTool}</a>
        </div>
      </Section>
    );
  });

  const faq = content.faq ?? [];

  return (
    <>
      <SiteHeader config={config} />
      <main id="main">
        <HeroTool id="song-maker" title={content.h1} intro={content.heroText}>
          <SongMaker uiStrings={t} initialName="Lillian" initialStyle="classic" />
        </HeroTool>
        {updated ? (
          <p className="ss-doc-updated ss-home-updated">
            {t.legalUpdated} <time dateTime={updated}>{updated}</time>
          </p>
        ) : null}
        {before}
        {faq.length ? (
          <Section id="faq" title={t.faqTitle}>
            <Faq items={faq} />
          </Section>
        ) : null}
        {closingNode}
      </main>
      <SiteFooter config={config} />
    </>
  );
}
