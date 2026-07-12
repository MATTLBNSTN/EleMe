"use client";

import { useState } from "react";

/**
 * Renders a product photo when we have a real image URL, falling back to the
 * spa-icon placeholder when we don't (no image collected yet) or when the
 * remote image fails to load (hotlink-blocked, dead URL, etc.). Client-side
 * so the fallback can react to <img> onError at runtime.
 */
export default function ProductImage({
  src,
  alt,
}: {
  src: string | null;
  alt: string;
}) {
  const [failed, setFailed] = useState(false);
  const show = src && !failed;

  return (
    <div className="h-48 w-full bg-primary-container relative flex items-center justify-center overflow-hidden">
      {show ? (
        // Plain <img> (not next/image) so arbitrary retailer/brand domains
        // work without per-domain remotePatterns config. no-referrer bypasses
        // most hotlink protection.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt={alt}
          referrerPolicy="no-referrer"
          loading="lazy"
          onError={() => setFailed(true)}
          className="h-48 w-full object-cover"
        />
      ) : (
        <span
          className="material-symbols-outlined text-on-primary-container text-[72px] icon-fill"
          aria-hidden="true"
        >
          spa
        </span>
      )}
    </div>
  );
}
