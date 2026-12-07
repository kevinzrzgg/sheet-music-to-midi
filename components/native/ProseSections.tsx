import { renderProse } from "@/lib/prose";

export type ProseSection = {
  id: string;
  title: string;
  body: string;
  items?: Array<{ title: string; body: string }>;
};

/**
 * A document page's sections: heading, prose, and any named sub-points as a
 * definition list. Used by the legal pages, which all read as documents.
 */
export function ProseSections({ sections }: { sections: ProseSection[] }) {
  return (
    <div className="prose">
      {sections.map((s) => (
        <section id={s.id} key={s.id} aria-labelledby={`sec-${s.id}`}>
          <h2 id={`sec-${s.id}`}>{s.title}</h2>
          <p>{renderProse(s.body)}</p>
          {(s.items ?? []).map((it) => (
            <dl key={it.title}>
              <dt>{it.title}</dt>
              <dd>{renderProse(it.body)}</dd>
            </dl>
          ))}
        </section>
      ))}
    </div>
  );
}
