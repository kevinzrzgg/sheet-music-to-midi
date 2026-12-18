import type { NativeRouteProps } from "./registry";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { HeroTool, Section, Points, Cards, Closing, Faq } from "@/components/Layout";
import ConvertTool from "./ConvertTool";
import { Md } from "./Md";
import { uiStringsFor } from "@/lib/ui-strings";

const PATH = "/piano-sheet-to-midi/";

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

/* Code-drawn figures, drawn from what the tool itself does — the same family
   of diagrams the sibling tool pages draw. */

/** A two-stave piano page (brace, treble over bass) flowing to its two tracks. */
function TrackSplitFigure() {
  return (
    <figure className="ss-diagram-figure">
      <svg
        viewBox="0 0 360 170"
        role="img"
        aria-label="A two-stave piano score with treble and bass staves joined by a brace flows to two MIDI tracks: track 1 carries the right hand, track 2 carries the left hand"
      >
        <rect x="1" y="1" width="358" height="168" rx="10" fill="#f4f2eb" stroke="#0e5a48" />
        {/* The grand staff: treble over bass, joined by a brace. */}
        <path d="M20 38 C 14 60, 14 100, 20 122" fill="none" stroke="#0e5a48" strokeWidth="2.5" />
        <g stroke="#0e5a48" strokeWidth="1" opacity="0.55">
          <line x1="26" y1="34" x2="126" y2="34" />
          <line x1="26" y1="43" x2="126" y2="43" />
          <line x1="26" y1="52" x2="126" y2="52" />
          <line x1="26" y1="61" x2="126" y2="61" />
          <line x1="26" y1="70" x2="126" y2="70" />
          <line x1="26" y1="92" x2="126" y2="92" />
          <line x1="26" y1="101" x2="126" y2="101" />
          <line x1="26" y1="110" x2="126" y2="110" />
          <line x1="26" y1="119" x2="126" y2="119" />
          <line x1="26" y1="128" x2="126" y2="128" />
        </g>
        <text x="30" y="48" fontSize="16" fill="#0e5a48" fontStyle="italic">𝄞</text>
        <text x="30" y="124" fontSize="14" fill="#0e5a48" fontStyle="italic">𝄢</text>
        <g fill="#0e5a48">
          <ellipse cx="60" cy="52" rx="5" ry="3.6" transform="rotate(-18 60 52)" />
          <ellipse cx="82" cy="61" rx="5" ry="3.6" transform="rotate(-18 82 61)" />
          <ellipse cx="104" cy="43" rx="5" ry="3.6" transform="rotate(-18 104 43)" />
          <ellipse cx="60" cy="110" rx="5" ry="3.6" transform="rotate(-18 60 110)" />
          <ellipse cx="86" cy="119" rx="5" ry="3.6" transform="rotate(-18 86 119)" />
        </g>
        <text x="76" y="18" textAnchor="middle" fontSize="11" fill="#5a5648">piano page, two staves</text>
        {/* The split: one track per hand. */}
        <path d="M130 52 C 160 52, 160 52, 192 52" fill="none" stroke="#0e5a48" strokeWidth="1.5" />
        <path d="M130 110 C 160 110, 160 110, 192 110" fill="none" stroke="#0e5a48" strokeWidth="1.5" />
        <g>
          <rect x="192" y="34" width="152" height="36" rx="8" fill="none" stroke="#0e5a48" />
          <text x="204" y="50" fontSize="11" fill="#0e5a48">Track 1 — right hand</text>
          <text x="204" y="63" fontSize="10" fill="#5a5648">upper (treble) staff</text>
        </g>
        <g>
          <rect x="192" y="92" width="152" height="36" rx="8" fill="none" stroke="#0e5a48" />
          <text x="204" y="108" fontSize="11" fill="#0e5a48">Track 2 — left hand</text>
          <text x="204" y="121" fontSize="10" fill="#5a5648">lower (bass) staff</text>
        </g>
        <text x="180" y="156" textAnchor="middle" fontSize="10" fill="#5a5648">one MIDI file, each hand on its own track</text>
      </svg>
      <figcaption>
        The two staves a piano page shows become two tracks in the MIDI file: the upper staff is the right hand, the lower one the left.
      </figcaption>
    </figure>
  );
}

