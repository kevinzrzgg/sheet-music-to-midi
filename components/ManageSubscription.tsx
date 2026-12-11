"use client";

import { useEffect, useState } from "react";
import { Container } from "@/components/Layout";

// Where a buyer manages or cancels: the site's billing portal, which goes on to
// the payment platform's own page. Named the same way in the FAQ and the terms.
export function ManageSubscription() {
  const [notice, setNotice] = useState("");
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("no_subscription") === "1") {
      setNotice("No active subscription is on this account. If you paid with a different email, sign in with that one.");
    }
  }, []);
  return (
    <Container>
      <div className="manage-sub">
        <p>
          Already subscribed?{" "}
          <a className="manage-link" href="/api/pay/portal" data-shipsite-billing-portal="subscription">
            Manage or cancel your subscription
          </a>
        </p>
        {notice ? <p className="manage-notice" role="status">{notice}</p> : null}
        <p className="manage-notice checkout-unavailable" role="status">Checkout could not start. Please try again.</p>
      </div>
    </Container>
  );
}
