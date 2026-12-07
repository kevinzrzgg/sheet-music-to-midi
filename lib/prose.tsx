import type { ReactNode } from "react";
import Link from "next/link";

/**
 * Approved copy prose may carry markdown links `[label](/path/)`. Render them as
 * real anchors instead of printing the bracket syntax as visible text.
 */
export function renderProse(text: string): ReactNode {
  const parts = text.split(/(\[[^\]]+\]\([^)]+\))/g);
  return parts.map((part, i) => {
    const m = part.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
    if (!m) return part;
    const [, label, href] = m;
    const internal = href.startsWith("/");
    return internal ? (
      <Link key={i} href={href}>{label}</Link>
    ) : (
      <a key={i} href={href} target="_blank" rel="noopener noreferrer">{label}</a>
    );
  });
}
