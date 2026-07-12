"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export default function TopNav() {
  const pathname = usePathname();
  const isActive = (href: string) =>
    href === "/scan" ? pathname === "/scan" : pathname.startsWith(href);

  const linkBase =
    "text-on-surface-variant hover:text-primary active:opacity-70 transition-colors rounded-full px-md py-sm flex flex-col items-center min-w-[44px] min-h-[44px] justify-center";

  return (
    <header
      className="w-full sticky top-0 z-50 bg-surface/95 backdrop-blur shadow-[0_4px_32px_rgba(0,0,0,0.02)] pt-[env(safe-area-inset-top)]"
    >
      <div className="flex items-center justify-between px-md md:px-gutter py-sm max-w-container-max mx-auto">
        <Link
          href="/scan"
          className="flex items-center gap-sm active:opacity-70 transition-opacity"
          aria-label="ElementMe home — go to scan"
        >
          <span className="material-symbols-outlined text-primary text-icon-md icon-fill" aria-hidden="true">
            clinical_notes
          </span>
          <span className="font-headline-md text-headline-md font-bold text-primary">ElementMe</span>
        </Link>
        <nav className="flex items-center gap-sm" aria-label="Primary">
          <Link
            href="/profile/setup"
            aria-current={isActive("/profile/setup") ? "page" : undefined}
            className={`${linkBase} ${isActive("/profile/setup") ? "text-primary" : ""}`}
            aria-label="Edit your profile"
            title="Profile"
          >
            <span className="material-symbols-outlined" aria-hidden="true">person</span>
          </Link>
          <Link
            href="/scan"
            aria-current={isActive("/scan") ? "page" : undefined}
            className={`${linkBase} ${isActive("/scan") ? "text-primary" : ""}`}
            aria-label="Scan a product"
            title="Scan"
          >
            <span className="material-symbols-outlined" aria-hidden="true">barcode_scanner</span>
          </Link>
          <Link
            href="/logout"
            className={linkBase}
            aria-label="Log out"
            title="Log out"
          >
            <span className="material-symbols-outlined" aria-hidden="true">logout</span>
          </Link>
        </nav>
      </div>
    </header>
  );
}
