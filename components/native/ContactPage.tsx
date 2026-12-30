import type { NativeRouteProps } from "./registry";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { Section, Points } from "@/components/Layout";
import ContactForm from "./ContactForm";
import { Md } from "./Md";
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
        <header className="page-hero contact-hero ss-brand-band">
          <div className="ss-container contact-grid">
            <div className="contact-main">
              <h1>{page.h1}</h1>
              <p className="lead">{page.heroText}</p>
              {config.contactEmail ? (
                <p className="contact-mail">
                  <a href={`mailto:${config.contactEmail}`}>{config.contactEmail}</a>
                </p>
              ) : null}
              <ContactForm labels={labels} />
              {back ? (
                <p className="contact-back">
                  <a className="ss-secondary" href={back.href}>{back.label}</a>
                </p>
              ) : null}
            </div>
            {sections[0] ? (
              <aside className="contact-aside" aria-labelledby="contact-what">
                <h2 id="contact-what">{sections[0].title}</h2>
                {sections[0].body ? <Md text={sections[0].body} /> : null}
                {sections[0].items?.length ? (
                  <Points
                    items={sections[0].items.map((item) => ({ key: item.title, title: item.title, text: <Md text={item.body} /> }))}
                  />
                ) : null}
              </aside>
            ) : null}
          </div>
        </header>

        {sections.slice(1).map((section) => (
          <Section
            key={section.id}
            id={section.id}
            title={section.title}
            lead={section.body ? <Md text={section.body} /> : undefined}
          >
            {section.items?.length ? (
              <Points
                items={section.items.map((item) => ({ key: item.title, title: item.title, text: <Md text={item.body} /> }))}
              />
            ) : null}
          </Section>
        ))}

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
