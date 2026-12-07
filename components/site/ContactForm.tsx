"use client";

import { useState } from "react";

/** The contact form: posts to the site's own Worker, which stores the message in D1. */
export default function ContactForm({ doneLabel }: { doneLabel?: string }) {
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    setBusy(true);
    setStatus("");
    try {
      const res = await fetch("/api/_site/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: String(data.get("email") ?? ""),
          message: String(data.get("message") ?? ""),
        }),
      });
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      if (res.ok) {
        setStatus(doneLabel ?? "Thank you — your message is stored and we will reply to your email.");
        form.reset();
      } else {
        setStatus(
          body.error === "invalid_email"
            ? "Please enter a valid email address so we can reply."
            : body.error === "invalid_message"
              ? "Please write a message first."
              : "Sorry — the message could not be stored. Please try again in a moment."
        );
      }
    } catch {
      setStatus("Sorry — the message could not be stored. Please try again in a moment.");
    }
    setBusy(false);
  }

  return (
    <form className="contact-form" data-shipsite-contact onSubmit={onSubmit}>
      <label htmlFor="cf-email">Your email (so we can reply)</label>
      <input id="cf-email" type="email" name="email" required autoComplete="email" />
      <label htmlFor="cf-message">Your message</label>
      <textarea id="cf-message" name="message" rows={7} required />
      <button className="btn-primary" type="submit" disabled={busy} aria-busy={busy}>
        {busy ? "Sending…" : "Send message"}
      </button>
      <p data-shipsite-status role="status" aria-live="polite">{status}</p>
    </form>
  );
}
