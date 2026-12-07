import { renderProse } from "@/lib/prose";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import PricingPlans from "@/components/site/PricingPlans";
import type { NativeRouteProps } from "./registry";

export default function PricingPage({ content, config }: NativeRouteProps) {
  const plans = content.sections.find((s) => s.id === "plans");
  const comp = content.sections.find((s) => s.id === "comparison");
  const table = comp?.table;
  const faq = content.faq ?? [];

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

        <section id={plans?.id} aria-labelledby="plans-h">
          <div className="container">
            <h2 id="plans-h">{plans?.title}</h2>
            <p className="section-body">{renderProse(plans?.body ?? "")}</p>
            <PricingPlans items={(plans?.items ?? []).map(({ title, body }) => ({ title, body }))} />
          </div>
        </section>

        {table && (
          <section id={comp?.id} aria-labelledby="compare-h">
            <div className="container">
              <h2 id="compare-h">{comp?.title}</h2>
              <p className="section-body">{renderProse(comp?.body ?? "")}</p>
              <div className="tablewrap">
                <table>
                  {table.caption && <caption>{table.caption}</caption>}
                  <thead>
                    <tr>{table.columns.map((c) => <th key={c} scope="col">{c}</th>)}</tr>
                  </thead>
                  <tbody>
                    {table.rows.map((r) => (
                      <tr key={r.cells[0]}>
                        {r.cells.map((c, i) =>
                          i === 0 ? <th key={i} scope="row">{c}</th> : <td key={i}>{c}</td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {table.lastCheckedAt && (
                <p className="table-note">
                  Checked <time dateTime={table.lastCheckedAt}>{table.lastCheckedAt}</time>
                </p>
              )}
            </div>
          </section>
        )}

        <section aria-labelledby="pfaq-h">
          <div className="container faq">
            <h2 id="pfaq-h">{content.sections.find((s) => s.id === "faq")?.title}</h2>
            <p className="section-body">{renderProse(content.sections.find((s) => s.id === "faq")?.body ?? "")}</p>
            {faq.map((f) => (
              <details key={f.question}>
                <summary>{f.question}</summary>
                <p>{f.answer}</p>
              </details>
            ))}
          </div>
        </section>

        <div className="close">
          <h2>Try it before you decide</h2>
          <p>The free plan converts complete pages, no sign-up — see what you get before you pay anything.</p>
          <a className="btn-primary" href="/#convert">Convert a page free</a>
        </div>
      </main>
      <SiteFooter config={config} />
    </>
  );
}
