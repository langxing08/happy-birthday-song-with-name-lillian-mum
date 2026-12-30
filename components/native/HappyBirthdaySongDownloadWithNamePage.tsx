// /happy-birthday-song-download-with-name/ — save-the-MP3 intent: the same
// workbench card with its download action in front, then the steps to a
// saved MP3, what the free file holds, where it plays, the questions, and
// one closing action back to the tool. Copy verbatim from
// content/download-with-name.json, sections in array order.

import { Faq, HeroTool, inline, Section } from "../Layout";
import { SiteFooter, SiteHeader } from "../site/SiteChrome";
import { uiStringsFor } from "../../lib/ui-strings";
import type { NativeRouteProps } from "./registry";
import SongMaker from "./SongMaker";

type GuideSection = {
  id?: string;
  title?: string;
  body?: string;
  steps?: { title?: string; body?: string }[];
};

type Cta = { label: string; href: string; primary?: boolean };

export default function HappyBirthdaySongDownloadWithNamePage({ content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  const faq = content.faq ?? [];
  const ctas = (content.ctas ?? []) as Cta[];
  const sections = (content.sections ?? []) as GuideSection[];
  const byId = (id: string) => sections.find((section) => section.id === id);
  const steps = byId("how-download-works");
  const whatYouGet = byId("what-you-get");
  const sharing = byId("sharing");
  const start = byId("start");

  return (
    <>
      <SiteHeader config={config} />
      <main id="main">
        <HeroTool title={content.h1} intro={<p>{inline(content.heroText)}</p>}>
          <SongMaker uiStrings={t} initialName="Emma" initialStyle="classic" />
        </HeroTool>

        <article>
          {steps ? (
            <Section id={steps.id} title={steps.title} lead={steps.body}>
              <ol className="ss-steps">
                {(steps.steps ?? []).map((step, index) => (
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
          ) : null}

          {whatYouGet ? (
            <Section id={whatYouGet.id} title={whatYouGet.title} lead={whatYouGet.body} />
          ) : null}

          {sharing ? (
            <Section id={sharing.id} title={sharing.title} lead={sharing.body} />
          ) : null}

          {faq.length ? (
            <Section id="faq" title={t.faqTitle}>
              <Faq items={faq} />
            </Section>
          ) : null}
        </article>

        {start ? (
          <Section id={start.id} title={start.title} className="ss-closing" band>
            {start.body ? <p className="ss-closing-line">{inline(start.body)}</p> : null}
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
        ) : null}
      </main>
      <SiteFooter config={config} />
    </>
  );
}
