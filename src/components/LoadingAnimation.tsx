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

  return (
    <div className="flex-1 flex flex-col bg-surface text-on-surface h-dvh overflow-hidden">
      {/* TopAppBar */}
      <header className="w-full top-0 sticky z-40 bg-surface pt-[env(safe-area-inset-top)]">
        <div className="flex items-center justify-between px-gutter py-md w-full max-w-container-max mx-auto">
          <div className="flex items-center gap-sm">
            <span className="material-symbols-outlined text-icon-lg text-primary icon-fill" aria-hidden="true">clinical_notes</span>
            <h1 className="font-headline-md text-headline-md font-bold text-primary tracking-tight">ElementMe</h1>
          </div>
        </div>
      </header>

      <main id="main" className="flex-1 flex flex-col items-center justify-center p-gutter w-full max-w-container-max mx-auto pb-gutter relative overflow-hidden">
        {/* Ambient blur */}
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none opacity-20">
          <div className="w-[500px] h-[500px] bg-primary-container rounded-full blur-[120px]"></div>
        </div>

        <div className="relative z-10 flex flex-col items-center text-center">
          {status === "error" ? (
            <div className="flex flex-col items-center gap-md">
              <div className="w-20 h-20 bg-error-container rounded-full flex items-center justify-center">
                <span className="material-symbols-outlined text-error text-icon-xl icon-fill">error</span>
              </div>
              <h2 className="font-headline-lg text-headline-lg text-on-surface">Analysis failed</h2>
              <p className="font-body-md text-body-md text-on-surface-variant max-w-[28rem]">{error}</p>
              <div className="flex flex-wrap items-center justify-center gap-md mt-md">
                <button
                  onClick={() => router.push("/scan")}
                  className="bg-primary text-on-primary rounded-full py-md px-lg font-label-md text-label-md uppercase tracking-wider min-h-[44px] active:opacity-70 transition-opacity"
                >
                  Try again
                </button>
                <Link
                  href="/profile/setup"
                  className="border border-outline-variant text-on-surface-variant rounded-full py-md px-lg font-label-md text-label-md uppercase tracking-wider hover:bg-surface-container-low transition-colors min-h-[44px] flex items-center active:opacity-70"
                >
                  Edit profile
                </Link>
              </div>
            </div>
          ) : (
            <>
              {/* Scan animation */}
              <div className="relative w-48 h-48 mb-xl flex items-center justify-center" role="img" aria-label="Analysis in progress">
                <svg className="absolute inset-0 w-full h-full text-primary-fixed scan-ring-outer" fill="none" stroke="currentColor" strokeDasharray="8 4" strokeWidth="2" viewBox="0 0 100 100" aria-hidden="true">
                  <circle cx="50" cy="50" r="46"></circle>
                </svg>
                <svg className="absolute inset-4 w-40 h-40 scan-ring-inner text-primary" fill="none" stroke="currentColor" strokeDasharray="60 40" strokeLinecap="round" strokeWidth="1.5" viewBox="0 0 100 100" aria-hidden="true">
                  <circle cx="50" cy="50" r="44"></circle>
                </svg>
                <div className="w-20 h-20 bg-primary-container rounded-full flex items-center justify-center pulse-core shadow-[0_0_24px_rgba(53,107,74,0.2)]">
                  <span className="material-symbols-outlined text-on-primary-container text-icon-xl icon-fill" aria-hidden="true">science</span>
                </div>
              </div>

              <h2 className="font-headline-lg text-headline-lg text-on-surface mb-sm">Analyzing Formula...</h2>
              <p className="font-body-sm text-body-sm text-on-surface-variant mb-lg">
                Researching: <span className="text-on-surface">{identifier}</span>
              </p>
              <div className="h-8 flex items-center justify-center">
                {agent ? (
                  <p className="font-body-lg text-body-lg fade-in flex items-center gap-2 text-on-surface-variant" role="status" aria-live="polite">
                    <span className="material-symbols-outlined text-icon-sm animate-spin" aria-hidden="true">progress_activity</span>
                    Round {agent.round}/{agent.totalRounds} — {agent.step}
                  </p>
                ) : (
                  <p ref={textRef} className="font-body-lg text-body-lg fade-in flex items-center gap-2 text-on-surface-variant" id="status-text" role="status" aria-live="polite">
                    <span className="material-symbols-outlined text-icon-sm animate-spin" aria-hidden="true">progress_activity</span>
                    {STATUS_MESSAGES[msgIndex]}
                  </p>
                )}
              </div>
              {agent && agent.logs.length > 0 && (
                <div className="mt-md w-full max-w-md max-h-32 overflow-y-auto bg-surface-container-lowest rounded-2xl p-md space-y-xs">
                  {agent.logs.slice(-5).map((log, i) => (
                    <p key={i} className="font-body-sm text-body-sm text-on-surface-variant text-left truncate">
                      <span className="material-symbols-outlined text-icon-xs text-primary align-middle mr-xs">chevron_right</span>
                      {log}
                    </p>
                  ))}
                </div>
              )}
              <div className="w-64 h-1 bg-surface-container-high rounded-full mt-lg overflow-hidden" role="progressbar" aria-label="Analysis progress">
                <div className="h-full bg-primary rounded-full w-2/3 animate-[pulse_2s_ease-in-out_infinite]"></div>
              </div>
              <Link
                href="/scan"
                className="mt-lg font-label-md text-label-md text-on-surface-variant hover:text-on-surface transition-colors uppercase tracking-wider active:opacity-70"
              >
                Cancel
              </Link>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
