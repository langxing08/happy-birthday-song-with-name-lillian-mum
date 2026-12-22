// /funny-birthday-song-generator/ — the funny variant of the maker: the same
// song card as the home's, opened with the Funny style already lit and a
// placeholder that speaks the variant. Below the tool the two explanations
// sit side by side (the comp's row), then the questions and the closing
// actions back to the tool on this page. Copy verbatim from
// content/funny-generator.json.

import type { ReactNode } from "react";
import { Faq, HeroTool, inline, Section } from "../Layout";
import { SiteFooter, SiteHeader } from "../site/SiteChrome";
import { uiStringsFor } from "../../lib/ui-strings";
import type { NativeRouteProps } from "./registry";
import SongMaker from "./SongMaker";

export default function FunnyBirthdaySongGeneratorPage({ content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  const ctas = content.ctas ?? [];
  const faq = content.faq ?? [];

  const row: ReactNode[] = [];
  let faqNode: ReactNode = null;
  content.sections.forEach((section) => {
    if (section.id === "faq") {
      faqNode = (
        <Section key={section.id} id={section.id} title={section.title} lead={section.body}>
          {faq.length ? <Faq items={faq} /> : null}
        </Section>
      );
      return;
    }
    row.push(
      <Section key={section.id} id={section.id} title={section.title} lead={section.body}>
        {section.items?.length ? (
          <div className="ss-var-grid">
            {section.items.map((item) => (
              <article key={item.title} className="ss-var-card">
                <h3>{item.title}</h3>
                <p>{inline(item.body)}</p>
              </article>
            ))}
          </div>
        ) : null}
      </Section>,
    );
  });

  return (
    <>
      <SiteHeader config={config} />
      <main id="main">
        <article>
          <HeroTool
            title={content.h1}
            // The short answer sits under the tool, with the home's own
            // first screen kept tool-first.
            intro={<p>{inline(content.heroText)}</p>}
          >
            {/* The same instrument as the home's, opened on the funny
                variant: the Funny chip already lit, Sam/family loaded, and a
                placeholder that speaks this page's job. */}
            <SongMaker
              t={t}
              initialName="Sam"
              initialStyle="funny"
              initialWho="family"
              namePlaceholder="e.g. Sam, Dad or your roommate"
            />
          </HeroTool>
          {row.length ? <div className="ss-duo-row">{row}</div> : null}
          {faqNode}
          {/* The comp's closing actions: the tool's own verb, back to the
              card on this page; the classic version stays a real link. */}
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
