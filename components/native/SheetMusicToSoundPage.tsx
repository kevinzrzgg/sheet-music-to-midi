import type { NativeRouteProps } from "./registry";
import type { ReactNode } from "react";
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

/* Code-drawn figures: each explanation below the first screen gets a picture
   the eye can land on, drawn from what the tool itself does. */

/** The result's own play button and progress bar, under the recognised notes. */
function PlaybackFigure() {
  return (
    <figure className="ss-diagram-figure">
      <svg
        viewBox="0 0 320 132"
        role="img"
        aria-label="The recognised result on the page: a play button with a progress bar running beneath the recognised notes, partway through playback"
      >
        <rect x="1" y="1" width="318" height="130" rx="10" fill="#f4f2eb" stroke="#0e5a48" />
        <g stroke="#0e5a48" strokeWidth="1" opacity="0.35">
          <line x1="24" y1="34" x2="296" y2="34" />
          <line x1="24" y1="46" x2="296" y2="46" />
          <line x1="24" y1="58" x2="296" y2="58" />
          <line x1="24" y1="70" x2="296" y2="70" />
        </g>
        <circle cx="52" cy="40" r="6" fill="#0e5a48" />
        <circle cx="84" cy="64" r="6" fill="#0e5a48" />
        <circle cx="120" cy="46" r="6" fill="#0e5a48" />
        <circle cx="160" cy="58" r="6" fill="#0e5a48" />
        <line x1="176" y1="40" x2="176" y2="70" stroke="#0e5a48" strokeWidth="2" />
        <rect x="28" y="94" width="264" height="8" rx="4" fill="#dcd6c6" />
        <rect x="28" y="94" width="120" height="8" rx="4" fill="#0e5a48" />
        <circle cx="148" cy="98" r="10" fill="#0e5a48" />
        <polygon points="144,91 144,105 156,98" fill="#f4f2eb" />
        <text x="168" y="103" fontSize="12" fill="#5a5648">played</text>
      </svg>
      <figcaption>
        The play button sits on the result: press it and the recognised notes sound on the page — the honest check of the conversion.
      </figcaption>
    </figure>
  );
}

/** One recognition flowing to the three outputs it gives: playback, MIDI, MusicXML. */
function OutputsFlowFigure() {
  const outputs = [
    { y: 18, label: "Playback on the page" },
    { y: 68, label: "MIDI file" },
    { y: 118, label: "MusicXML file" },
  ];
  return (
    <figure className="ss-diagram-figure">
      <svg
        viewBox="0 0 360 150"
        role="img"
        aria-label="One recognition flows to three outputs: playback on the page, a MIDI file and a MusicXML file"
      >
        <rect x="1" y="1" width="358" height="148" rx="10" fill="#f4f2eb" stroke="#0e5a48" />
        <rect x="22" y="56" width="106" height="38" rx="8" fill="#0e5a48" />
        <text x="75" y="72" textAnchor="middle" fontSize="12" fill="#f4f2eb">One</text>
        <text x="75" y="86" textAnchor="middle" fontSize="12" fill="#f4f2eb">recognition</text>
        {outputs.map((out) => (
          <g key={out.label}>
            <path
              d={`M128 75 C 160 75, 160 ${out.y + 16}, 196 ${out.y + 16}`}
              fill="none"
              stroke="#0e5a48"
              strokeWidth="1.5"
            />
            <rect x="196" y={out.y} width="140" height="32" rx="8" fill="none" stroke="#0e5a48" />
            <text x="266" y={out.y + 20} textAnchor="middle" fontSize="12" fill="#0e5a48">
              {out.label}
            </text>
          </g>
        ))}
      </svg>
      <figcaption>
        One recognition: hear it on the page first, then take the same notes as MIDI or MusicXML.
      </figcaption>
    </figure>
  );
}

/** The section's own expectation-setting, as a table: source in, playback out. */
function SourcePlaybackTable() {
  return (
    <table>
      <caption>What you upload, and what the playback sounds like</caption>
      <thead>
        <tr>
          <th scope="col">The source</th>
          <th scope="col">The playback</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>Straight, well-lit scan or photo of printed music — even page, clear noteheads</td>
          <td>Plays back truest</td>
        </tr>
        <tr>
          <td>Crumpled, handwritten or dim pages</td>
          <td>Harder to read — it sounds exactly as good as the read was</td>
        </tr>
      </tbody>
    </table>
  );
}

const sectionAsides: Record<string, ReactNode> = {
  "what-you-hear": <PlaybackFigure />,
  "from-sound-to-files": <OutputsFlowFigure />,
};

// A landing_variant in the /pdf-to-musicxml/ family: same header, footer,
// type and section components, and the site's own converter (no new tool).
// Like every sibling tool page, the converter sits in the hero so the whole
// tool loop fits the first screen at 1440x900; the "converter" section below
// keeps its explaining copy and the #converter anchor.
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
          <ConvertTool strings={strings} primaryDownload="midi" />
        </HeroTool>

        {content.sections.map((section) =>
          section.id === "converter" ? (
            <Section key={section.id} id={section.id} title={section.title} lead={leadOf(section.body)} />
          ) : (
            <Section key={section.id} id={section.id} title={section.title} lead={leadOf(section.body)} aside={sectionAsides[section.id]}>
              {section.id === "clean-scores" ? <SourcePlaybackTable /> : null}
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
