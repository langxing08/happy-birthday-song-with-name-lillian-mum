// /funny-birthday-song-generator/ — the same workbench card preset to the
// funny style, with the tool's own funny lyric sheet right under it as the
// labelled sample, then what the generator needs, where the funny version
// lands, free song or custom song (the checked table), the questions, and
// one closing action back to the tool. Copy verbatim from
// content/funny-generator.json, sections in array order.

import { Faq, HeroTool, inline, Points, Section } from "../Layout";
import { SiteFooter, SiteHeader } from "../site/SiteChrome";
import { uiStringsFor } from "../../lib/ui-strings";
import type { NativeRouteProps } from "./registry";
import SongMaker from "./SongMaker";
import { lyricSheet } from "./lyric-sheet";

type GuideSection = {
  id?: string;
  title?: string;
  body?: string;
  items?: { title?: string; body?: string }[];
  table?: {
    caption?: string;
    columns?: string[];
    rows?: { cells?: string[] }[];
    lastCheckedAt?: string;
  };
};

// The sample this page proves: the tool's own sheet for Sam in the funny
// style, labelled as a sample, one tap filling the tool above and playing.
const SAMPLE_NAME = "Sam";

export default function FunnyBirthdaySongGeneratorPage({ content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  const ctas = content.ctas ?? [];
  const faq = content.faq ?? [];
  const sections = (content.sections ?? []) as GuideSection[];
  const sheet = lyricSheet(SAMPLE_NAME, "funny", "", "", t);

  return (
    <>
      <SiteHeader config={config} />
      <main id="main">
        <HeroTool
          title={content.h1}
          intro={<p>{inline(content.heroText)}</p>}
          examples={
            <div className="ss-sample" data-shipsite-sample="">
              <p className="ss-sample-label">{t.tryExample}</p>
              {sheet.map((line) => (
                <p key={line} className="ss-sample-line">{line}</p>
              ))}
            </div>
          }
        >
          <SongMaker
            uiStrings={t}
            initialName={SAMPLE_NAME}
            initialStyle="funny"
            capability="birthday-lyrics-render"
            exampleName={SAMPLE_NAME}
            exampleStyle="funny"
            exampleWho="none"
          />
        </HeroTool>

        <article>
        {sections.map((section) => {
          if (section.table) {
            const table = section.table;
            return (
              <Section key={section.id} id={section.id} title={section.title} lead={section.body}>
                <table>
                  {table.caption ? <caption>{table.caption}</caption> : null}
                  <thead>
                    <tr>
                      <th scope="col"></th>
                      {(table.columns ?? []).map((column) => (
                        <th key={column} scope="col">{column}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {(table.rows ?? []).map((row) => (
                      <tr key={row.cells?.[0]}>
                        <th scope="row">{row.cells?.[0]}</th>
                        {(row.cells ?? []).slice(1).map((cell) => (
                          <td key={cell}>{cell}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
                {table.lastCheckedAt ? (
                  <p className="ss-micro">
                    {t.legalUpdated}: <time dateTime={table.lastCheckedAt}>{table.lastCheckedAt}</time>
                  </p>
                ) : null}
              </Section>
            );
          }
          if (section.items) {
            return (
              <Section key={section.id} id={section.id} title={section.title} lead={section.body}>
                <Points items={section.items.map((item) => ({ title: item.title, text: item.body }))} />
              </Section>
            );
          }
          return (
            <Section key={section.id} id={section.id} title={section.title} lead={section.body} />
          );
        })}

        {faq.length ? (
          <Section id="faq" title={t.faqTitle}>
            <Faq items={faq} />
          </Section>
        ) : null}
        </article>

        <Section className="ss-closing" band>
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
      </main>
      <SiteFooter config={config} />
    </>
  );
}
