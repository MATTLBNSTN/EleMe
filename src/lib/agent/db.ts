// Agent DB persistence — synchronous read/write functions for agent_runs,
// agent_logs, agent_objectives, and agent_resources tables. Uses the shared
// getDb() singleton from src/lib/db.ts (better-sqlite3 is synchronous).

import { getDb } from "@/lib/db";
import type { Objective, Resource } from "@/lib/agent/schema";

export interface AgentRunRow {
  id: number;
  lookup_id: number;
  product_id: number | null;
  agent_role: string | null;
  iteration_count: number | null;
  current_step: string | null;
  current_round: number | null;
  status: string | null;
  narrative_markdown: string | null;
  start_time: string;
  end_time: string | null;
}

export interface AgentLogRow {
  id: number;
  run_id: number;
  timestamp: string;
  round: number;
  message: string;
}

export interface AgentObjectiveRow {
  id: number;
  run_id: number;
  topic: string;
  expertise: number;
  is_user_objective: number;
  round_updated: number | null;
}

export interface AgentResourceRow {
  id: number;
  run_id: number;
  url: string;
  description: string | null;
  visited: number;
  added_round: number | null;
}

export interface AgentProgressRow {
  current_step: string | null;
  current_round: number | null;
  iteration_count: number | null;
  status: string | null;
  logs: AgentLogRow[];
}

function now(): string {
  return new Date().toISOString();
}

export function createAgentRun(
  lookupId: number,
  agentRole: string,
  iterationCount: number,
): number {
  const info = getDb()
    .prepare(
      `INSERT INTO agent_runs (lookup_id, agent_role, iteration_count, current_step, current_round, status, start_time)
       VALUES (?, ?, ?, 'Plan', 0, 'running', ?)`,
    )
    .run(lookupId, agentRole, iterationCount, now());
  return Number(info.lastInsertRowid);
}

export function addAgentLog(runId: number, round: number, message: string): void {
  getDb()
    .prepare(
      `INSERT INTO agent_logs (run_id, timestamp, round, message) VALUES (?, ?, ?, ?)`,
    )
    .run(runId, now(), round, message);
}

export function setAgentObjectives(
  runId: number,
  objectives: Objective[],
  isUser: boolean,
): void {
  const db = getDb();
  const flag = isUser ? 1 : 0;
  db.prepare("DELETE FROM agent_objectives WHERE run_id = ? AND is_user_objective = ?").run(
    runId,
    flag,
  );
  const stmt = db.prepare(
    `INSERT INTO agent_objectives (run_id, topic, expertise, is_user_objective, round_updated)
     VALUES (?, ?, ?, ?, ?)`,
  );
  for (const obj of objectives) {
    stmt.run(runId, obj.topic, obj.expertise, flag, null);
  }
}

export function addAgentResource(runId: number, resource: Resource, round: number): void {
  getDb()
    .prepare(
      `INSERT OR IGNORE INTO agent_resources (run_id, url, description, visited, added_round)
       VALUES (?, ?, ?, ?, ?)`,
    )
    .run(runId, resource.url, resource.description, resource.visited ? 1 : 0, round);
}

export function markResourceVisited(runId: number, url: string): void {
  getDb()
    .prepare("UPDATE agent_resources SET visited = 1 WHERE run_id = ? AND url = ?")
    .run(runId, url);
}

export function updateAgentRunStatus(runId: number, step: string, round: number): void {
  getDb()
    .prepare("UPDATE agent_runs SET current_step = ?, current_round = ? WHERE id = ?")
    .run(step, round, runId);
}

export function finalizeAgentRun(
  runId: number,
  productId: number,
  narrative: string,
): void {
  getDb()
    .prepare(
      `UPDATE agent_runs SET product_id = ?, narrative_markdown = ?, status = 'done', current_step = 'done', end_time = ? WHERE id = ?`,
    )
    .run(productId, narrative, now(), runId);
}

export function failAgentRun(runId: number): void {
  getDb()
    .prepare("UPDATE agent_runs SET status = 'error', end_time = ? WHERE id = ?")
    .run(now(), runId);
}

export function getAgentRunByProductId(productId: number): AgentRunRow | undefined {
  return getDb()
    .prepare("SELECT * FROM agent_runs WHERE product_id = ? ORDER BY id DESC LIMIT 1")
    .get(productId) as AgentRunRow | undefined;
}

export function getAgentLogs(runId: number): AgentLogRow[] {
  return getDb()
    .prepare("SELECT * FROM agent_logs WHERE run_id = ? ORDER BY id")
    .all(runId) as AgentLogRow[];
}

export function getAgentObjectives(runId: number): AgentObjectiveRow[] {
  return getDb()
    .prepare(
      "SELECT * FROM agent_objectives WHERE run_id = ? ORDER BY is_user_objective DESC, id",
    )
    .all(runId) as AgentObjectiveRow[];
}

export function getAgentResources(runId: number): AgentResourceRow[] {
  return getDb()
    .prepare("SELECT * FROM agent_resources WHERE run_id = ? ORDER BY visited DESC, id")
    .all(runId) as AgentResourceRow[];
}

export function getAgentProgress(runId: number): AgentProgressRow | undefined {
  const db = getDb();
  const run = db
    .prepare(
      "SELECT current_step, current_round, iteration_count, status FROM agent_runs WHERE id = ?",
    )
    .get(runId) as
    | { current_step: string; current_round: number; iteration_count: number; status: string }
    | undefined;
  if (!run) return undefined;
  const logs = db
    .prepare(
      "SELECT * FROM agent_logs WHERE run_id = ? ORDER BY id DESC LIMIT 10",
    )
    .all(runId)
    .reverse() as AgentLogRow[];
  return {
    current_step: run.current_step,
    current_round: run.current_round,
    iteration_count: run.iteration_count,
    status: run.status,
    logs,
  };
}

