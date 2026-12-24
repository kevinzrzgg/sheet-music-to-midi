import type { NativeRouteProps } from "./registry";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { Section, Points } from "@/components/Layout";
import ContactForm from "./ContactForm";
import { uiStringsFor } from "@/lib/ui-strings";

/** This page's content shape: the approved copy's fields, read defensively so the
 * renderer always compiles against the registry's shared PageContent type. */
type ContactContent = {
  h1?: string;
  heroText?: string;
  ctas?: { label: string; href: string; primary?: boolean }[];
  sections?: {
    id: string;
    title?: string;
    body?: string;
    items?: { title: string; body: string }[];
  }[];
};

/** /contact/ — the page's job is one: give the visitor the way to reach the owner
 * and the words that make the answer concrete. The form sits where the eye lands,
 * directly under the heading; what to write, what we cannot help with and what
 * comes back follow it, in the copy's order. */
export default function ContactPage({ content, config, route }: NativeRouteProps) {
  const iso = route?.lastModified;
  const parsed = iso ? new Date(iso) : null;
  const updated = iso && parsed && !Number.isNaN(parsed.getTime())
    ? {
        dateTime: iso.slice(0, 10),
        label: parsed.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }),
      }
    : null;
  const page = content as unknown as ContactContent;
  const sections = page.sections ?? [];
  const byId = new Map(sections.map((section) => [section.id, section]));
  const whatToWrite = byId.get("what-to-write-about");
  const limits = byId.get("cannot-help-with");
  const expect = byId.get("what-you-get-back");
  const back = (page.ctas ?? []).find((cta) => cta.label === "Back to the converter") ?? (page.ctas ?? [])[0];
  const strings = uiStringsFor(config.language ?? "en");
  const labels = {
    emailLabel: strings.contactEmailLabel,
    emailPlaceholder: strings.contactEmailPlaceholder,
    messageLabel: strings.contactMessageLabel,
    messagePlaceholder: strings.contactMessagePlaceholder,
    send: strings.contactSend,
    sending: strings.contactSending,
    statusStored: strings.contactStatusStored,
    statusInvalidEmail: strings.contactStatusInvalidEmail,
    statusFailed: strings.contactStatusFailed,
    statusOffline: strings.contactStatusOffline,
  };

  return (
    <>
      <SiteHeader config={config} />
      <main id="main">
        <header className="page-hero contact-hero">
          <div className="ss-container">
            <h1>{page.h1}</h1>
            <p className="lead">{page.heroText}</p>
            {config.contactEmail ? (
              <p className="contact-mail">
                <a href={`mailto:${config.contactEmail}`}>{config.contactEmail}</a>
              </p>
            ) : null}
            {back ? (
              <p className="contact-back">
                <a className="ss-secondary" href={back.href}>{back.label}</a>
              </p>
            ) : null}
          </div>
        </header>

        <div className="ss-container">
          <div className="contact-column">
            <ContactForm labels={labels} />
          </div>
        </div>

        {whatToWrite ? (
          <Section id={whatToWrite.id} title={whatToWrite.title} lead={whatToWrite.body}>
            <Points
              items={(whatToWrite.items ?? []).map((item) => ({ key: item.title, title: item.title, text: item.body }))}
            />
          </Section>
        ) : null}

        {limits ? (
          <Section id={limits.id} title={limits.title} lead={limits.body}>
            <Points
              items={(limits.items ?? []).map((item) => ({ key: item.title, title: item.title, text: item.body }))}
            />
          </Section>
        ) : null}

        {expect ? (
          <Section id={expect.id} title={expect.title} lead={expect.body} />
        ) : null}

        {updated ? (
          <p className="page-updated">
            Last updated <time dateTime={updated.dateTime}>{updated.label}</time>
          </p>
        ) : null}
      </main>
      <SiteFooter config={config} />
    </>
  );
}
