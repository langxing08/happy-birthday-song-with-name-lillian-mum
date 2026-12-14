// /refund/ — the refund policy. Like the other legal pages: a plain,
// readable document in the site's chrome, type and palette, rendered by the
// shared LegalDoc so the documents stay one system. The refund policy's
// approved copy carries the links into the contact form.
import { LegalDoc } from "./LegalDoc";
import { SiteFooter, SiteHeader } from "../site/SiteChrome";
import type { PageContent } from "../../lib/content";
import type { SiteConfig } from "../../lib/site-config";

export default function RefundPage({ content, config }: { content: PageContent; config: SiteConfig }) {
  return (
    <>
      <SiteHeader config={config} />
      <LegalDoc content={content} language={config.language} />
      <SiteFooter config={config} />
    </>
  );
}
