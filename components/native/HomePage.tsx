import ConverterTool from "./ConverterTool";
import { renderProse } from "@/lib/prose";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { uiStringsFor } from "@/lib/ui-strings";
import type { NativeRouteProps } from "./registry";

export default function HomePage({ content, config }: NativeRouteProps) {
  const t = uiStringsFor("en");
  const byId = new Map(content.sections.map((s) => [s.id, s]));
  const tool = byId.get("tool");
  const how = byId.get("how-it-works");
  const limits = byId.get("honest-limits");
  const output = byId.get("sample-output");
  const start = byId.get("start");
  const faq = content.faq ?? [];

  return (
    <>
      <SiteHeader config={config} />
      <main id="main">
        <div className="band">
          <div className="container band-inner">
            <div>
              <h1>{content.h1}</h1>
              <p className="lede">{renderProse(content.heroText)}</p>
            </div>
            <div className="stage" id="convert">
              <h2 className="tool-title">{tool?.title}</h2>
              <ConverterTool t={t} />
            </div>
          </div>
        </div>

        <section aria-labelledby="how-h">
          <div className="container steps">
            <div>
              <h2 id="how-h">{how?.title}</h2>
              <p className="section-body">{how?.body}</p>
              <ol>
                {(how?.steps ?? []).map((s) => (
                  <li key={s.title}>
                    <div>
                      <h3>{s.title}</h3>
                      <p>{s.body}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
            <figure className="fig">
              <img src="/images/scoring-a-page.png" alt="A phone photographing a page of printed sheet music on a music desk" loading="lazy" />
              <figcaption>The input any visitor already has: an ordinary paper page and a phone.</figcaption>
            </figure>
          </div>
        </section>

        <section aria-labelledby="limits-h">
          <div className="container twocol">
            <div>
              <h2 id="limits-h">{limits?.title}</h2>
              <p>{limits?.body}</p>
            </div>
            <figure className="fig">
              <img src="/images/worn-photocopy.png" alt="A faded photocopy of printed sheet music with uneven print" loading="lazy" />
              <figcaption>Faint photocopies are where the reading struggles most.</figcaption>
            </figure>
          </div>
        </section>

        <section aria-labelledby="output-h">
          <div className="container">
            <div className="twocol">
              <div>
                <h2 id="output-h">{output?.title}</h2>
                <p>{output?.body}</p>
                <div className="cards">
                  {(output?.items ?? []).slice(0, 3).map((it) => (
                    <div className="card" key={it.title}>
                      <h3>{it.title}</h3>
                      <p>{it.body}</p>
                    </div>
                  ))}
                </div>
              </div>
              <figure className="fig">
                <img src="/images/score-at-the-piano.png" alt="A person playing piano from a printed score" loading="lazy" />
                <figcaption>{output?.items?.[3]?.body}</figcaption>
              </figure>
            </div>
          </div>
        </section>

        {faq.length > 0 && (
          <section aria-labelledby="faq-h">
            <div className="container faq">
              <h2 id="faq-h">Questions before you start</h2>
              {faq.map((f) => (
                <details key={f.question}>
                  <summary>{f.question}</summary>
                  <p>{f.answer}</p>
                </details>
              ))}
            </div>
          </section>
        )}

        <div className="close">
          <h2>{start?.title}</h2>
          <p>{start?.body}</p>
          <a className="btn btn-primary close-btn" href="#convert">Convert a page now</a>
        </div>
      </main>
      <SiteFooter config={config} />
    </>
  );
}
