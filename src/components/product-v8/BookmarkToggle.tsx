"use client";

import { useState } from "react";

/**
 * The only client island on the v8 product page. Toggles aria-pressed and
 * fills the bookmark SVG. No data fetching, no props beyond the label —
 * backend persistence is out of scope for this slice.
 */
export default function BookmarkToggle({ label = "Bookmark" }: { label?: string }) {
  const [pressed, setPressed] = useState(false);
  return (
    <button
      type="button"
      className="inline-flex items-center justify-center w-11 h-11 bg-canvas border border-hairline text-ink transition-colors duration-200 ease-out hover:bg-ink hover:text-canvas rounded-none shrink-0"
      aria-label={label}
      aria-pressed={pressed}
      onClick={() => setPressed((p) => !p)}
    >
      <svg
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill={pressed ? "currentColor" : "none"}
        stroke="currentColor"
        strokeWidth={2}
      >
        <path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z" />
      </svg>
    </button>
  );
}
