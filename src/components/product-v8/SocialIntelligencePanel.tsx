import type { SocialIntelligence } from "@/lib/product-v8";
import { Card } from "./Card";

export default function SocialIntelligencePanel({ si }: { si: SocialIntelligence }) {
  const good = si.themes.filter((t) => t.polarity === "good").length;
  const bad = si.themes.filter((t) => t.polarity === "bad").length;
  const { sentiment } = si;

  return (
    <Card title="Social Virality Pulse" meta={si.totalMentionsFormatted}>
      <p className="text-[12px] text-ink-muted mb-4">
        {si.windowDays}-day mention volume by theme · good vs friction
      </p>
      <div className="mb-4">
        {si.themes.map((t) => (
          <div key={t.theme} className="mb-4">
            <div className="flex justify-between text-[13px] mb-1.5">
              <span>
                {t.theme} · {t.mentionCountFormatted}
              </span>
              <span>{t.viralIndex}</span>
            </div>
            <div className="h-2 bg-surface-2 overflow-hidden">
              <div
                className={`swiss-bar-fill h-full ${t.polarity === "good" ? "bg-ink" : "bg-ink-muted"}`}
                style={{ width: `${t.viralIndex}%` }}
              />
            </div>
          </div>
        ))}
      </div>
      <div className="flex gap-6 text-[11px] uppercase tracking-[0.08em] text-ink-muted mt-2">
        <span>Good · {good}</span>
        <span>Bad · {bad}</span>
        <span>Viral index 0–100</span>
      </div>

      <div className="p-6 border border-hairline mt-6 bg-canvas">
        <div className="text-sentiment text-ink">{sentiment.headline}</div>
        <p className="text-sm text-ink-muted mt-3 mb-4">{sentiment.description}</p>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-0 border border-hairline">
          {[
            { pct: sentiment.positivePct, lbl: "Positive" },
            { pct: sentiment.neutralPct, lbl: "Neutral" },
            { pct: sentiment.negativePct, lbl: "Negative" },
          ].map((c, i) => (
            <div
              key={c.lbl}
              className={`p-4 py-2 text-center ${i < 2 ? "sm:border-r sm:border-hairline" : ""} ${i < 2 ? "border-b sm:border-b-0 border-hairline" : ""}`}
            >
              <div className="text-2xl font-extrabold tracking-[-0.03em] text-ink">{c.pct}%</div>
              <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-muted mt-1">{c.lbl}</div>
            </div>
          ))}
        </div>
      </div>

      <div className="mt-6">
        {si.topPosts.map((p, i) => (
          <div key={i} className="py-4 border-b border-hairline-light last:border-b-0">
            <blockquote className="text-sm leading-relaxed text-ink-soft mb-2 border-l-[3px] border-ink pl-3">
              &ldquo;{p.quote}&rdquo;
            </blockquote>
            <div className="flex gap-2 text-[11px] uppercase tracking-[0.08em] text-ink-muted pl-[15px] flex-wrap">
              <span>{p.author}</span>
              <span>·</span>
              <span>{p.date}</span>
              <span>·</span>
              <span>{p.platform}</span>
              <span>·</span>
              <span>{p.likesFormatted} likes</span>
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}
