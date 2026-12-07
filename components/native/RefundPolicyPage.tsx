import { renderProse } from "@/lib/prose";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import type { NativeRouteProps } from "./registry";
import { ProseSections } from "./ProseSections";

export default function RefundPolicyPage({ content, config }: NativeRouteProps) {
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
            Questions about a charge? <a href="/contact/">Write to us</a> — a refund starts with a
            message.
          </p>
        </div>
      </main>
      <SiteFooter config={config} />
    </>
  );
}
