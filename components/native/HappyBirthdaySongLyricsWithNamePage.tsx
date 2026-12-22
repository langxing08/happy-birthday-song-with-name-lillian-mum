// /happy-birthday-song-lyrics-with-name/ — the lyrics page: the classic
// verse is the hero content (the name slot marked in the accent) and the real
// song maker sits beside it, so the reader can hear those exact words sung
// with the name they type. The lyric sheet leads at a readable size on a
// phone, with the tool following directly. Then the public-domain answer,
// the questions, and the closing actions back to the tool on this page.
// Copy verbatim from content/lyrics-with-name.json.

import type { ReactNode } from "react";
import { Faq, inline, Section } from "../Layout";
import { SiteFooter, SiteHeader } from "../site/SiteChrome";
import { uiStringsFor } from "../../lib/ui-strings";
import type { NativeRouteProps } from "./registry";
import SongMaker from "./SongMaker";

type LyricSection = {
  id?: string;
  title?: string;
  body?: string;
  steps?: { title?: string; body?: string }[];
  table?: {
    caption?: string;
    columns?: string[];
    rows?: { cells?: string[] }[];
    lastCheckedAt?: string;
  };
};

const NAME_SLOT = "[Name]";

export default function HappyBirthdaySongLyricsWithNamePage({ content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  const ctas = content.ctas ?? [];
  const faq = content.faq ?? [];
  const sections = (content.sections ?? []) as LyricSection[];

  const sheet = sections.find((section) => section.id === "the-lyrics");
  const hearIt = sections.find((section) => section.id === "hear-it-sung");
  const sheetLines = (sheet?.table?.rows ?? []).map((row) => row.cells?.[1] ?? "").filter(Boolean);
  const lastChecked = sheet?.table?.lastCheckedAt;

  // "[Name]" reads in the accent wherever the slot appears, the same marking
  // the tool's own verse sheet uses.
  const markSlot = (line: string, keyBase: string): ReactNode[] => {
    if (!line.includes(NAME_SLOT)) return [line];
    return line.split(NAME_SLOT).flatMap((part, i, all) =>
      i < all.length - 1
        ? [part, <span key={`${keyBase}-${i}`} className="ss-name-mark">{NAME_SLOT}</span>]
        : [part],
    );
  };

  const rest: ReactNode[] = [];
  sections.forEach((section) => {
    if (section.id === "the-lyrics" || section.id === "hear-it-sung") return;
    if (section.id === "faq") {
      rest.push(
        <Section key={section.id} id={section.id} title={section.title} lead={section.body}>
          {faq.length ? <Faq items={faq} /> : null}
        </Section>,
      );
      return;
    }
    rest.push(<Section key={section.id} id={section.id} title={section.title} lead={section.body} />);
  });

  return (
    <>
      <SiteHeader config={config} />
      <main id="main">
        <article>
          <header className="ss-lyrics-hero">
            <h1>{content.h1}</h1>
            <p>{inline(content.heroText)}</p>
          </header>

          {/* The comp's row: the verse sheet (5) beside the tool (7), the
              sheet leading on a phone with the tool directly after it. */}
          <div className="ss-lyrics-row">
            {sheet ? (
              <Section
                id={sheet.id}
                title={sheet.title}
                lead={sheet.body}
                className="ss-lyrics-sheet-col"
              >
                <div className="ss-lyric-sheet ss-lyric-hero">
                  {sheetLines.map((line, index) => (
                    <p key={index} className="ss-verse">{markSlot(line, `line-${index}`)}</p>
                  ))}
                </div>
                {sheet.table?.caption ? (
                  <p className="ss-table-note">{sheet.table.caption}</p>
                ) : null}
                {lastChecked ? (
                  <p className="ss-table-note">
                    {t.legalUpdated} <time dateTime={lastChecked}>{lastChecked}</time>
                  </p>
                ) : null}
              </Section>
            ) : null}
            <div className="ss-lyrics-tool-col">
              <SongMaker t={t} />
              {hearIt ? (
                <Section id={hearIt.id} title={hearIt.title} lead={hearIt.body}>
                  {hearIt.steps?.length ? (
                    <ol className="ss-steps">
                      {hearIt.steps.map((step, index) => (
                        <li key={step.title}>
                          <span className="ss-step-num" aria-hidden="true">{index + 1}</span>
                          <div>
                            <h3>{step.title}</h3>
                            <p>{inline(step.body)}</p>
                          </div>
                        </li>
                      ))}
                    </ol>
                  ) : null}
                </Section>
              ) : null}
            </div>
          </div>

          {rest}
          {/* The closing action is the tool's own verb, back to the maker on
              this page; the funny variant stays a real link. */}
          <Section id="actions" className="ss-closing" band>
            <div className="ss-closing-action">
              {ctas.map((cta) => (
                <a
                  key={cta.href}
                  className={cta.primary ? "ss-primary" : "ss-quiet-link"}
                  href={cta.primary ? "#song-maker" : cta.href}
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
