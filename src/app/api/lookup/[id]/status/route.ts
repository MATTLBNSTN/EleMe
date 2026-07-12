import { cookies } from "next/headers";
import { unsealData } from "iron-session";
import { getDb } from "@/lib/db";
import { getLookup } from "@/lib/products";
import { runProductIntel } from "@/lib/productIntel";
import { persistReport } from "@/lib/mapper";
import type { IdentifierType } from "@/lib/products";
import { runAgentResearch } from "@/lib/agent/runAgentResearch";
import { deriveObjectives } from "@/lib/agent/objectives";
import {
  createAgentRun,
  addAgentLog,
  setAgentObjectives,
  addAgentResource,
  markResourceVisited,
  updateAgentRunStatus,
  finalizeAgentRun,
  failAgentRun,
  getAgentRunByLookupId,
  getAgentProgress,
} from "@/lib/agent/db";

export const dynamic = "force-dynamic";
// LLM research can take a while; allow long-running responses.
export const maxDuration = 300;

const COOKIE_NAME = "thelook_session";

/**
 * Map a raw thrown error to a message safe to show end users. Internal noise
 * (SQLite constraint names, stack fragments, auth guts) is replaced with a
 * short, actionable string; the original is logged separately by the caller.
 */
function friendlyError(raw: string): string {
  const s = raw.toLowerCase();
  if (s.includes("unauthorized") || s.includes("session")) {
    return "Your session expired. Please log in and try again.";
  }
  if (s.includes("unique constraint") || s.includes("sqlite3")) {
    return "We couldn't save this product. Try scanning again in a moment.";
  }
  if (s.includes("openrouter") || s.includes("api key") || s.includes("429") || s.includes("rate")) {
    return "The analysis service is busy right now. Please try again shortly.";
  }
  if (s.includes("brave") || s.includes("search")) {
    return "We couldn't gather research for this product. Please try again.";
  }
  if (s.length > 160) {
    return "Analysis failed. Please try again, or scan a different product.";
  }
  return raw;
}

async function readSession(): Promise<{ userId: number } | null> {
  const store = await cookies();
  const sealed = store.get(COOKIE_NAME)?.value;
  if (!sealed) return null;
  const pw = process.env.SESSION_SECRET;
  if (!pw || pw.length < 32) return null;
  try {
    return (await unsealData(sealed, { password: pw, ttl: 60 * 60 * 24 * 30 })) as
      | { userId: number }
      | null;
  } catch {
    return null;
  }
}

