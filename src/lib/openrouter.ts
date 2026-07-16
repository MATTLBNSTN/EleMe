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
}

interface OpenRouterMessage {
  content?: string | null;
  reasoning?: string | null;
  reasoning_details?: Array<{ text?: string }>;
}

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
  if (opts.responseSchema) {
    body.response_format = {
      type: "json_schema",
      json_schema: {
        name: opts.responseSchema.name,
        strict: opts.responseSchema.strict,
        schema: opts.responseSchema.schema,
      },
    };
  }
  return body;
}

/**
 * Call the configured OpenRouter model. Returns the assistant message content.
 * Falls back to `reasoning` for reasoning models that leave `content` null.
 * Throws on non-2xx or missing key.
 */
export async function chat(opts: ChatOptions): Promise<string> {
  const body = buildChatBody(opts);

  const res = await fetch(`${BASE_URL}/chat/completions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.OPENROUTER_API_KEY}`,
      "Content-Type": "application/json",
      "HTTP-Referer": "http://localhost:3000",
      "X-Title": "ElementMe",
    },
    body: JSON.stringify(body),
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
}
