// Development-only agent-run inspector.
//
// GET /api/dev/runs/[id]  — aggregates everything known about one agent run:
// the agent_runs row, the parent lookup (incl. raw_error), all agent_logs,
// resources, the captured LLM I/O (llm_calls), and per-agent timings.
//
// Gated to NODE_ENV === "development": returns 404 otherwise. The app has
// no admin/role system, and these payloads expose raw LLM output, provider
// details, and stack traces — local diagnosis only. See
// execplans/agent-observability.md (M6) and the Decision Log there for the
// rationale (hard environment gate over a from-scratch auth system).

import { getDb } from "@/lib/db";
import {
  getAgentLogs,
  getAgentResources,
  getLlmCalls,
  getAgentTimings,
} from "@/lib/agent/db";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  if (process.env.NODE_ENV !== "development") {
    return Response.json({ error: "not found" }, { status: 404 });
  }

  const { id } = await params;
  const runId = Number(id);
  if (!Number.isInteger(runId) || runId <= 0) {
    return Response.json({ error: "invalid id" }, { status: 400 });
  }

  const db = getDb();
  const run = db
    .prepare("SELECT * FROM agent_runs WHERE id = ?")
    .get(runId) as { lookup_id: number; [k: string]: unknown } | undefined;
  if (!run) return Response.json({ error: "not found" }, { status: 404 });

  const lookup = db
    .prepare(
      "SELECT id, identifier, identifier_type, status, error, raw_error, created_at, finished_at FROM lookups WHERE id = ?",
    )
    .get(run.lookup_id);

  return Response.json({
    run,
    lookup,
    logs: getAgentLogs(runId),
    resources: getAgentResources(runId),
    llmCalls: getLlmCalls(runId),
    timings: getAgentTimings(runId),
  });
}
