import type { NativeRouteProps } from "./registry";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { Section, Points, Faq } from "@/components/Layout";
import { Md } from "./Md";
import RelatedPages from "./RelatedPages";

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
    steps?: { title: string; body: string }[];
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

        {sections.slice(0, -1).map((section) => (
          <Section
            key={section.id}
            id={section.id}
            title={section.title}
            lead={section.body ? <Md text={section.body} /> : undefined}
          >
            {section.steps?.length ? (
              <Points
                ordered
                items={section.steps.map((step) => ({ key: step.title, title: step.title, text: <Md text={step.body} /> }))}
              />
            ) : null}
            {section.items?.length ? (
              <Points
                items={section.items.map((item) => ({ key: item.title, title: item.title, text: <Md text={item.body} /> }))}
              />
            ) : null}
          </Section>
        ))}

        <figure className="ss-container aged-band">
          <img
            src="/images/worn-photocopy.png"
            alt="A worn photocopy of printed sheet music, its thin staff lines broken in places"
            loading="lazy"
            width={1880}
            height={1255}
          />
          <figcaption>
            The hardest source: an aged photocopy whose thin staff lines break up. Photograph it flat and bright, or find a cleaner copy before converting.
          </figcaption>
        </figure>

        {sections.slice(-1).map((section) => (
          <Section
            key={section.id}
            id={section.id}
            title={section.title}
            lead={section.body ? <Md text={section.body} /> : undefined}
          >
            {section.steps?.length ? (
              <Points
                ordered
                items={section.steps.map((step) => ({ key: step.title, title: step.title, text: <Md text={step.body} /> }))}
              />
            ) : null}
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

        <RelatedPages
          label="Related pages"
          links={[
            { label: "Melody Scanner", href: "/melody-scanner/" },
            { label: "Sheet music scanner", href: "/sheet-music-scanner/" },
          ]}
        />

        <p className="ss-container ss-cta-row">
          <a className="btn-primary" href="/sheet-music-scanner/">Convert a scan now</a>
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
