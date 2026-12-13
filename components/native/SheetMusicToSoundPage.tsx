import type { NativeRouteProps } from "./registry";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { HeroTool, Section, Cards, Faq } from "@/components/Layout";
import ConvertTool from "./ConvertTool";
import { Md } from "./Md";
import { uiStringsFor } from "@/lib/ui-strings";

const PATH = "/sheet-music-to-sound/";

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

function longDate(iso?: string): { dateTime: string; label: string } | null {
  if (!iso) return null;
  const [y, m, d] = iso.split("-").map((part) => Number.parseInt(part, 10));
  if (!y || !m || !d || m < 1 || m > 12) return null;
  return { dateTime: iso, label: `${d} ${MONTHS[m - 1]} ${y}` };
}

// A landing_variant in the /pdf-to-musicxml/ family: same header, footer,
// type and section components, and the site's own converter (no new tool).
// The copy places the converter below its own section text ("The converter
// sits right below this text"), so unlike the sibling tool pages the tool
// renders inside that section rather than in the hero.
export default function SheetMusicToSoundPage({ content, config, route }: NativeRouteProps) {
  const strings = uiStringsFor(config.language ?? "en");
  const faq = content.faq ?? [];
  const leadOf = (text?: string) => (text ? <Md text={text} /> : undefined);
  const updated = longDate(route.lastModified);

  return (
    <div className="ss-page">
      <SiteHeader config={config} currentPath={PATH} />
      <main id="main">
        <HeroTool title={content.h1} intro={content.heroText}>
          {null}
        </HeroTool>

        {content.sections.map((section) =>
          section.id === "converter" ? (
            <Section key={section.id} id={section.id} title={section.title} lead={leadOf(section.body)}>
              <div className="tool-slot">
                <ConvertTool strings={strings} primaryDownload="midi" />
              </div>
            </Section>
          ) : (
            <Section key={section.id} id={section.id} title={section.title} lead={leadOf(section.body)}>
              {section.items?.length ? (
                <Cards>
                  {section.items.map((item) => (
                    <article key={item.title}>
                      <h3>{item.title}</h3>
                      <p>
                        <Md text={item.body} />
                      </p>
                    </article>
                  ))}
                </Cards>
              ) : null}
              {section.id === "questions" && faq.length ? (
                <Faq items={faq.map((entry) => ({ key: entry.question, question: entry.question, answer: entry.answer }))} />
              ) : null}
            </Section>
          ),
        )}

        {updated ? (
          <p className="page-updated">
            Last updated <time dateTime={updated.dateTime}>{updated.label}</time>
          </p>
        ) : null}
      </main>
      <SiteFooter config={config} />
    </div>
  );
}
