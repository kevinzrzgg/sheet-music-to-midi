"use client";

// The contact form: posts to the site's own Worker, which stores the message
// in D1 and answers with what happened.
import { useState } from "react";

type Labels = {
  emailLabel: string;
  emailPlaceholder: string;
  messageLabel: string;
  messagePlaceholder: string;
  send: string;
  sending: string;
};

export default function ContactForm({ labels }: { labels: Labels }) {
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function send(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setBusy(true);
    setStatus(null);
    try {
      const res = await fetch("/api/_site/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: String(data.get("email") ?? ""),
          message: String(data.get("message") ?? ""),
        }),
      });
      const body = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (res.ok && body?.ok) {
        setStatus("Thank you — your message is stored and will be answered by email.");
        form.reset();
      } else {
        setStatus(
          body?.error === "invalid_email"
            ? "That email address does not look right — check it and send again."
            : "The message could not be stored just now. Please try again in a moment.",
        );
      }
    } catch {
      setStatus("The message could not be sent. Please try again in a moment.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="contact-form" data-shipsite-contact onSubmit={send}>
      <label>
        {labels.emailLabel}
        <input
          type="email"
          name="email"
          required
          autoComplete="email"
          placeholder={labels.emailPlaceholder}
        />
      </label>
      <label>
        {labels.messageLabel}
        <textarea name="message" required rows={6} placeholder={labels.messagePlaceholder} />
      </label>
      <div className="contact-send">
        <button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy}>
          {busy ? labels.sending : labels.send}
        </button>
      </div>
      <p className="contact-status" data-shipsite-status role="status" aria-live="polite">
        {status}
      </p>
    </form>
  );
}
