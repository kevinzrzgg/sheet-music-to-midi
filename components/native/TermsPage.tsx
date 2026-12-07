import { renderProse } from "@/lib/prose";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import type { NativeRouteProps } from "./registry";
import { ProseSections } from "./ProseSections";

export default function TermsPage({ content, config }: NativeRouteProps) {
  return (
    <>
      <SiteHeader config={config} />
      <main id="main">
        <div className="page-hero">
          <h1>{content.h1}</h1>
          <p className="lede">{renderProse(content.heroText)}</p>
        </div>
        <ProseSections sections={content.sections} />
        <div className="close">
          <p>
            Ready to try it? <a href="/#convert">Convert a page of music</a> — the free plan needs
            no account.
          </p>
        </div>
      </main>
      <SiteFooter config={config} />
    </>
  );
}
