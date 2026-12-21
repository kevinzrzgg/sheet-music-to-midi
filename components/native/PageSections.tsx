import type { ReactNode } from "react";

import { Closing, Faq, inline, Points, Section } from "../Layout";
import type { PageContent } from "../../lib/content";

/**
 * The site's shared section renderer. A page passes its approved content and
 * this maps the sections in the order the owner keeps them in Studio — never
 * by id. A section renders by its shape: prose, a point list, steps, a
 * picture, a comparison table; `closing` becomes the page's one closing band
 * whose single action goes back to this page's tool.
 */

export type SectionRow = {
  id: string;
  title: string;
  body?: string;
  items?: { title?: string; body: string }[];
  steps?: { title?: string; body: string }[];
  image?: { src: string; alt: string; credit?: string };
  table?: {
    caption?: string;
    columns: string[];
    rows: { cells: string[]; status?: string }[];
    lastCheckedAt?: string;
  };
};

export type FaqRow = { question: string; answer: string };

const rowsOf = (page: PageContent) => ((page.sections ?? []) as SectionRow[]).filter((row) => row && row.id !== "closing");
const closingRow = (page: PageContent) => ((page.sections ?? []) as SectionRow[]).find((row) => row && row.id === "closing");

function sectionChildren(row: SectionRow): ReactNode {
  const bits: ReactNode[] = [];
  if (row.steps?.length) bits.push(<Points key="steps" ordered items={row.steps.map((step) => ({ title: step.title, text: inline(step.body) }))} />);
  if (row.items?.length) bits.push(<Points key="items" items={row.items.map((item) => ({ title: item.title, text: inline(item.body) }))} />);
  if (row.image?.src) {
    bits.push(
      <figure key="image" className="ss-figure">
        <img src={row.image.src} alt={row.image.alt} loading="lazy" />
        {row.image.credit ? <figcaption>{inline(row.image.credit)}</figcaption> : null}
      </figure>,
    );
  }
  if (row.table?.rows?.length) {
    bits.push(
      <div key="table">
        <div className="ss-scroll">
          <table>
            {row.table.caption ? <caption>{inline(row.table.caption)}</caption> : null}
            <thead>
              <tr>{row.table.columns.map((column, index) => <th key={index} scope="col">{column}</th>)}</tr>
            </thead>
            <tbody>
              {row.table.rows.map((tableRow, index) => (
                <tr key={index}>
                  {tableRow.cells.map((cell, cellIndex) =>
                    cellIndex === 0 ? <th key={cellIndex} scope="row">{inline(cell)}</th> : <td key={cellIndex}>{inline(cell)}</td>,
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {row.table.lastCheckedAt ? (
          <p className="ss-note">
            Checked{" "}
            <time dateTime={row.table.lastCheckedAt}>
              {new Date(`${row.table.lastCheckedAt}T00:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" })}
            </time>
            .
          </p>
        ) : null}
      </div>,
    );
  }
  return bits.length ? <>{bits}</> : undefined;
}

export function PageSections({
  page,
  faqTitle,
  toolHref = "#convert",
  faqId = "faq",
}: {
  page: PageContent;
  faqTitle: string;
  toolHref?: string;
  faqId?: string;
}) {
  const rows = rowsOf(page);
  const closing = closingRow(page);
  const faq = (page.faq ?? []) as FaqRow[];
  return (
    <>
      {rows.map((row) => {
        const body = row.body ?? "";
        const paragraphs = body.includes("\n\n") ? body.split(/\n{2,}/).map((block, index) => <p key={index}>{inline(block)}</p>) : null;
        const extra = sectionChildren(row);
        const children = [paragraphs, extra].filter(Boolean);
        return (
          <Section key={row.id} id={row.id} title={row.title} lead={children.length ? undefined : body || undefined}>
            {children.length ? children : null}
          </Section>
        );
      })}
      {faq.length ? (
        <Section id={faqId} title={faqTitle}>
          <Faq items={faq.map((entry) => ({ question: entry.question, answer: entry.answer }))} />
        </Section>
      ) : null}
      {closing ? (
        <Closing
          id="closing"
          title={closing.title}
          line={closing.body}
          action={
            <a className="ss-primary" href={toolHref}>
              {closing.items?.[0]?.title ?? "Convert a page now"}
            </a>
          }
        />
      ) : null}
    </>
  );
}
