/** A quiet related-pages nav: one line of links to the pages beside this one.
 * The label is chrome (`strings.relatedPages` from lib/ui-strings); the link
 * labels are the routes' own navLabels from lib/site-config.json. */
export default function RelatedPages({
  label,
  links,
}: {
  label: string;
  links: { label: string; href: string }[];
}) {
  if (!links.length) return null;
  return (
    <nav className="page-updated ss-container" aria-label={label}>
      <p>
        {label}:{" "}
        {links.map((link, index) => (
          <span key={link.href}>
            {index > 0 ? " · " : null}
            <a href={link.href}>{link.label}</a>
          </span>
        ))}
      </p>
    </nav>
  );
}
