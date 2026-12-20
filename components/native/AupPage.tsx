// /aup/ — the acceptable use policy, a plain document in the site's chrome.
import { LegalDoc } from "./LegalDoc";
import { SiteFooter, SiteHeader } from "../site/SiteChrome";
import type { PageContent } from "../../lib/content";
import type { SiteConfig } from "../../lib/site-config";

export default function AupPage({ content, config }: { content: PageContent; config: SiteConfig }) {
  return (
    <>
      <SiteHeader config={config} />
      <LegalDoc content={content} language={config.language} />
      <SiteFooter config={config} />
    </>
  );
}