/** The tracks table: the split, as the converter hands it back. */
function TracksTable() {
  return (
    <table>
      <caption>The two tracks the converter hands back for a piano page</caption>
      <thead>
        <tr>
          <th scope="col">Track</th>
          <th scope="col">What it carries</th>
          <th scope="col">What it is for</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>Track 1</td>
          <td>The upper (treble) staff — the right hand</td>
          <td>Practice one hand while the other plays, or mute it</td>
        </tr>
        <tr>
          <td>Track 2</td>
          <td>The lower (bass) staff — the left hand</td>
          <td>Pull it into a DAW as the accompaniment track</td>
        </tr>
        <tr>
          <td>Both together</td>
          <td>The page as written, heard in the preview before download</td>
          <td>Listen first, then decide the conversion is right</td>
        </tr>
      </tbody>
    </table>
  );
}

// A tool_variant in the /pdf-to-midi/ family: same header, footer, type and
// section components, and the site's own converter (no new tool). The
// converter sits in the hero so the whole tool loop fits the first screen at
// 1440x900; the copy's sections, its questions and the way back to the tool
// follow in the order the copy sets.
export default function PianoSheetToMidiPage({ content, config, route }: NativeRouteProps) {
  const sections = content.sections;
  const byId = new Map(sections.map((s) => [s.id, s]));
  // The approved copy's last section ("convert") is this page's closing band;
  // every other section renders in the copy's own order. The closing band's
  // DOM id stays "back-to-the-tool" — the converter's frame owns id "convert".
  const closing = byId.get("convert");
  const midSections = sections.filter((s) => s !== closing);
  const faq = content.faq ?? [];
  const strings = uiStringsFor(config.language ?? "en");
  const leadOf = (text?: string) => (text ? <Md text={text} /> : undefined);
  const updated = longDate(route.lastModified);

  return (
    <div className="ss-page">
      <SiteHeader config={config} currentPath={PATH} />
      <main id="main">
        <HeroTool title={content.h1} intro={content.heroText}>
          <ConvertTool strings={strings} primaryDownload="midi" />
        </HeroTool>

        {midSections.map((section) => (
          <Section
            key={section.id}
            id={section.id}
            title={section.title}
            lead={leadOf(section.body)}
            aside={section.id === "hands-split" ? <TrackSplitFigure /> : undefined}
          >
            {section.id === "hands-split" ? <TracksTable /> : null}
            {section.items?.length ? (
              section.id === "how-to" ? (
                <Points
                  ordered
                  items={section.items.map((item) => ({ key: item.title, title: item.title, text: <Md text={item.body} /> }))}
                />
              ) : (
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
              )
            ) : null}
          </Section>
        ))}

        <div className="ss-container">
          <p className="related-pages">
            Related pages: the <a href="/">sheet music to MIDI converter</a> on the homepage is the same engine behind
            this page, the <a href="/musescore-pdf-to-midi/">MuseScore PDF to MIDI guide</a> shows the way back when your score began in MuseScore, and <a href="/pricing/">plans and pricing</a> set what each month includes.
          </p>
        </div>

        {faq.length ? (
          <Section id="questions" title="Questions about piano to MIDI">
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

        {closing ? (
          <Closing
            id="back-to-the-tool"
            title={closing.title}
            line={<Md text={closing.body} />}
            action={
              <a className="ss-closing-link" href="#convert">
                Choose a page of music
              </a>
            }
          />
        ) : null}
      </main>
      <SiteFooter config={config} />
    </div>
  );
}
