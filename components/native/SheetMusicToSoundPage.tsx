import type { NativeRouteProps } from "./registry";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { HeroTool, Section, Points, Closing, Faq } from "@/components/Layout";
import ConvertTool from "./ConvertTool";
import { uiStringsFor } from "@/lib/ui-strings";
import { Md } from "./Md";

/** This page's content shape: the approved copy's fields, read defensively so the
 * renderer always compiles against the registry's shared PageContent type. */
type ToolContent = {
  h1?: string;
  heroText?: string;
  ctas?: { label: string; href: string; primary?: boolean }[];
  sections?: {
    id: string;
    title?: string;
    body?: string;
    items?: { title: string; body: string }[];
  }[];
  faq?: { question: string; answer: string }[];
};

const PATH = "/sheet-music-to-sound/";

function longDate(iso?: string): { dateTime: string; label: string } | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return {
    dateTime: iso.slice(0, 10),
    label: date.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }),
  };
}

/** /sheet-music-to-sound/ — the converter (its playback is the page's subject) first,
 * then what the playback shows, what the reading handles well, where the files come
 * in, the closing band back at the converter, and the questions. */
export default function SheetMusicToSoundPage({ content, config, route }: NativeRouteProps) {
  const page = content as unknown as ToolContent;
  const sections = page.sections ?? [];
  const byId = new Map(sections.map((section) => [section.id, section]));
  const whatYouHear = byId.get("what-you-hear");
  const limits = byId.get("limits");
  const afterPlayback = byId.get("after-playback");
  const hearItNow = byId.get("hear-it-now");
  const faq = page.faq ?? [];
  const ctas = page.ctas ?? [];
  const primaryCta = ctas.find((cta) => cta.primary) ?? ctas[0];
  const secondaryCta = ctas.find((cta) => cta !== primaryCta);
  const strings = uiStringsFor(config.language ?? "en");
  const updated = longDate(route?.lastModified);

  return (
    <>
      <SiteHeader config={config} />
      <main id="main">
        <HeroTool id="convert" title={page.h1} intro={page.heroText}>
          <ConvertTool strings={strings} />
        </HeroTool>

        {whatYouHear ? (
          <Section id={whatYouHear.id} title={whatYouHear.title}>
            <p>{whatYouHear.body}</p>
          </Section>
        ) : null}

        {limits ? (
          <Section id={limits.id} title={limits.title}>
            <p><Md text={limits.body ?? ""} /></p>
            <Points items={(limits.items ?? []).map((item) => ({ key: item.title, title: item.title, text: item.body }))} />
          </Section>
        ) : null}

        {afterPlayback ? (
          <Section id={afterPlayback.id} title={afterPlayback.title}>
            <p><Md text={afterPlayback.body ?? ""} /></p>
          </Section>
        ) : null}

        {hearItNow ? (
          <Closing
            id="hear-it-now"
            title={hearItNow.title}
            line={hearItNow.body}
            action={
              <>
                {primaryCta ? (
                  <a className="ss-primary" href="#convert">{primaryCta.label}</a>
                ) : null}
                {secondaryCta ? (
                  <a className="ss-secondary" href={secondaryCta.href}>{secondaryCta.label}</a>
                ) : null}
              </>
            }
          />
        ) : null}

        {faq.length ? (
          <Section id="faq">
            <Faq
              items={faq.map((entry) => ({ key: entry.question, question: entry.question, answer: entry.answer }))}
            />
          </Section>
        ) : null}

        {updated ? (
          <p className="page-updated">
            Last updated <time dateTime={updated.dateTime}>{updated.label}</time>
          </p>
        ) : null}
      </main>
      <SiteFooter config={config} />
    </>
  );
}
