// /happy-birthday-song-download-with-name/ — save-the-MP3 intent: the same
// workbench card with its download action in front, name chips that fill
// the field and sing in one tap, then the three steps to a saved MP3, the
// names people type, what the file is, the questions, and one closing
// action back to the tool. Copy verbatim from
// content/download-by-name.json, sections in array order.

import { Faq, HeroTool, inline, Points, Section } from "../Layout";
import { SiteFooter, SiteHeader } from "../site/SiteChrome";
import { uiStringsFor } from "../../lib/ui-strings";
import type { NativeRouteProps } from "./registry";
import SongMaker from "./SongMaker";
import { SampleFillButton } from "./SampleFillButton";
import { previewSheet } from "./lyric-sheet";

type GuideSection = {
  id?: string;
  title?: string;
  body?: string;
  items?: { title?: string; body?: string }[];
  steps?: { title?: string; body?: string }[];
};

export default function HappyBirthdaySongDownloadWithNamePage({ content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  const faq = content.faq ?? [];
  const sections = (content.sections ?? []) as GuideSection[];
  const byId = (id: string) => sections.find((section) => section.id === id);
  const steps = byId("get-your-mp3");
  const names = byId("names-to-try");
  const details = byId("file-details");

  return (
    <>
      <SiteHeader config={config} />
      <main id="main">
        <HeroTool
          title={content.h1}
          intro={
            <>
              <p>{inline(content.heroText)}</p>
              <div className="ss-cta-row">
                {(content.ctas ?? []).map((cta) => (
                  <a
                    key={cta.href}
                    className={cta.primary ? "ss-primary" : "ss-quiet-link"}
                    href={cta.href}
                  >
                    {cta.label}
                  </a>
                ))}
              </div>
            </>
          }
          examples={
            <div className="ss-sample" data-shipsite-sample="">
              <p className="ss-sample-label">{t.tryExample}</p>
              {previewSheet("Emma", "classic", t).map((line) => (
                <p key={line} className="ss-sample-line">
                  {line}
                </p>
              ))}
              <SampleFillButton t={t} name="Emma" style="classic" who="" />
            </div>
          }
        >
          <SongMaker uiStrings={t} initialName="Emma" initialStyle="classic" />
        </HeroTool>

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

        {names ? (
          <Section id={names.id} title={names.title} lead={names.body}>
            <Points items={(names.items ?? []).map((item) => ({ title: item.title, text: item.body }))} />
          </Section>
        ) : null}

        {details ? (
          <Section id={details.id} title={details.title} lead={details.body} />
        ) : null}

        {faq.length ? (
          <Section id="faq" title={t.faqTitle}>
            <Faq items={faq} />
          </Section>
        ) : null}

        <Section id="save-your-mp3" className="ss-closing" band>
          <div className="ss-closing-action">
            <a className="ss-primary" href="#song-maker">Save your MP3</a>
          </div>
        </Section>
      </main>
      <SiteFooter config={config} />
    </>
  );
}
