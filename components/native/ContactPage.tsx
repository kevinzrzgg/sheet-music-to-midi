import { renderProse } from "@/lib/prose";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import ContactForm from "@/components/site/ContactForm";
import { ProseSections } from "./ProseSections";
import type { NativeRouteProps } from "./registry";

export default function ContactPage({ content, config }: NativeRouteProps) {
  const first = content.sections[0];
  return (
    <>
      <SiteHeader config={config} />
      <main id="main">
        <div className="page-hero">
          <div className="container">
            <h1>{content.h1}</h1>
            <p className="lede">{renderProse(content.heroText)}</p>
          </div>
        </div>

        <section aria-labelledby="form-h">
          <div className="container twocol">
            <div>
              <h2 id="form-h">Write to us</h2>
              <p className="section-body">{renderProse(first?.body ?? "")}</p>
              <ContactForm />
            </div>
            <div>
              <ProseSections sections={content.sections.slice(1)} />
            </div>
          </div>
        </section>

        <div className="close">
          <h2>Ready to try the converter?</h2>
          <p>Conversion questions about a specific page are answered fastest by trying it — the free plan needs no sign-up.</p>
          <a className="btn-primary close-btn" href="/#convert">Convert a page now</a>
        </div>
      </main>
      <SiteFooter config={config} />
    </>
  );
}
