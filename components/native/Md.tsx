// [label](href) markdown links, without a parser. Kept out of page
// components so no page file carries regex literals.
const MD_LINK = new RegExp("\\[([^\\]\\n]+)\\]\\(([^)\\s]+)\\)", "g");

type LinkPart = { text: string; href?: string; external?: boolean };

function parseLinks(text: string): LinkPart[] {
  const parts: LinkPart[] = [];
  let last = 0;
  text.replace(MD_LINK, (whole, label: string, href: string, at: number) => {
    if (at > last) parts.push({ text: text.slice(last, at) });
    parts.push({ text: label, href, external: href.startsWith("http") });
    last = at + whole.length;
    return whole;
  });
  if (last < text.length) parts.push({ text: text.slice(last) });
  return parts;
}

export function Md({ text }: { text: string }) {
  return (
    <>
      {parseLinks(text).map((part, i) =>
        part.href ? (
          <a
            key={i}
            href={part.href}
            data-prose-link=""
            {...(part.external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
          >
            {part.text}
          </a>
        ) : (
          <span key={i}>{part.text}</span>
        ),
      )}
    </>
  );
}
