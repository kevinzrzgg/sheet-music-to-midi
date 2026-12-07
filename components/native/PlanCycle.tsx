"use client";

// The monthly/annual switch: both card sets stay in the HTML, the switch
// only decides which set shows.
import { useState, type ReactNode } from "react";

export default function PlanCycle({ monthly, annual }: { monthly: ReactNode; annual: ReactNode }) {
  const [cycle, setCycle] = useState<"monthly" | "annual">("monthly");
  return (
    <div>
      <div className="cycle-toggle" role="group" aria-label="Billing cycle">
        <button
          type="button"
          className="cycle-btn"
          aria-pressed={cycle === "monthly"}
          onClick={() => setCycle("monthly")}
        >
          Monthly
        </button>
        <button
          type="button"
          className="cycle-btn"
          aria-pressed={cycle === "annual"}
          onClick={() => setCycle("annual")}
        >
          Yearly — 2 months free
        </button>
      </div>
      <div hidden={cycle !== "monthly"}>{monthly}</div>
      <div hidden={cycle !== "annual"}>{annual}</div>
    </div>
  );
}
