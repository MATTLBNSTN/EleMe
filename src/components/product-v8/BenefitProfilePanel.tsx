import type { BenefitProfile, BenefitDimension } from "@/lib/product-v8";
import { Card } from "./Card";

/** Convert a polar coordinate (angle in degrees, value 0–100) to SVG xy. */
function pt(angle: number, value: number, cx = 120, cy = 120, r = 90): [number, number] {
  const rad = ((angle - 90) * Math.PI) / 180;
  return [cx + (r * value) / 100 * Math.cos(rad), cy + (r * value) / 100 * Math.sin(rad)];
}

function polyPoints(dims: BenefitDimension[], valueOf: (d: BenefitDimension) => number, step: number): string {
  return dims.map((d, i) => pt(i * step, valueOf(d)).join(",")).join(" ");
}

/** Benefit profile radar: verified (solid) vs claimed (dashed) + dimension list. */
export default function BenefitProfilePanel({ bp }: { bp: BenefitProfile }) {
  const dims = bp.dimensions;
  const step = 360 / Math.max(dims.length, 1);
  const ringValues = [25, 50, 75, 100];
  const [cx, cy, r] = [120, 120, 90] as const;

  return (
    <Card title="Benefit Profile" meta="0–100">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
        <svg className="w-full h-auto" viewBox="0 0 240 240" aria-label="Benefit profile radar" role="img">
          {/* grid rings */}
          {ringValues.map((g) => (
            <polygon
              key={g}
              points={dims.map((_, i) => pt(i * step, g).join(",")).join(" ")}
              fill="none"
              stroke="var(--swiss-hairline-light)"
              strokeWidth={1}
            />
          ))}
          {/* spokes */}
          {dims.map((_, i) => {
            const [x, y] = pt(i * step, 100);
            return <line key={i} x1={cx} y1={cy} x2={x} y2={y} stroke="var(--swiss-hairline-light)" strokeWidth={1} />;
          })}
          {/* verified polygon (solid, accent) */}
          <polygon
            points={polyPoints(dims, (d) => d.verifiedScore, step)}
            fill="var(--swiss-accent)"
            fillOpacity={0.15}
            stroke="var(--swiss-accent)"
            strokeWidth={2}
          />
          {/* claimed polygon (dashed, muted) */}
          <polygon
            points={polyPoints(dims, (d) => d.claimedScore, step)}
            fill="none"
            stroke="var(--swiss-ink-muted)"
            strokeWidth={1.5}
            strokeDasharray="4 4"
          />
          {/* axis labels */}
          {dims.map((d, i) => {
            const [x, y] = pt(i * step, 115, cx, cy, r);
            return (
              <text key={d.name} x={x} y={y} textAnchor="middle" fontSize={10} fill="var(--swiss-ink-muted)" fontFamily="Inter, sans-serif">
                {d.name}
              </text>
            );
          })}
        </svg>
        <div>
          <div className="flex items-center gap-2 text-[12px] mb-2">
            <span className="swiss-legend-swatch" /> Verified
          </div>
          <div className="flex items-center gap-2 text-[12px] mb-2">
            <span className="swiss-legend-swatch" data-variant="claimed" /> Brand Claimed
          </div>
          <div className="text-[12px] mt-3">
            {dims.map((d) => (
              <div key={d.name} className="flex justify-between py-2 border-b border-hairline-light last:border-b-0">
                <span>{d.name}</span>
                <span>
                  <b>{d.verifiedScore}</b> / {d.claimedScore}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </Card>
  );
}
