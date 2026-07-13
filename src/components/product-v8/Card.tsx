import type { ReactNode } from "react";

/** Swiss-Minimalism bordered card with a title/meta header. Mirrors the
 *  `.card.bordered` + `.card-header` structure from newproductpage.html. */
export function Card({
  title,
  meta,
  sub,
  children,
  className = "",
}: {
  title: string;
  meta?: string;
  sub?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`bg-canvas border border-hairline p-6 ${className}`}>
      <div className="flex items-baseline justify-between mb-4 pb-3 border-b border-hairline-light">
        <h2 className="text-card-title text-ink">{title}</h2>
        {meta && (
          <span className="text-[12px] font-semibold uppercase tracking-[0.12em] text-ink-muted whitespace-nowrap">
            {meta}
          </span>
        )}
      </div>
      {sub && <p className="text-[12px] text-ink-muted mb-4">{sub}</p>}
      {children}
    </section>
  );
}
