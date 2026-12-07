import { renderProse } from "@/lib/prose";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import type { NativeRouteProps } from "./registry";
import { ProseSections } from "./ProseSections";

export default function PrivacyPage({ content, config }: NativeRouteProps) {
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
            Something here unclear? <a href="/contact/">Ask us</a> and we will answer in plain
            words.
          </p>
        </div>
      </main>
      <SiteFooter config={config} />
    </>
  );
}
