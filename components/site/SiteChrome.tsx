"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import type { SiteConfig } from "@/lib/site-config";

/** The staff-and-notehead brand mark from the approved comp. */
export function BrandMark({ size = 30 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <g stroke="currentColor" strokeWidth="2">
        <line x1="8" y1="22" x2="56" y2="22" />
        <line x1="8" y1="28" x2="56" y2="28" />
        <line x1="8" y1="34" x2="56" y2="34" />
        <line x1="8" y1="40" x2="56" y2="40" />
        <line x1="8" y1="46" x2="56" y2="46" />
      </g>
      <ellipse cx="40" cy="40" rx="5.5" ry="4.2" fill="#8a5a12" />
      <rect x="44.4" y="19" width="2" height="21" fill="#8a5a12" />
    </svg>
  );
}

function isActive(pathname: string | null, href: string) {
  if (href === "/") return pathname === "/";
  return Boolean(pathname && pathname.startsWith(href.replace(/\/$/, "")));
}

function NavLinks({
  config,
  pathname,
  onNavigate,
}: {
  config: SiteConfig;
  pathname: string | null;
  onNavigate?: () => void;
}) {
  return (
    <>
      {config.nav.map((item) => (
        <Link
          key={item.href}
          href={item.href}
          aria-current={isActive(pathname, item.href) ? "page" : undefined}
          onClick={onNavigate}
        >
          {item.label}
        </Link>
      ))}
      <Link
        href="/contact/"
        aria-current={isActive(pathname, "/contact/") ? "page" : undefined}
        onClick={onNavigate}
      >
        Contact
      </Link>
    </>
  );
}

export function SiteHeader({ config, currentPath }: { config: SiteConfig; currentPath?: string }) {
  const routerPathname = usePathname();
  const pathname = currentPath ?? routerPathname;
  const [open, setOpen] = useState(false);
  return (
    <header className="site-header">
      <a className="skip-link" href="#main">Skip to content</a>
      <nav className="nav" aria-label="Main">
        <Link className="brand" href="/" data-shipsite-brand>
          {config.brandLogo ? (
            <img className="brand-logo" src={config.brandLogo} alt="" width={24} height={24} />
          ) : (
            <BrandMark />
          )}
          <span>Sheet Music to MIDI</span>
        </Link>
        <div className="navlinks">
          <NavLinks config={config} pathname={pathname} />
        </div>
        <button
          type="button"
          className="nav-menu-btn"
          aria-expanded={open}
          aria-label={open ? "Close menu" : "Open menu"}
          onClick={() => setOpen((v) => !v)}
        >
          <span aria-hidden="true">{open ? "✕" : "☰"}</span>
        </button>
      </nav>
      {open && (
        <div className="nav-mobile">
          <NavLinks config={config} pathname={pathname} onNavigate={() => setOpen(false)} />
        </div>
      )}
    </header>
  );
}

export function SiteFooter({ config }: { config: SiteConfig }) {
  const groups = config.footerGroups ?? [];
  return (
    <footer className="site-footer">
      <div className="foot">
        {groups.map((group) => (
          <div key={group.title}>
            <h4>{group.title}</h4>
            {group.links.map((link) => (
              <Link key={link.href} href={link.href}>
                {link.label}
              </Link>
            ))}
          </div>
        ))}
      </div>
      <p className="finenote">
        {config.footerNote ??
          "Sheet Music to MIDI is an independent site run by its owner and is not affiliated with any notation software named here. Your scores are read in your own browser and never uploaded."}{" "}
        <Link href="/contact/">Contact us</Link>
      </p>
    </footer>
  );
}
