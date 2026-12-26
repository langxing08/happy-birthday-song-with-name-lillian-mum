// /aup/ — the acceptable use policy, a plain document in the site's chrome.
import { LegalDoc } from "./LegalDoc";
import { Section } from "../Layout";
import { SiteFooter, SiteHeader } from "../site/SiteChrome";
import type { PageContent } from "../../lib/content";
import type { SiteConfig } from "../../lib/site-config";

export default function AupPage({ content, config }: { content: PageContent; config: SiteConfig }) {
  return (
    <>
      <SiteHeader config={config} />
      <LegalDoc content={content} language={config.language}>
        <Section id="related-pages" title="Related">
          <p>
            This policy covers what you may do with the songs you save. To save one,{" "}
            <a href="/happy-birthday-song-download-with-name/">
              download a happy birthday song with any name sung in it
            </a>{" "}
            — free, no account needed.
          </p>
        </Section>
      </LegalDoc>
      <SiteFooter config={config} />
    </>
  );
}
