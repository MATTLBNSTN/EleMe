/** Formatting helpers for the v8 product page. The data model stores raw
 *  numerics; these derive FE-ready strings at render time. */

import type { Money } from "@/lib/product-v8";

/** "5.0%" or "—" when concentration is unknown. */
export function formatConcentration(value: number | null, unit = "%"): string {
  if (value == null) return "—";
  return `${value.toFixed(1)}${unit}`;
}

/** Money already carries a `formatted` field; fall back to amount+currency. */
export function formatMoney(m: Money | undefined | null): string {
  if (!m) return "—";
  return m.formatted || `${m.currency} ${m.amount}`;
}

/** Stars for a 0–5 rating, e.g. 4.6 → "★★★★⯨". */
export function formatStars(score: number): string {
  const full = Math.floor(score);
  const half = score - full >= 0.25 && score - full < 0.75;
  const rounded = score - full >= 0.75 ? full + 1 : full;
  return "★".repeat(rounded) + (half ? "⯨" : "");
}