export function getAgentRunByLookupId(lookupId: number): AgentRunRow | undefined {
  return getDb()
    .prepare("SELECT * FROM agent_runs WHERE lookup_id = ? ORDER BY id DESC LIMIT 1")
    .get(lookupId) as AgentRunRow | undefined;
}

// ──────────────────────── LLM I/O CAPTURE ────────────────────────
// One row per chatWithRetry call. request_excerpt/response_excerpt are
// truncated to ~2KB so a 7-call run doesn't bloat the single-file SQLite
// DB. The excerpt is captured BEFORE any pre-run coercion (null inciList
// -> [], etc.), so it reflects the model's true raw output — the whole
// point of the feature (see execplans/agent-observability.md gap #2).

export interface LlmCallRow {
  id: number;
  run_id: number;
  lookup_id: number | null;
  role: string | null;
  attempt: number;
  status: string;
  request_excerpt: string | null;
  response_excerpt: string | null;
  latency_ms: number | null;
  created_at: string;
  model: string | null;
  structured_outputs: number | null;
  parse_method: string | null;
  schema_valid: number | null;
  schema_errors: string | null;
}

/**
 * Persist one LLM call's request/response excerpts + timing to llm_calls.
 * No-op when runId is undefined (chatWithRetry called outside a pipeline
 * run — e.g. from a test). The body is wrapped in try/catch so a logging
 * failure (DB locked, etc.) can never crash a research run; a failed log
 * write is preferable to a failed scan. The dev route's llmCalls count
 * is the canary that logging silently stopped.
 *
 * Returns the inserted row ID (for updateLlmCallParse to fill in the
 * parse/validation half) or undefined if logging was skipped/failed.
 */
export function logLlmCall(args: {
  runId: number | undefined;
  lookupId: number | undefined;
  role: string | undefined;
  attempt: number;
  status: "ok" | "error";
  requestExcerpt: string;
  responseExcerpt: string;
  latencyMs: number;
  model: string;
  structuredOutputs: boolean;
}): number | undefined {
  if (args.runId === undefined) return undefined; // no active run — skip silently
  try {
    const info = getDb()
      .prepare(
        `INSERT INTO llm_calls
           (run_id, lookup_id, role, attempt, status, request_excerpt, response_excerpt, latency_ms, created_at,
            model, structured_outputs)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        args.runId,
        args.lookupId ?? null,
        args.role ?? "unknown",
        args.attempt,
        args.status,
        args.requestExcerpt.slice(0, 2000),
        args.responseExcerpt.slice(0, 2000),
        args.latencyMs,
        now(),
        args.model,
        args.structuredOutputs ? 1 : 0,
      );
    return Number(info.lastInsertRowid);
  } catch {
    // Swallow: logging must never break a research run.
    // A missing row in the dev route's llmCalls list is the signal.
    return undefined;
  }
}

/**
 * Fill in the parse/validation half of an llm_calls row after the caller has
 * attempted JSON.parse + Zod safeParse. Same try/catch swallow pattern as
 * logLlmCall — never crashes a run. No-op when llmCallId is undefined
 * (logging was skipped or failed).
 */
export function updateLlmCallParse(
  llmCallId: number | undefined,
  args: {
    parseMethod: "direct" | "regex-fallback";
    schemaValid: boolean;
    schemaErrors: string | null;
  },
): void {
  if (llmCallId === undefined) return;
  try {
    getDb()
      .prepare(
        `UPDATE llm_calls SET parse_method = ?, schema_valid = ?, schema_errors = ? WHERE id = ?`,
      )
      .run(
        args.parseMethod,
        args.schemaValid ? 1 : 0,
        args.schemaErrors?.slice(0, 2000) ?? null,
        llmCallId,
      );
  } catch {
    // Swallow: observability must never break a research run.
  }
}

export function getLlmCalls(runId: number): LlmCallRow[] {
  return getDb()
    .prepare("SELECT * FROM llm_calls WHERE run_id = ? ORDER BY id")
    .all(runId) as LlmCallRow[];
}

// ──────────────────────── PER-AGENT TIMINGS ────────────────────────
// Boundary events (step: "agent-start"/"agent-end", log: "start: <role>" /
// "end: <role>") are emitted by runV8Pipeline and flow through onProgress
// into agent_logs. This helper pairs them by role and computes wall-clock
// duration from the timestamp column. durationMs is null if only one of
// start/end is present (run in progress, or crashed mid-agent).

export interface AgentTiming {
  role: string;
  startMs: number | null;
  endMs: number | null;
  durationMs: number | null;
}

export function getAgentTimings(runId: number): AgentTiming[] {
  const db = getDb();
  const rows = db
    .prepare(
      "SELECT message, timestamp FROM agent_logs WHERE run_id = ? AND (message LIKE 'start: %' OR message LIKE 'end: %') ORDER BY id",
    )
    .all(runId) as { message: string; timestamp: string }[];
  const starts = new Map<string, number>();
  const ends = new Map<string, number>();
  for (const r of rows) {
    const m = r.message.match(/^(start|end):\s*(.+)$/);
    if (!m) continue;
    const ms = Date.parse(r.timestamp);
    if (Number.isNaN(ms)) continue;
    const role = m[2].trim();
    if (m[1] === "start") starts.set(role, ms);
    else ends.set(role, ms);
  }
  const roles = new Set([...starts.keys(), ...ends.keys()]);
  return [...roles].map((role) => {
    const s = starts.get(role) ?? null;
    const e = ends.get(role) ?? null;
    return { role, startMs: s, endMs: e, durationMs: s && e ? e - s : null };
  });
}
