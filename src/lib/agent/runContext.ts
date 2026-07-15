// AsyncLocalStorage run-context for agent observability.
//
// Carries { runId, lookupId, role } through the async call stack so
// chatWithRetry (deep in the pipeline) can log LLM I/O to the llm_calls
// table without runId/role being threaded through every agent signature.
// This is the Node equivalent of thread-local storage: the status route
// (the only place that owns a runId from createAgentRun) enters the
// context once around runV8Pipeline; per-agent roles are set via withRole
// at the two real LLM call sites (runAgentSlice, bootstrapProduct).
//
// When no context is active (tests, one-off scripts), getRunContext()
// returns undefined and logLlmCall becomes a no-op, so chatWithRetry
// remains usable outside the pipeline. This module imports node:async_hooks
// and is therefore server-only — import it solely from Server Components,
// Route Handlers, and Server Actions (never bundle into client code).

import { AsyncLocalStorage } from "node:async_hooks";

export interface RunContext {
  runId: number;
  lookupId: number;
  role?: string;
}

const storage = new AsyncLocalStorage<RunContext>();

/**
 * Enter a run context for the duration of `fn`. Call this once around the
 * whole pipeline invocation (the status route owns runId). Nested withRole
 * calls below inherit runId/lookupId from this store.
 */
export function withRun<T>(runId: number, lookupId: number, fn: () => Promise<T>): Promise<T> {
  return storage.run({ runId, lookupId }, fn);
}

/**
 * Set the per-agent role for the duration of `fn`, inheriting runId/lookupId
 * from the enclosing withRun context. If there is no enclosing run context
 * (called outside a pipeline), the function still runs but logs nothing —
 * chatWithRetry will see getRunContext() === undefined and skip logging.
 */
export function withRole<T>(role: string, fn: () => Promise<T>): Promise<T> {
  const parent = storage.getStore();
  if (!parent) return fn();
  return storage.run({ ...parent, role }, fn);
}

/** The current run context, or undefined when not inside a pipeline run. */
export function getRunContext(): RunContext | undefined {
  return storage.getStore();
}
