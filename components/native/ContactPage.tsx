import { Container, Section, Points, Closing } from "@/components/Layout";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { Md } from "./Md";
import type { NativeRouteProps } from "./registry";
import ContactForm from "./ContactForm";

type SectionShape = { id: string; title: string; body: string; items?: { title: string; body: string }[] };

export default function ContactPage({
  content,
  config,
}: NativeRouteProps) {
  const byId = new Map(content.sections.map((section) => [section.id, section]));
  const whatToWrite = byId.get("what-to-write");
  const limits = byId.get("limits");
  const include = byId.get("include");
  const rest = content.sections.filter(
    (section) => !["what-to-write", "limits", "include"].includes(section.id),
  );

  return (
    <>
      <SiteHeader config={config as never} currentPath="/contact/" />
      <main id="main">
        <Container>
          <section className="page-hero">
            <h1>{content.h1}</h1>
            <p className="lead"><Md text={content.heroText} /></p>
            <p className="page-updated">
              Last updated <time dateTime="2026-12-07">7 December 2026</time>
            </p>
          </section>
        </Container>
        <Section
          id="write-to-us"
          title="Write to us"
          lead="Messages go straight to the people who run the tool. You will hear back by email."
        >
          <ContactForm
            labels={{
              emailLabel: "Your email — for the reply",
              emailPlaceholder: "you@example.com",
              messageLabel: "Your message",
              messagePlaceholder: "What happened, and with which score?",
              send: "Send message",
              sending: "Sending…",
            }}
          />
        </Section>
        {whatToWrite ? (
          <Section
            id={whatToWrite.id}
            title={whatToWrite.title}
            lead={Md({ text: whatToWrite.body })}
            band
            aside={
              <table>
                <thead>
                  <tr>
                    <th scope="col">Topic</th>
                    <th scope="col">What to include</th>
                  </tr>
                </thead>
                <tbody>
                  <tr><td>Wrong conversion</td><td>The score page and what you expected</td></tr>
                  <tr><td>Billing</td><td>Your Waffo receipt number</td></tr>
                  <tr><td>Failing score</td><td>The kind of score and what the tool should do</td></tr>
                  <tr><td>Privacy</td><td>What is held, or what to delete</td></tr>
                </tbody>
              </table>
            }
          >
            <Points
              items={(whatToWrite.items ?? []).map((item, index) => ({
                title: item.title,
                text: Md({ text: item.body }),
                key: `w${index}`,
              }))}
            />
          </Section>
        ) : null}
        {include ? (
          <Section id={include.id} title={include.title} lead={Md({ text: include.body })} />
        ) : null}
        {limits ? (
          <Section id={limits.id} title={limits.title} lead={Md({ text: limits.body })}>
            <Points
              items={(limits.items ?? []).map((item, index) => ({
                title: item.title,
                text: Md({ text: item.body }),
                key: `l${index}`,
              }))}
            />
          </Section>
        ) : null}
        {rest.map((section) => (
          <Section key={section.id} id={section.id} title={section.title} lead={section.body ? Md({ text: section.body }) : undefined} />
        ))}
        <Closing
          id="convert"
          title="Or try the tool first"
          line="Many questions answer themselves once you have run a page through the converter — the result is where a conversation starts."
          action={
            <a className="btn-primary" href="/">
              Convert a page free
            </a>
          }
        />
      </main>
      <SiteFooter config={config as never} />
    </>
  );
}
