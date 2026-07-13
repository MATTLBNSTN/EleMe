import type { Persona } from "@/lib/product-v8";
import { Card } from "./Card";

export default function PersonasPanel({ personas }: { personas: Persona[] }) {
  return (
    <Card title="Best Suited · Personas" meta={`${personas.length} profiles`}
      sub="Buyer archetypes most aligned with this formula"
    >
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-0 border border-hairline">
        {personas.map((p, i) => {
          const lastRow = i >= personas.length - (personas.length % 2 === 0 ? 2 : 1);
          return (
            <div
              key={p.id}
              className={`p-5 flex gap-3 border-b border-hairline ${
                i % 2 === 0 ? "sm:border-r sm:border-hairline" : ""
              } ${lastRow ? "border-b-0" : ""}`}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={p.avatar}
                alt={p.name}
                className="w-11 h-11 object-cover shrink-0 border border-hairline rounded-none"
              />
              <div className="flex-1">
                <div className="flex justify-between items-center">
                  <span className="text-sm font-bold text-ink">{p.name}</span>
                  <span className="text-2xl font-extrabold tracking-[-0.03em] text-ink">{p.matchPercentage}%</span>
                </div>
                <p className="text-[13px] text-ink-muted leading-relaxed my-1">{p.description}</p>
                <div className="flex gap-1 flex-wrap">
                  {p.tags.map((t) => (
                    <span
                      key={t}
                      className="text-[10px] px-2 py-1 border border-hairline uppercase tracking-[0.08em] font-semibold bg-canvas text-ink rounded-none"
                    >
                      {t}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </Card>
  );
}
