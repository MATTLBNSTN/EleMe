import type { MatchScore } from "@/lib/product-v8";
import { Card } from "./Card";

export default function MatchScorePanel({ matchScore }: { matchScore: MatchScore | null }) {
  if (!matchScore) {
    return (
      <Card title="Match Score" meta="/100">
        <div className="text-sentiment text-ink-faint">—</div>
        <div className="text-[12px] font-semibold uppercase tracking-[0.12em] text-ink-muted mb-4">Match · /100</div>
        <p className="text-[13px] text-ink-muted">
          Sign in and complete your skin profile to see your personalized match score. (The scoring engine is coming soon.)
        </p>
      </Card>
    );
  }

  return (
    <Card title="Match Score" meta="/100">
      <div className="text-match-score text-accent leading-none">{matchScore.score}</div>
      <div className="text-[12px] font-semibold uppercase tracking-[0.12em] text-ink-muted mt-2 mb-4">Match · /100</div>
      <p className="text-[13px] text-ink-muted mt-2 mb-4">
        Calculated from your skin profile vs formula signals.
      </p>
      <div className="mb-4">
        {matchScore.breakdown.map((b) => (
          <div key={b.name} className="mb-3.5">
            <div className="flex justify-between text-[12px] mb-1.5">
              <span>{b.name}</span>
              <span>
                {b.score} / {b.maxScore}
              </span>
            </div>
            <div className="h-1.5 bg-surface-2">
              <div className="swiss-bar-fill h-full bg-ink" style={{ width: `${b.barWidthPct}%` }} />
            </div>
          </div>
        ))}
      </div>
      <details className="border-t border-hairline-light pt-4 mt-2 group">
        <summary className="flex items-center justify-between cursor-pointer text-[12px] font-semibold uppercase tracking-[0.12em] text-ink min-h-11 list-none [&::-webkit-details-marker]:hidden hover:text-ink-muted">
          <span>How it&rsquo;s calculated</span>
          <span className="transition-transform group-open:rotate-180">↓</span>
        </summary>
        <p className="py-3 text-[13px] leading-relaxed text-ink-muted">{matchScore.methodology}</p>
      </details>
    </Card>
  );
}
