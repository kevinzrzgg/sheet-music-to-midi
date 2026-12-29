"use client";

// The site's shared header and footer. Every page renders both; the look and
// the words come from the site's design and lib/site-config.json.

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import type { SiteConfig } from "@/lib/site-config";
import { uiStringsFor } from "@/lib/ui-strings";
import { AccountArea } from "@/components/AccountArea";
import { ResumeCheckout } from "@/components/native/ResumeCheckout";
import { SiteEvents } from "@/components/SiteEvents";
import { reportPageView } from "@/lib/events";

/** The brand's staff mark: five staff lines, a clef curve and two noteheads. */
export function StaffMark({ size = 28 }: { size?: number }) {
  const h = 20;
  const lines = [3.5, 7, 10.5, 14, 17.5];
  return (
    <svg width={size} height={(size * h) / 24} viewBox="0 0 24 20" aria-hidden="true" focusable="false">
      {lines.map((y) => (
        <line key={y} x1="0" y1={y} x2="24" y2={y} stroke="currentColor" strokeWidth="1" />
      ))}
      <path
        d="M6 15.5 C6 12, 8.5 10.5, 8.5 13 C8.5 15, 6.5 16.5, 5.5 16.5 C4 16.5, 3 15, 3.5 12.5 C4.2 9, 7 7.5, 8.5 9.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
      <ellipse cx="16.5" cy="12.5" rx="2.4" ry="1.9" fill="currentColor" transform="rotate(-14 16.5 12.5)" />
      <ellipse cx="21" cy="8.5" rx="2.4" ry="1.9" fill="currentColor" transform="rotate(-14 21 8.5)" />
    </svg>
  );
}

function BrandLockup({ compact, brandLogo }: { compact?: boolean; brandLogo?: string | null }) {
  return (
    <span className={`brand${compact ? " brand-compact" : ""}`}>
      <span className="brand-mark">
        {brandLogo
          ? <img className="brand-logo" src={brandLogo} alt="" width={28} height={24} />
          : <StaffMark />}
      </span>
      <span className="brand-words">
        <span className="brand-name">Sheet Music</span>
        <span className="brand-name">to MIDI</span>
      </span>
    </span>
  );
}

/** The site header: brand left, primary links (Convert, Pricing) plus a Tools
 * dropdown, the account right — all one row at every width. The other tool
 * pages live in the Tools dropdown on desktop and in the Menu panel on small
 * screens (disclosure pattern: aria-expanded, Escape closes, outside click
 * closes); every inner page also sits in the footer. (Owner, orq_rdcvtr91f8.) */
