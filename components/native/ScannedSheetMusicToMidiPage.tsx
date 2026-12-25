import type { NativeRouteProps } from "./registry";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { Section, Points, Faq } from "@/components/Layout";
import { Md } from "./Md";

const PATH = "/scanned-sheet-music-to-midi/";

type ScannedContent = {
  h1?: string;
  heroText?: string;
  ctas?: { label: string; href: string; primary?: boolean }[];
  sections?: {
    id: string;
    title?: string;
    body?: string;
    items?: { title: string; body: string }[];
  }[];
  faqTitle?: string;
  faq?: { question: string; answer: string }[];
};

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

/** /scanned-sheet-music-to-midi/ — a guide page in the site's own system, in
 * the same family as /musescore-pdf-to-midi/: the hero states the job and
 * hands the visitor to the converter, the sections carry the capture-and-verify
 * walkthrough, the FAQ answers what remains, and the page keeps the tool one
 * click away. No tool on the page: a guide links, it does not embed. */
export default function ScannedSheetMusicToMidiPage({ content, config, route }: NativeRouteProps) {
  const page = content as unknown as ScannedContent;
  const sections = page.sections ?? [];
  const faq = page.faq ?? [];
  const ctas = page.ctas ?? [];
  const updated = longDate(route.lastModified);

  return (
    <>
      <SiteHeader config={config} currentPath={PATH} />
      <main id="main">
        <Section level={1} className="page-hero" title={page.h1}>
          <p className="lead"><Md text={page.heroText ?? ""} /></p>
          {ctas.length ? (
            <p className="ss-cta-row">
              {ctas.map((cta) => (
                <a key={cta.href} className={cta.primary ? "btn-primary" : "ss-secondary"} href={cta.href}>
                  {cta.label}
                </a>
              ))}
            </p>
          ) : null}
        </Section>

        {sections.map((section) => (
          <Section
            key={section.id}
            id={section.id}
            title={section.title}
            lead={section.body ? <Md text={section.body} /> : undefined}
          >
            {section.items?.length ? (
              <Points
                items={section.items.map((item) => ({ key: item.title, title: item.title, text: <Md text={item.body} /> }))}
              />
            ) : null}
          </Section>
        ))}

        {faq.length ? (
          <Section id="faq" title={page.faqTitle ?? "Questions about scanned sheet music"}>
            <Faq items={faq.map((entry) => ({ key: entry.question, question: entry.question, answer: entry.answer }))} />
          </Section>
        ) : null}

        <p className="ss-container ss-cta-row">
          <a className="ss-secondary" href="/music-to-midi/">
            Coming from any written page — score, PDF or scan? The music to MIDI guide covers the whole task.
          </a>
        </p>

        {updated ? (
          <p className="page-updated ss-container">
            Last updated <time dateTime={updated.dateTime}>{updated.label}</time>
          </p>
        ) : null}
      </main>
      <SiteFooter config={config} />
    </>
  );
}
