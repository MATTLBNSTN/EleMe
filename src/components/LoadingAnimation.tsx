"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";

const STATUS_MESSAGES = [
  "Cross-referencing clinical data...",
  "Checking ingredient safety...",
  "Calculating efficacy scores...",
  "Verifying micronutrient synergy...",
  "Finalizing metabolic profile...",
];

interface AgentProgressData {
  round: number;
  totalRounds: number;
  step: string;
  logs: string[];
}

interface Props {
  lookupId: number;
  identifier: string;
}

export default function LoadingAnimation({ lookupId, identifier }: Props) {
  const router = useRouter();
  const [status, setStatus] = useState<"running" | "error">("running");
  const [error, setError] = useState<string | null>(null);
  const [msgIndex, setMsgIndex] = useState(0);
  const [agent, setAgent] = useState<AgentProgressData | null>(null);
  const textRef = useRef<HTMLParagraphElement>(null);

  // Poll the status route. The first poll triggers the research pipeline.
  useEffect(() => {
    let stopped = false;
    const poll = async () => {
      // 5s client-side timeout: the first poll for a pending lookup triggers
      // the full pipeline (~5 min) in the GET handler, which blocks until done.
      // Without a timeout, the fetch hangs for the entire run — no subsequent
      // polls fire, so the loading screen never receives live agent progress
      // (round/step/logs) from the agent_runs tables. The timeout lets this
      // request abort after 5s; the server-side pipeline keeps running, and the
      // next poll sees status='running' and returns progress immediately.
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);
      try {
        const res = await fetch(`/api/lookup/${lookupId}/status`, {
          signal: controller.signal,
          cache: "no-store",
        });
        const data = (await res.json()) as {
          status: string;
          productId?: number | null;
          error?: string;
          agent?: AgentProgressData;
        };
        if (stopped) return;
        if (data.status === "done" && data.productId) {
          router.push(`/product/${data.productId}`);
          return;
        }
        if (data.status === "error") {
          setStatus("error");
          setError(data.error ?? "Something went wrong.");
          return;
        }
        if (data.agent) setAgent(data.agent);
        // pending | running → keep polling.
        setTimeout(poll, 2000);
      } catch {
        // AbortError (timeout) or network error → retry after 2s.
        if (!stopped) setTimeout(poll, 2000);
      } finally {
        clearTimeout(timeout);
      }
    };
    poll();
    return () => {
      stopped = true;
    };
  }, [lookupId, router]);

  // Rotate status messages — only when no live agent data is available.
  useEffect(() => {
    if (status !== "running" || agent) return;
    const id = setInterval(() => {
      const el = textRef.current;
      if (el) {
        el.classList.remove("fade-in");
        el.classList.add("fade-out");
        setTimeout(() => {
          setMsgIndex((i) => (i + 1) % STATUS_MESSAGES.length);
          el.classList.remove("fade-out");
          el.classList.add("fade-in");
        }, 400);
      }
    }, 3000);
    return () => clearInterval(id);
  }, [status, agent]);

  /*
    Swiss Minimalism restyle (examples/design.md). The page-level <TopNav />
    (rendered by loading/page.tsx, same as scan/page.tsx) replaces the old
    custom header. Below: the same editorial header grammar as the scan page
    (eyebrow + dash rule, extrabold tight-tracking title, muted lede), then
    the scan-ring centerpiece recolored to ink/accent with a square pulse
    core, eyebrow-style live agent progress, hairline-divided log rows, a
    Swiss progress bar (surface-2 track / ink fill), and a muted uppercase
    Cancel link. All polling/rotation/redirect logic, ids, and ARIA roles
    are unchanged.
  */
  return (
    <main id="main" className="flex w-full flex-1 flex-col bg-canvas font-swiss text-ink">
      <div className="mx-auto flex w-full max-w-[512px] flex-1 flex-col items-center justify-center px-6 py-16 text-center">
        {status === "error" ? (
          <div className="flex max-w-[28rem] flex-col items-center">
            <svg
              className="mb-6 text-error"
              width="24"
              height="24"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <circle cx="12" cy="12" r="10" />
              <path d="M12 8v4" />
              <path d="M12 16h.01" />
            </svg>
            <h1 className="text-card-title text-ink">Analysis failed</h1>
            <p className="mt-3 text-[15px] leading-[1.6] text-error">{error}</p>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-4">
              <button
                onClick={() => router.push("/scan")}
                className="inline-flex h-12 items-center justify-center bg-accent px-6 text-[12px] font-semibold uppercase tracking-[0.12em] text-on-accent transition-colors hover:bg-accent-deep active:opacity-80"
              >
                Try again
              </button>
              <Link
                href="/profile/setup"
                className="inline-flex h-12 items-center justify-center border border-hairline bg-canvas px-6 text-[12px] font-semibold uppercase tracking-[0.12em] text-ink transition-colors hover:bg-ink hover:text-canvas active:opacity-80"
              >
                Edit profile
              </Link>
            </div>
          </div>
        ) : (
          <>
            {/* Editorial header */}
            <div className="mb-10 flex flex-col items-center">
              <div className="mb-6 flex items-center gap-3 text-eyebrow uppercase text-ink-muted">
                <span aria-hidden="true" className="h-px w-8 bg-hairline" />
                ElementMe · Analysis
              </div>
              <h1 className="text-[40px] font-extrabold leading-[1.05] tracking-[-0.03em] text-ink">
                Analyzing formula
              </h1>
              <p className="mt-4 text-[15px] leading-[1.6] text-ink-muted">
                Researching: <span className="text-ink">{identifier}</span>
              </p>
            </div>

            {/* Scan animation */}
            <div className="relative mb-10 flex h-48 w-48 items-center justify-center" role="img" aria-label="Analysis in progress">
              <svg className="scan-ring-outer absolute inset-0 h-full w-full text-ink-faint" fill="none" stroke="currentColor" strokeDasharray="8 4" strokeWidth="2" viewBox="0 0 100 100" aria-hidden="true">
                <circle cx="50" cy="50" r="46"></circle>
              </svg>
              <svg className="scan-ring-inner absolute inset-4 h-40 w-40 text-accent" fill="none" stroke="currentColor" strokeDasharray="60 40" strokeLinecap="round" strokeWidth="1.5" viewBox="0 0 100 100" aria-hidden="true">
                <circle cx="50" cy="50" r="44"></circle>
              </svg>
              <div className="pulse-core flex h-20 w-20 items-center justify-center border border-hairline bg-canvas text-ink">
                <svg
                  width="24"
                  height="24"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M10 2v6L4.5 18a2 2 0 0 0 1.8 3h11.4a2 2 0 0 0 1.8-3L14 8V2" />
                  <path d="M8.5 2h7" />
                  <path d="M7 15h10" />
                </svg>
              </div>
            </div>

            <div className="flex h-8 items-center justify-center">
              {agent ? (
                <p className="fade-in text-eyebrow uppercase text-ink-muted" role="status" aria-live="polite">
                  Round <span className="font-bold text-accent">{agent.round}/{agent.totalRounds}</span> — {agent.step}
                </p>
              ) : (
                <p ref={textRef} className="fade-in text-[15px] text-ink-muted" id="status-text" role="status" aria-live="polite">
                  {STATUS_MESSAGES[msgIndex]}
                </p>
              )}
            </div>
            {agent && agent.logs.length > 0 && (
              <div className="mt-6 max-h-48 w-full overflow-y-auto border border-hairline-light bg-surface-1 text-left">
                {agent.logs.slice(-4).map((log, i) => (
                  <p
                    key={i}
                    className="flex items-start gap-2 border-b border-hairline-light px-4 py-2.5 text-[13px] leading-[1.5] break-words text-ink-muted last:border-b-0"
                  >
                    <svg
                      className="mt-0.5 shrink-0 text-ink-faint"
                      width="12"
                      height="12"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={2}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="m9 6 6 6-6 6" />
                    </svg>
                    {log}
                  </p>
                ))}
              </div>
            )}
            <div className="mt-8 h-2 w-full bg-surface-2" role="progressbar" aria-label="Analysis progress">
              <div className="swiss-bar-fill h-full w-2/3 bg-ink"></div>
            </div>
            <Link
              href="/scan"
              className="mt-6 inline-flex min-h-[44px] items-center text-[12px] font-semibold uppercase tracking-[0.12em] text-ink-muted transition-colors hover:text-ink active:opacity-70"
            >
              Cancel
            </Link>
          </>
        )}
      </div>
    </main>
  );
}
