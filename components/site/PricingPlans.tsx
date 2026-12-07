"use client";

type Item = { title: string; body: string };

/**
 * The pricing page's three tiers. The site launches free first and its paid
 * plans are not open for sale yet, so no plan carries a buy control: each paid
 * tier reads its allowances and a "open soon" line instead.
 */
export default function PricingPlans({ items }: { items: Item[] }) {
  const free = items[0];
  const pro = items[1];
  const studio = items[3];

  return (
    <div>
      <div className="tiers">
        <div className="tier">
          <h3>{free?.title}</h3>
          <div className="price">$0</div>
          <ul><li>{free?.body}</li></ul>
          <a className="btn-secondary tier-btn" href="/#convert">Use it free</a>
        </div>
        <div className="tier reco">
          <h3>{pro?.title ?? "Pro"}</h3>
          <div className="price">$1<span className="per"> first month</span></div>
          <p className="tier-note">Then $6/month. Cancel anytime.</p>
          <ul><li>{pro?.body}</li></ul>
          <p className="tier-soon">Open for sale soon</p>
        </div>
        <div className="tier">
          <h3>{studio?.title ?? "Studio"}</h3>
          <div className="price">$15<span className="per">/month</span></div>
          <p className="tier-note">Cancel anytime.</p>
          <ul><li>{studio?.body}</li></ul>
          <p className="tier-soon">Open for sale soon</p>
        </div>
      </div>
    </div>
  );
}
