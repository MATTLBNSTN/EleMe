import { cookies } from "next/headers";
import { unsealData } from "iron-session";
import { getDb } from "@/lib/db";
import { getLookup } from "@/lib/products";
import type { IdentifierType } from "@/lib/products";
import { runV8Pipeline, type ProgressCb } from "@/lib/agent/v8Pipeline";
import { withRun } from "@/lib/agent/runContext";
import {
  createAgentRun,
  addAgentLog,
  addAgentResource,
  markResourceVisited,
  updateAgentRunStatus,
  finalizeAgentRun,
  failAgentRun,
  getAgentRunByLookupId,
  getAgentProgress,
} from "@/lib/agent/db";

export const dynamic = "force-dynamic";
// The v8 pipeline runs 7 specialized agents (bootstrap + 6 research slices,
// some in parallel); allow generous headroom for LLM + page-fetch latency.
export const maxDuration = 600;

const COOKIE_NAME = "thelook_session";

/** Role label stored on the agent_run row (display only). */
const V8_AGENT_ROLE =
  "SkinAnalyst v8 product-intelligence pipeline (7 specialized research agents)";

/** Total rounds the loading screen expects (bootstrap=0 … done=7). */
const V8_TOTAL_ROUNDS = 7;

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
 * it (atomic pending→running), runs the v8 product-intelligence pipeline
 * (7 specialized agents in a dependency DAG), and persists the v8 document in
 * one transaction (pending→done). Subsequent polls just read the current
 * status. Returns:
 *   { status: 'pending'|'running', productId: null, agent? }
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
      // This request owns the research. Run the v8 pipeline to completion.
      try {
        const runId = createAgentRun(lookupId, V8_AGENT_ROLE, V8_TOTAL_ROUNDS);

        // Bridge v8 progress events into the agent_runs tables for the
        // loading screen (logs, current step/round, visited resources).
        const onProgress: ProgressCb = (p) => {
          if (p.log !== undefined) {
            addAgentLog(runId, p.round, p.log);
          }
          if (p.step && p.step !== "Log") {
            updateAgentRunStatus(runId, p.step, p.round);
          }
          if (p.resource) {
            addAgentResource(runId, p.resource, p.round);
          }
          if (p.visitedUrl) {
            markResourceVisited(runId, p.visitedUrl);
          }
        };

        const result = await withRun(runId, lookupId, () =>
          runV8Pipeline({
            identifier: lookup.identifier,
            type: lookup.identifier_type as IdentifierType,
            lookupId,
            onProgress,
          }),
        );

        finalizeAgentRun(runId, result.productId, result.narrative);
        return Response.json({ status: "done", productId: result.productId });
      } catch (e) {
        // Build the full raw cause (message + stack) for durable storage in
        // lookups.raw_error. The user-facing `error` column keeps the friendly
        // sanitized string; raw_error preserves the real cause for diagnosis
        // after the terminal scrollback that holds console.error is gone.
        const rawMsg = e instanceof Error ? `${e.message}\n${e.stack ?? ""}` : String(e);
        const raw = e instanceof Error ? e.message : "Research failed.";
        console.error(`[lookup ${lookupId}] v8 analysis failed:`, raw);
        const agentRun = getAgentRunByLookupId(lookupId);
        if (agentRun) failAgentRun(agentRun.id);
        const friendly = friendlyError(raw);
        getDb()
          .prepare(
            "UPDATE lookups SET status = 'error', error = ?, raw_error = ?, finished_at = ? WHERE id = ?",
          )
          .run(friendly.slice(0, 500), rawMsg.slice(0, 8000), new Date().toISOString(), lookupId);
        return Response.json({ status: "error", error: friendly });
      }
    }
    // Someone else claimed it between our read and claim — fall through to 'running'.
  }

  // status === 'running' (ours or another request's)
  // If an agent run exists, include live progress for the loading screen.
  const NO_STORE = { headers: { "Cache-Control": "no-store, max-age=0" } };
  const agentRun = getAgentRunByLookupId(lookupId);
  if (agentRun) {
    const progress = getAgentProgress(agentRun.id);
    if (progress) {
      return Response.json({
        status: "running",
        productId: null,
        agent: {
          round: progress.current_round ?? 0,
          totalRounds: progress.iteration_count ?? V8_TOTAL_ROUNDS,
          step: progress.current_step ?? "running",
          logs: progress.logs.map((l) => l.message),
        },
      }, NO_STORE);
    }
  }
  return Response.json({ status: "running", productId: null }, NO_STORE);
}
