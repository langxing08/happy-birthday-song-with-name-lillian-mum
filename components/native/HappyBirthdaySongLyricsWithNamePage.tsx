// /happy-birthday-song-lyrics-with-name/ — the lyrics page: an article that
// sets the verses as a labelled song sheet (the {Name} slot drawn the way
// the tool draws it) and hands its reader to the maker instead of carrying
// the tool again. Copy verbatim from content/lyrics.json, sections in
// array order.

import { Fragment } from "react";
import { Faq, inline, Points, Section } from "../Layout";
import { SiteFooter, SiteHeader } from "../site/SiteChrome";
import { uiStringsFor } from "../../lib/ui-strings";
import type { NativeRouteProps } from "./registry";

type LyricSection = {
  id?: string;
  title?: string;
  body?: string;
  items?: { title?: string; body?: string }[];
  steps?: { title?: string; body?: string }[];
  table?: {
    caption?: string;
    columns?: string[];
    rows?: { cells?: string[] }[];
    lastCheckedAt?: string;
  };
};

/** The verse words with their {Name} slots drawn as a gold pill — the same
 *  mark the tool sings on the home page, so the slot reads at a glance. */
function VerseWords({ text }: { text: string }) {
  const parts = text.split("[NAME]");
  return (
    <>
      {parts.map((part, index) => (
        <Fragment key={index}>
          {index > 0 ? <span className="ss-lyric-name">{"[NAME]"}</span> : null}
          {part}
        </Fragment>
      ))}
    </>
  );
}

function formatDate(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

export default function HappyBirthdaySongLyricsWithNamePage({ content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  const faq = (content.faq ?? []) as { question: string; answer: string }[];
  const sections = (content.sections ?? []) as LyricSection[];
  const byId = (id: string) => sections.find((section) => section.id === id);
  const lyrics = byId("lyrics-full");
  const variations = byId("song-history");
  const howTo = byId("how-to-use");
  const ctas = (content.ctas ?? []) as { label: string; href: string; primary?: boolean }[];
  const primaryCta = ctas.find((cta) => cta.primary) ?? ctas[0];
  const checkDate = lyrics?.table?.lastCheckedAt;

  return (
    <>
      <SiteHeader config={config} />
      <main id="main">
        {/* The opening names the page and hands the reader to the maker:
            headline, lead, one action — nothing else above the fold. */}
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
        {lyrics ? (
          <Section id={lyrics.id} title={lyrics.title} lead={lyrics.body} className="ss-narrow">
            {lyrics.table ? (
              <figure className="ss-song-sheet">
                <table>
                  <caption>{lyrics.table.caption}</caption>
                  <thead>
                    <tr>
                      {(lyrics.table.columns ?? []).map((column) => (
                        <th key={column} scope="col">
                          {column}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {(lyrics.table.rows ?? []).map((row, index) => (
                      <tr key={index}>
                        <th scope="row">{row.cells?.[0]}</th>
                        <td>
                          <VerseWords text={row.cells?.[1] ?? ""} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {checkDate ? (
                  <figcaption className="ss-table-note">
                    The tool sings exactly these verses · words checked{" "}
                    <time dateTime={checkDate}>{formatDate(checkDate)}</time>
                  </figcaption>
                ) : null}
              </figure>
            ) : null}
            <Points items={(lyrics.items ?? []).map((item) => ({ title: item.title, text: item.body }))} />
          </Section>
        ) : null}

        {variations ? (
          <Section id={variations.id} title={variations.title} lead={variations.body} className="ss-narrow">
            <div className="ss-var-grid">
              {(variations.items ?? []).map((item) => (
                <article key={item.title} className="ss-var-card">
                  <h3>{item.title}</h3>
                  <p>{inline(item.body)}</p>
                </article>
              ))}
            </div>
          </Section>
        ) : null}

        {howTo ? (
          <Section id={howTo.id} title={howTo.title} lead={howTo.body} className="ss-narrow">
            <ol className="ss-steps">
              {(howTo.steps ?? []).map((step, index) => (
                <li key={step.title}>
                  <span className="ss-step-num" aria-hidden="true">
                    {index + 1}
                  </span>
                  <div>
                    <h3>{step.title}</h3>
                    <p>{inline(step.body)}</p>
                  </div>
                </li>
              ))}
            </ol>
          </Section>
        ) : null}

        {faq.length ? (
          <Section id="faq" title={t.faqTitle} className="ss-narrow">
            <Faq items={faq} />
          </Section>
        ) : null}

        <Section id="sing-a-name" className="ss-closing" band>
          <div className="ss-closing-action">
            {primaryCta ? (
              <a className="ss-primary" href={primaryCta.href}>
                {primaryCta.label}
              </a>
            ) : null}
          </div>
        </Section>
        </article>
      </main>
      <SiteFooter config={config} />
    </>
  );
}
