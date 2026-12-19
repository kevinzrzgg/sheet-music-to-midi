import { Container, Section, Closing } from "@/components/Layout";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { Md } from "./Md";
import type { NativeRouteProps } from "./registry";

type SectionShape = { id: string; title: string; body: string };

/** The privacy policy: a contents rail beside the prose, so a reader can jump to what they came for. */
export default function PrivacyPage({
  content,
  config,
  route,
}: NativeRouteProps) {
  const iso = route?.lastModified;
  const parsed = iso ? new Date(iso) : null;
  const updated = iso && parsed && !Number.isNaN(parsed.getTime())
    ? {
        dateTime: iso.slice(0, 10),
        label: parsed.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }),
      }
    : null;
  return (
    <>
      <SiteHeader config={config as never} currentPath="/privacy/" />
      <main id="main">
        <Container>
          <section className="page-hero">
            <h1>{content.h1}</h1>
            <p className="lead"><Md text={content.heroText} /></p>
          </section>
        </Container>
        <div className="doc-layout">
          <nav className="toc" aria-label="On this page">
            <p className="toc-title">On this page</p>
            <ul>
              {content.sections.map((section) => (
                <li key={section.id}>
                  <a className="toc-link" href={`#${section.id}`}>
                    {section.title}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
          <div className="doc-body">
            {content.sections.map((section) => (
              <Section
                key={section.id}
                id={section.id}
                level={2}
                title={section.title}
                lead={Md({ text: section.body })}
              />
            ))}
          </div>
        </div>
        {updated ? (
          <p className="page-updated ss-container">
            Last updated <time dateTime={updated.dateTime}>{updated.label}</time>
          </p>
        ) : null}
        <Closing
          id="privacy-tool"
          title="See for yourself"
          line="The privacy claim is the tool itself: open the converter with the network tab closed and watch nothing leave the page."
          action={
            <a className="btn-primary" href="/">
              Convert a page free
            </a>
          }
        />
      </main>
      <SiteFooter config={config as never} />
    </>
  );
}