/**
 * GET /api/lookup/[id]/status
 *
 * On the first poll where the lookup is still 'pending', this handler claims
 * it (atomic pending→running), runs the AI research pipeline, and persists the
 * normalized report rows in one transaction (pending→done). Subsequent polls
 * just read the current status. Returns:
 *   { status: 'pending'|'running', productId: null }
 *   { status: 'done', productId }
 *   { status: 'error', error }
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await readSession();
  if (!session) return Response.json({ status: "error", error: "unauthorized" }, { status: 401 });

  const { id } = await params;
  const lookupId = Number(id);
  if (!Number.isInteger(lookupId) || lookupId <= 0) {
    return Response.json({ status: "error", error: "invalid id" }, { status: 400 });
  }

  const lookup = getLookup(lookupId);
  if (!lookup || lookup.user_id !== session.userId) {
    return Response.json({ status: "error", error: "not found" }, { status: 404 });
  }

  // Fast path: already finished (done or error).
  if (lookup.status === "done") {
    return Response.json({ status: "done", productId: lookup.product_id });
  }
  if (lookup.status === "error") {
    return Response.json({ status: "error", error: lookup.error ?? "unknown error" });
  }

  // Claim the lookup if it's still pending (atomic; prevents double-runs).
  if (lookup.status === "pending") {
    const claimed = getDb()
      .prepare("UPDATE lookups SET status = 'running' WHERE id = ? AND status = 'pending'")
      .run(lookupId).changes;
    if (claimed === 1) {
      // This request owns the research. Run it to completion.
      const useAgent = process.env.AGENT_RESEARCH_ENABLED !== "false";
      try {
        if (useAgent) {
          const agentRole =
            process.env.AGENT_ROLE ??
            "a Product Research Assistant specializing in cosmetics and skincare";
          const iterationCount = Number(process.env.AGENT_ITERATION_COUNT ?? 3);

          const runId = createAgentRun(lookupId, agentRole, iterationCount);
          const initialObjectives = deriveObjectives(
            lookup.identifier,
            lookup.identifier_type as IdentifierType,
          );
          setAgentObjectives(runId, initialObjectives, true);

          const result = await runAgentResearch({
            identifier: lookup.identifier,
            type: lookup.identifier_type as IdentifierType,
            onProgress: (p) => {
              if (p.log !== undefined) {
                addAgentLog(runId, p.round, p.log);
              }
              if (p.step && p.step !== "Log") {
                updateAgentRunStatus(runId, p.step, p.round);
              }
              if (p.objectives) {
                setAgentObjectives(runId, p.objectives, p.isUserObjectives ?? true);
              }
              if (p.resource) {
                addAgentResource(runId, p.resource, p.round);
              }
              if (p.visitedUrl) {
                markResourceVisited(runId, p.visitedUrl);
              }
            },
          });

          // Backfill sources from the agent's visited URLs.
          const sources = result.report.sources;
          const have = new Set(sources.map((s) => s.url));
          for (const url of result.contextUrls) {
            if (!have.has(url)) {
              sources.push({
                kind: "other",
                url,
                title: null,
                retailer: null,
                accessed: result.report.researched_date,
              });
            }
          }
          result.report.sources = sources;

          const productId = persistReport(
            result.report,
            result.slug,
            lookup.identifier,
            lookup.identifier_type as IdentifierType,
            lookupId,
            result.imageUrl,
          );
          finalizeAgentRun(runId, productId, result.narrative);
          return Response.json({ status: "done", productId });
        }

        // Fallback: Phase 1 single-shot path.
        const { report, slug, contextUrls, imageUrl } = await runProductIntel(
          lookup.identifier,
          lookup.identifier_type as IdentifierType,
        );
        const sources = report.sources;
        const have = new Set(sources.map((s) => s.url));
        for (const url of contextUrls) {
          if (!have.has(url)) {
            sources.push({ kind: "other", url, title: null, retailer: null, accessed: report.researched_date });
          }
        }
        report.sources = sources;

        const productId = persistReport(
          report,
          slug,
          lookup.identifier,
          lookup.identifier_type as IdentifierType,
          lookupId,
          imageUrl,
        );
        return Response.json({ status: "done", productId });
      } catch (e) {
        const raw = e instanceof Error ? e.message : "Research failed.";
        console.error(`[lookup ${lookupId}] analysis failed:`, raw);
        // Mark agent run as failed if one exists.
        const agentRun = getAgentRunByLookupId(lookupId);
        if (agentRun) failAgentRun(agentRun.id);
        // The UI shows this verbatim, so don't leak raw SQLite/internal noise.
        const friendly = friendlyError(raw);
        getDb()
          .prepare("UPDATE lookups SET status = 'error', error = ?, finished_at = ? WHERE id = ?")
          .run(friendly.slice(0, 500), new Date().toISOString(), lookupId);
        return Response.json({ status: "error", error: friendly });
      }
    }
    // Someone else claimed it between our read and claim — fall through to 'running'.
  }

  // status === 'running' (ours or another request's)
  // If an agent run exists, include live progress for the loading screen.
  const agentRun = getAgentRunByLookupId(lookupId);
  if (agentRun) {
    const progress = getAgentProgress(agentRun.id);
    if (progress) {
      return Response.json({
        status: "running",
        productId: null,
        agent: {
          round: progress.current_round ?? 0,
          totalRounds: progress.iteration_count ?? 3,
          step: progress.current_step ?? "running",
          logs: progress.logs.map((l) => l.message),
        },
      });
    }
  }
  return Response.json({ status: "running", productId: null });
}
