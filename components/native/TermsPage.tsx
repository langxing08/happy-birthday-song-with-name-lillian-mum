// /terms/ — the terms of service, a plain document in the site's chrome.
import { LegalDoc } from "./LegalDoc";
import type { PageContent } from "../../lib/content";
import type { SiteConfig } from "../../lib/site-config";

export default function TermsPage({ content, config }: { content: PageContent; config: SiteConfig }) {
  return <LegalDoc content={content} language={config.language} />;
}
