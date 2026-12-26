// /happy-birthday-song-download-with-name/ — the download task's own page,
// in the same family as /happy-birthday-song-lyrics-with-name/: same chrome,
// type and palette, and the site's one working engine (SongMaker, /api/vocal
// behind it) mounted at the top, so the page's own input (a name) and result
// (the sung preview with its download) are here, not on another page. Copy
// verbatim from content/happy-birthday-song-download-with-name.json,
// sections in array order; bodies carry inline markdown links, which
// Section's lead and the point list keep as links (inline()).

import type { ReactNode } from "react";
import { Faq, HeroTool, inline, Points, Section } from "../Layout";
import { SiteFooter, SiteHeader } from "../site/SiteChrome";
import { uiStringsFor } from "../../lib/ui-strings";
import type { NativeRouteProps } from "./registry";
import SongMaker from "./SongMaker";

type DownloadSection = {
  id?: string;
  title?: string;
  body?: string;
  items?: { title?: string; body?: string }[];
};

export default function HappyBirthdaySongDownloadWithNamePage({ content, config, route }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  const ctas = content.ctas ?? [];
  const faq = content.faq ?? [];
  const sections = (content.sections ?? []) as DownloadSection[];
  const updated = route.lastModified;

  const body: ReactNode[] = [];
  let closingNode: ReactNode = null;
  sections.forEach((section, index) => {
    const key = section.id ?? `section-${index}`;
    // The last section ("Download yours now") is the closing band: the way
    // back to the tool with the page's own call-to-action beside it.
    if (section.id === "get-your-song") {
      closingNode = (
        <Section key={key} id={section.id} className="ss-closing" band title={section.title} lead={section.body}>
          <div className="ss-closing-action">
            {ctas.map((cta) => (
              <a key={cta.href} className={cta.primary ? "ss-primary" : "ss-quiet-link"} href={cta.href}>
                {cta.label}
              </a>
            ))}
            <a className="ss-quiet-link" href="#song-maker">
              {t.singAction}
            </a>
          </div>
        </Section>
      );
      return;
    }
    body.push(
      <Section key={key} id={section.id} title={section.title} lead={section.body}>
        {section.items ? (
          <Points items={section.items.map((item) => ({ title: item.title, text: item.body ?? "" }))} />
        ) : null}
      </Section>,
    );
  });

  return (
    <>
      <SiteHeader config={config} />
      <main id="main">
        <HeroTool
          title={content.h1 ?? content.title}
          intro={
            <>
              <p>{inline(content.heroText)}</p>
              <p className="ss-micro">{t.singMicro}</p>
            </>
          }
        >
          <SongMaker uiStrings={t} initialName="Mateo" initialStyle="classic" />
        </HeroTool>
        {updated ? (
          <p className="ss-doc-updated ss-home-updated">
            {t.legalUpdated} <time dateTime={updated}>{updated}</time>
          </p>
        ) : null}
        <article>{body}</article>
        {faq.length ? (
          <Section id="faq" title={t.faqTitle}>
            <Faq items={faq} />
            {/* The reader's way back to the explainer that stands behind this page. */}
            <p className="ss-table-note">
              Want the background first?{" "}
              <a href="/about-happy-birthday-song-with-name/">What a birthday song with a name is</a> explains where the
              song comes from and how the name gets sung.
            </p>
          </Section>
        ) : null}
        {closingNode}
      </main>
      <SiteFooter config={config} />
    </>
  );
}
