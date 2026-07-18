// LLM retry wrapper — exponential backoff around the OpenRouter chat client.
// Ports blockagi/chains/base.py retry_llm(). Retries on any exception with
// delays of 500ms, 1s, 2s, 4s (4 retries = 5 total attempts).

import { chat, modelSupportsStructuredOutputs, type ResponseSchemaSpec, type ReasoningConfig } from "@/lib/openrouter";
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

export interface ChatWithRetryResult {
  content: string;
  llmCallId: number | undefined;
}

export async function chatWithRetry(opts: ChatOpts, retries = 4): Promise<ChatWithRetryResult> {
  let delay = 500;
  const t0 = Date.now();
  const model = process.env.OPENROUTER_MODEL ?? "z-ai/glm-5";
  const structuredOutputs = !!opts.responseSchema && modelSupportsStructuredOutputs();
  for (let attempt = 0; attempt <= retries; attempt++) {
    const ctx = getRunContext();
    const requestExcerpt = `${opts.system}\n---\n${opts.user}`;
    try {
      const content = await chat(opts);
      // Log the model's RAW output (before any downstream coercion such as
      // null inciList -> []). This is the whole point of llm_calls: seeing
      // exactly what the model returned when something later misbehaves.
      const llmCallId = logLlmCall({
        runId: ctx?.runId,
        lookupId: ctx?.lookupId,
        role: ctx?.role,
        attempt,
        status: "ok",
        requestExcerpt,
        responseExcerpt: content,
        latencyMs: Date.now() - t0,
        model,
        structuredOutputs,
      });
      if (attempt > 0) {
        console.warn(
          `[agent:${ctx?.role ?? "?"}] succeeded after ${attempt + 1} attempts (retried ${attempt}×)`,
        );
      }
      return { content, llmCallId };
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
          model,
          structuredOutputs,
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
 * back to extracting the first balanced {...} or [...] block (reasoning models
 * sometimes wrap JSON in prose, markdown fences, or leave trailing text after
 * the closing bracket).
 */
export function parseLlmJson<T>(content: string): T {
  // Direct parse — works when the model returns clean JSON.
  try {
    return JSON.parse(content) as T;
  } catch {
    // fall through to extraction
  }

  // Strip markdown code fences (```json ... ```) which break JSON.parse.
  const stripped = content
    .replace(/^[\s\S]*?```(?:json)?\s*/i, "")
    .replace(/\s*```[\s\S]*$/,"")
    .trim();
  if (stripped !== content.trim()) {
    try {
      return JSON.parse(stripped) as T;
    } catch {
      // fall through to bracket extraction
    }
  }

  // Extract the first balanced JSON object or array. This is more reliable
  // than greedy regex (\{[\s\S]*\}) which captures from the first bracket to
  // the LAST bracket — including trailing prose/brackets that break JSON.parse.
  const extracted = extractBalancedJson(content);
  if (extracted) {
    try {
      return JSON.parse(extracted) as T;
    } catch {
      // fall through
    }
  }

  throw new Error("LLM did not return valid JSON.");
}

/**
 * Find the first balanced JSON value in `content`. Scans from the first `{` or
 * `[`, tracking nesting depth and string state, and returns the substring from
 * the opening bracket to its matching close. Returns null if no balanced
 * JSON block is found.
 */
function extractBalancedJson(content: string): string | null {
  const start = content.search(/[{\[]/);
  if (start === -1) return null;
  const openCh = content[start];
  const closeCh = openCh === "{" ? "}" : "]";
  let depth = 0;
  let inStr = false;
  let esc = false;
  for (let i = start; i < content.length; i++) {
    const c = content[i];
    if (esc) {
      esc = false;
      continue;
    }
    if (c === "\\") {
      esc = true;
      continue;
    }
    if (c === '"') {
      inStr = !inStr;
      continue;
    }
    if (inStr) continue;
    if (c === openCh) depth++;
    else if (c === closeCh) {
      depth--;
      if (depth === 0) return content.slice(start, i + 1);
    }
  }
  return null;
}
