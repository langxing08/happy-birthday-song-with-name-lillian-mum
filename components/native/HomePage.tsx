// The home page, drawn to the comp: the tool first (h1 + the song maker
// card on the berry ground), the short answer right under the card, then
// the three questions the copy answers — how it works, any name / one tune
// beside the quiet upgrade panel — the FAQ, and one closing action back to
// the tool. Copy comes verbatim from content/home.json.

import { Faq, HeroTool, inline, Points, Section } from "../Layout";
import { SiteFooter, SiteHeader } from "../site/SiteChrome";
import { uiStringsFor } from "../../lib/ui-strings";
import type { NativeRouteProps } from "./registry";
import SongMaker from "./SongMaker";

export default function HomePage({ content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  const ctas = content.ctas ?? [];
  const faq = content.faq ?? [];
  // The when-to-upgrade copy is the quiet panel beside the languages column
  // (the row's narrow share). It is read from the same sections array, so if
  // the owner reorders the array the panel keeps travelling with its slot.
  const upgrade = content.sections.find((section) => section.id === "when-to-upgrade");
  // The try-it section IS the closing band at the end of the page, and the
  // faq section is the FAQ block below; both are drawn there, not in this map.
  const tryIt = content.sections.find((section) => section.id === "try-it");

  // Sections render in the content array's order; each drawing slot is a
  // treatment on that slot's own section.
  const body = content.sections.map((section) => {
    if (section.id === "when-to-upgrade" || section.id === "try-it" || section.id === "faq") return null;
    if (section.id === "languages") {
      return (
        <Section
          key={section.id}
          id={section.id}
          title={section.title}
          lead={section.body}
          aside={
            upgrade ? (
              <div className="ss-upgrade-panel" id={upgrade.id}>
                <h3>{upgrade.title}</h3>
                <p>{inline(upgrade.body)}</p>
              </div>
            ) : undefined
          }
        >
          <Points items={section.items?.map((item) => ({ title: item.title, text: item.body })) ?? []} />
        </Section>
      );
    }
    if (section.steps) {
      return (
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
    // A prose-only slot keeps its own anchor: the section renders at the
    // reading measure with its body as the lead.
    return <Section key={section.id} id={section.id} title={section.title} lead={section.body} />;
  });

  return (
    <>
      <SiteHeader config={config} />
      <main id="main">
        <HeroTool
          title={content.h1}
          // The short answer under the tool card: the page's own lede, so
          // the first screen's explanation lives below the tool, not above
          // it. The free-preview microcopy is inside the tool card itself.
          intro={
            <p>{inline(content.heroText)}</p>
          }
        >
          <SongMaker uiStrings={t} initialName="Mateo" initialStyle="classic" />
        </HeroTool>
        {body}
        {faq.length ? (
          <Section id="faq" title="FAQ">
            <Faq items={faq} />
          </Section>
        ) : null}
        <Section id="try-it" className="ss-closing" band>
          {tryIt?.body ? <p className="ss-closing-line">{tryIt.body}</p> : null}
          <div className="ss-closing-action">
            {ctas.map((cta) => (
              <a
                key={cta.href}
                className={cta.primary ? "ss-primary" : "ss-quiet-link"}
                href={cta.primary && cta.href === "/" ? "#song-maker" : cta.href}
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
