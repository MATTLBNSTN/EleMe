// OpenRouter chat client (OpenAI-compatible /chat/completions).

const BASE_URL = process.env.OPENROUTER_BASE_URL ?? "https://openrouter.ai/api/v1";

interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

/** Shape passed to chat() to drive OpenRouter structured outputs. */
export interface ResponseSchemaSpec {
  name: string;
  strict: boolean;
  schema: Record<string, unknown>;
}

export interface ChatOptions {
  system: string;
  user: string;
  /** Hint that the caller wants JSON (legacy no-op; response_schema is the
   *  real mechanism now). Retained to avoid touching unrelated callers. */
  json?: boolean;
  temperature?: number;
  /** When set, chat() sends response_format: json_schema (structured outputs). */
  responseSchema?: ResponseSchemaSpec;
  /** Per-attempt timeout in ms. A stalled request is aborted and surfaces as
   *  a retryable error in chatWithRetry (which retries on any throw). Default
   *  120s — the slowest observed successful call was ~118s (ingredients agent),
   *  so this gives headroom without false-failing slow-but-valid responses. */
  timeoutMs?: number;
}

interface OpenRouterMessage {
  content?: string | null;
  reasoning?: string | null;
  reasoning_details?: Array<{ text?: string }>;
}

/**
 * Whether the configured OpenRouter model supports `response_format:
 * json_schema` (structured outputs). Reasoning models are excluded because
 * they route structured output to `reasoning` and either return
 * `content: null` or — under a large schema like the ingredients agent's
 * 32-entry output (~27KB) — stall past the per-attempt timeout. See the
 * lookup-19 incident (2026-07-16): the ingredients agent timed out 5× on
 * glm-5 with structured outputs on, having completed in 77s pre-structured-
 * outputs. This is the failure mode the original chat() comment warned about
 * ("we deliberately do NOT set response_format") before commits 4f6007d–
 * 76999a3 overrode it without re-validating against glm-5.
 *
 * When structured outputs are skipped, runAgentSlice still validates the
 * model's free-form JSON via Zod `safeParse` + the `parseLlmJson` regex
 * fallback, so the output contract is still enforced — just by us, not by
 * the model.
 */
function modelSupportsStructuredOutputs(): boolean {
  const model = process.env.OPENROUTER_MODEL ?? "z-ai/glm-5";
  // Known reasoning models that misbehave under json_schema. Match by
  // substring so future reasoning variants (z-ai/glm-5.5, openai/o3-mini)
  // are caught without an exact-name list to maintain.
  const reasoningModelSubstrings = ["z-ai/glm", "/o1", "/o3", "/o4", "reasoning", "-r1"];
  return !reasoningModelSubstrings.some((p) => model.includes(p));
}

let warnedStructuredOutputsOff = false;

/**
 * Build the /chat/completions request body. Pure + testable — reads env vars
 * for model + key, but does not perform I/O. Throws if the API key is unset.
 */
export function buildChatBody(opts: ChatOptions): Record<string, unknown> {
  const apiKey = process.env.OPENROUTER_API_KEY;
  const model = process.env.OPENROUTER_MODEL ?? "z-ai/glm-5";
  if (!apiKey) throw new Error("OPENROUTER_API_KEY is not set in .env.local");

  const messages: ChatMessage[] = [
    { role: "system", content: opts.system },
    { role: "user", content: opts.user },
  ];

  const body: Record<string, unknown> = {
    model,
    messages,
    temperature: opts.temperature ?? 0.2,
  };
  if (opts.responseSchema && modelSupportsStructuredOutputs()) {
    body.response_format = {
      type: "json_schema",
      json_schema: {
        name: opts.responseSchema.name,
        strict: opts.responseSchema.strict,
        schema: opts.responseSchema.schema,
      },
    };
  } else if (opts.responseSchema) {
    // Reasoning model: structured outputs disabled — rely on the prompt +
    // parseLlmJson + Zod safeParse fallback in runAgentSlice. Warn once so a
    // model switch surfaces *why* structured outputs silently turned off.
    if (!warnedStructuredOutputsOff) {
      warnedStructuredOutputsOff = true;
      console.warn(
        `[openrouter] structured outputs disabled for reasoning model "${model}" — relying on prompt + Zod safeParse fallback`,
      );
    }
  }
  return body;
}

/**
 * Call the configured OpenRouter model. Returns the assistant message content.
 * Falls back to `reasoning` for reasoning models that leave `content` null.
 * Throws on non-2xx, missing key, or a per-attempt timeout (see timeoutMs).
 *
 * The timeout is critical: without it, a stalled OpenRouter request (the
 * fetch neither resolves nor rejects) hangs the agent forever — chatWithRetry
 * only catches *thrown* errors, so a stalled fetch never enters its retry
 * loop. A timeout turns a stall into a thrown AbortError, which chatWithRetry
 * retries like any other error. See execplans/agent-observability.md and the
 * lookup-17 incident (ingredients agent stall, no llm_calls row, no end
 * boundary log) for the failure mode this prevents.
 */
export async function chat(opts: ChatOptions): Promise<string> {
  const body = buildChatBody(opts);
  const timeoutMs = opts.timeoutMs ?? 120_000;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${BASE_URL}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.OPENROUTER_API_KEY}`,
        "Content-Type": "application/json",
        "HTTP-Referer": "http://localhost:3000",
        "X-Title": "ElementMe",
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    if (!res.ok) {
      const text = await res.text();
      throw new Error(`OpenRouter ${res.status}: ${text.slice(0, 300)}`);
    }
    const data = (await res.json()) as {
      choices?: Array<{ message?: OpenRouterMessage }>;
    };
    const msg = data.choices?.[0]?.message;
    const content = msg?.content ?? msg?.reasoning ?? msg?.reasoning_details?.[0]?.text ?? null;
    if (!content) throw new Error("OpenRouter returned no message content");
    return content;
  } catch (e) {
    // An abort (timeout) surfaces as a DOMException with name "AbortError"
    // from the fetch or the subsequent res.json(). Rewrap into a clear,
    // diagnosable message so lookups.raw_error and llm_calls explain it.
    if (e instanceof Error && (e.name === "AbortError" || controller.signal.aborted)) {
      throw new Error(`OpenRouter request timed out after ${timeoutMs}ms`);
    }
    throw e;
  } finally {
    clearTimeout(timer);
  }
}
