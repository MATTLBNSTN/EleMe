"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/**
 * Swiss-Minimalism top nav. Sticky bar, hairline bottom border, Inter,
 * square corners, inline SVG icons (no icon font). One TopNav component is
 * used on both v8 and v1 product paths; both get the Swiss styling. Keeps
 * the routes (/scan, /profile/setup, /logout) and usePathname active state.
 */
export default function TopNav() {
  const pathname = usePathname();
  const isActive = (href: string) =>
    href === "/scan" ? pathname === "/scan" : pathname.startsWith(href);

  const linkBase =
    "text-ink-muted hover:text-ink active:opacity-70 transition-colors px-md py-sm flex flex-col items-center min-w-[44px] min-h-[44px] justify-center";

  return (
    <header
      className="font-swiss w-full sticky top-0 z-50 bg-canvas border-b border-hairline pt-[env(safe-area-inset-top)]"
    >
      <div className="flex items-center justify-between px-md md:px-gutter py-sm max-w-container-max mx-auto">
        <Link
          href="/scan"
          className="flex items-center gap-sm active:opacity-70 transition-opacity"
          aria-label="ElementMe home — go to scan"
        >
          <span className="text-[15px] font-bold text-accent tracking-[0.12em] uppercase">ElementMe</span>
        </Link>
        <nav className="flex items-center gap-sm" aria-label="Primary">
          <Link
            href="/profile/setup"
            aria-current={isActive("/profile/setup") ? "page" : undefined}
            className={`${linkBase} ${isActive("/profile/setup") ? "text-ink" : ""}`}
            aria-label="Edit your profile"
            title="Profile"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
              <circle cx="12" cy="8" r="4" />
              <path d="M4 21v-1a8 8 0 0 1 16 0v1" />
            </svg>
          </Link>
          <Link
            href="/scan"
            aria-current={isActive("/scan") ? "page" : undefined}
            className={`${linkBase} ${isActive("/scan") ? "text-ink" : ""}`}
            aria-label="Scan a product"
            title="Scan"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
              <path d="M3 7V5a2 2 0 0 1 2-2h2" />
              <path d="M17 3h2a2 2 0 0 1 2 2v2" />
              <path d="M21 17v2a2 2 0 0 1-2 2h-2" />
              <path d="M7 21H5a2 2 0 0 1-2-2v-2" />
              <path d="M7 8v8M11 8v8M15 8v8M19 8v8" />
            </svg>
          </Link>
          <Link
            href="/logout"
            className={linkBase}
            aria-label="Log out"
            title="Log out"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
              <path d="M16 17l5-5-5-5" />
              <path d="M21 12H9" />
            </svg>
          </Link>
        </nav>
      </div>
    </header>
  );
}
