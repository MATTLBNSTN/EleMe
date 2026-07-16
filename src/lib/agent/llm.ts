// LLM retry wrapper — exponential backoff around the OpenRouter chat client.
// Ports blockagi/chains/base.py retry_llm(). Retries on any exception with
// delays of 500ms, 1s, 2s, 4s (4 retries = 5 total attempts).

import { chat, type ResponseSchemaSpec, type ReasoningConfig } from "@/lib/openrouter";
import { getRunContext } from "@/lib/agent/runContext";
import { logLlmCall } from "@/lib/agent/db";

interface ChatOpts {
  system: string;
  user: string;
  json?: boolean;
  temperature?: number;
  /** When set, forwarded to chat() to drive response_format json_schema. */
  responseSchema?: ResponseSchemaSpec;
  /** Per-attempt timeout forwarded to chat(). */
  timeoutMs?: number;
  /** Cap on completion (output) tokens forwarded to chat(). */
  maxTokens?: number;
  /** Reasoning configuration forwarded to chat(). Ignored by non-reasoning
   *  models. Per-agent callers can set effort/budget to control latency. */
  reasoning?: ReasoningConfig;
}

export async function chatWithRetry(opts: ChatOpts, retries = 4): Promise<string> {
  let delay = 500;
  const t0 = Date.now();
  for (let attempt = 0; attempt <= retries; attempt++) {
    const ctx = getRunContext();
    const requestExcerpt = `${opts.system}\n---\n${opts.user}`;
    try {
      const content = await chat(opts);
      // Log the model's RAW output (before any downstream coercion such as
      // null inciList -> []). This is the whole point of llm_calls: seeing
      // exactly what the model returned when something later misbehaves.
      logLlmCall({
        runId: ctx?.runId,
        lookupId: ctx?.lookupId,
        role: ctx?.role,
        attempt,
        status: "ok",
        requestExcerpt,
        responseExcerpt: content,
        latencyMs: Date.now() - t0,
      });
      return content;
    } catch (e) {
      const errMsg = e instanceof Error ? e.message : String(e);
      if (attempt === retries) {
        // Final failure: record the error response so failed LLM calls are
        // visible in the dev route alongside successful ones, then rethrow.
        logLlmCall({
          runId: ctx?.runId,
          lookupId: ctx?.lookupId,
          role: ctx?.role,
          attempt,
          status: "error",
          requestExcerpt,
          responseExcerpt: errMsg,
          latencyMs: Date.now() - t0,
        });
        throw e;
      }
      console.error(
        `[agent] LLM attempt ${attempt + 1} failed: ${errMsg}; retrying in ${delay}ms`,
      );
      await new Promise((resolve) => setTimeout(resolve, delay));
      delay *= 2;
    }
  }
  throw new Error("unreachable");
}

/**
 * Parse JSON from an LLM response. Tries a direct JSON.parse first, then falls
 * back to extracting the first {...} or [...] block via regex (reasoning models
 * sometimes wrap JSON in prose or markdown fences).
 */
export function parseLlmJson<T>(content: string): T {
  try {
    return JSON.parse(content) as T;
  } catch {
    // Try to extract a JSON object or array from the content.
    const objMatch = content.match(/\{[\s\S]*\}/);
    if (objMatch) {
      try {
        return JSON.parse(objMatch[0]) as T;
      } catch {
        // fall through
      }
    }
    const arrMatch = content.match(/\[[\s\S]*\]/);
    if (arrMatch) {
      try {
        return JSON.parse(arrMatch[0]) as T;
      } catch {
        // fall through
      }
    }
    throw new Error("LLM did not return valid JSON.");
  }
}