export function SiteHeader({ config }: { config: SiteConfig; currentPath?: string }) {
  useEffect(() => { reportPageView(); }, []);
  const t = uiStringsFor(config.language);
  // aria-current comes from the router, not from a prop each page has to pass.
  const pathname = usePathname();
  const here = pathname?.endsWith("/") ? pathname : pathname ? `${pathname}/` : "/";
  const labels: Record<string, string> = { "/": t.navConvert, "/pricing/": t.navPricing };
  const links = config.nav.map((item) => ({
    label: labels[item.href] ?? item.label,
    href: item.href,
  }));
  const toolItems = (config.navGroups ?? []).flatMap((group) =>
    group.items.map((item) => ({ label: item.label, href: item.href })),
  );
  const [toolsOpen, setToolsOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const navRef = useRef<HTMLElement | null>(null);
  const toolsButtonRef = useRef<HTMLButtonElement | null>(null);
  const menuButtonRef = useRef<HTMLButtonElement | null>(null);
  const toolsMenuId = useId();
  const mobileMenuId = useId();
  // Escape closes whichever menu is open and refocuses its toggle; a click
  // outside the nav closes both.
  useEffect(() => {
    if (!toolsOpen && !menuOpen) return;
    const away = (event: MouseEvent) => {
      const target = event.target as Node;
      if (!navRef.current?.contains(target) && !menuButtonRef.current?.contains(target)) { setToolsOpen(false); setMenuOpen(false); }
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setToolsOpen(false);
      setMenuOpen(false);
      if (toolsOpen) toolsButtonRef.current?.focus();
      else if (menuOpen) menuButtonRef.current?.focus();
    };
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", escape);
    };
  }, [toolsOpen, menuOpen]);
  return (
    <header className="site-header">
      <SiteEvents />
      <a className="skip-link" href="#main">{t.skipToContent}</a>
      <div className="ss-container header-row">
        <Link href="/" className="brand-link" aria-label="Sheet Music to MIDI — home">
          <BrandLockup brandLogo={config.brandLogo} />
        </Link>
        <nav className="site-nav" aria-label="Site" ref={navRef}>
          {links.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className={`nav-link${link.href === "/pricing/" ? " nav-pricing" : ""}`}
              aria-current={here === link.href ? "page" : undefined}
            >
              {link.label}
            </Link>
          ))}
          {toolItems.length > 0 ? (
            <div
              className="nav-group"
              onMouseEnter={() => setToolsOpen(true)}
              onMouseLeave={() => setToolsOpen(false)}
            >
              <button
                type="button"
                ref={toolsButtonRef}
                className="nav-link nav-tools"
                aria-expanded={toolsOpen}
                aria-controls={toolsMenuId}
                onClick={() => setToolsOpen((open) => !open)}
              >
                {t.navTools}
                <span className="nav-caret" aria-hidden="true">▾</span>
              </button>
              <ul id={toolsMenuId} className="nav-menu" hidden={!toolsOpen}>
                {toolItems.map((item) => (
                  <li key={item.href}>
                    <Link href={item.href} onClick={() => setToolsOpen(false)}>{item.label}</Link>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          <ul id={mobileMenuId} className="nav-mobile-menu" hidden={!menuOpen}>
            {/* At narrow widths the inline row keeps only brand, tools menu
                and account; the panel carries every page, Pricing included. */}
            {[...links, ...toolItems].map((item) => (
              <li key={item.href}>
                <Link href={item.href} onClick={() => setMenuOpen(false)}>{item.label}</Link>
              </li>
            ))}
          </ul>
        </nav>
        <div className="header-account">
          <button
            type="button"
            ref={menuButtonRef}
            className="nav-link nav-menu-toggle"
            aria-expanded={menuOpen}
            aria-controls={mobileMenuId}
            onClick={() => setMenuOpen((open) => !open)}
          >
            {t.navMenu}
          </button>
          <AccountArea planName={(planId) => (planId === "pro" ? "Pro" : planId === "studio" ? "Studio" : planId === "free" ? "Free" : planId.charAt(0).toUpperCase() + planId.slice(1))} />
        </div>
      </div>
      <ResumeCheckout />
    </header>
  );
}

/** The site footer: the config's link groups, then the small print. */
export function SiteFooter({ config }: { config: SiteConfig }) {
  const t = uiStringsFor(config.language);
  const groups = config.footerGroups ?? [];
  return (
    <footer className="site-footer">
      <div className="ss-container footer-inner">
        <div className="footer-grid">
          <div className="footer-brand">
            <Link href="/" className="brand-link" aria-label="Sheet Music to MIDI — home">
              <BrandLockup compact />
            </Link>
            <p className="footer-tagline">{t.footerTagline}</p>
            {config.contactEmail ? (
              <p className="footer-mail">
                <a className="footer-link" href={`mailto:${config.contactEmail}`}>{config.contactEmail}</a>
              </p>
            ) : null}
          </div>
          {groups.map((group) => (
            <div key={group.title} className="footer-group">
              <h2 className="footer-title">{group.title}</h2>
              <ul className="footer-links">
                {group.links.map((link) => (
                  <li key={link.href}>
                    <Link href={link.href} className="footer-link">{link.label}</Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        {config.footerNote ? <p className="footer-note">{config.footerNote}</p> : null}
      </div>
    </footer>
  );
}
