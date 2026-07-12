// OpenRouter chat client (OpenAI-compatible /chat/completions).

const BASE_URL = process.env.OPENROUTER_BASE_URL ?? "https://openrouter.ai/api/v1";

interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

interface ChatOptions {
  system: string;
  user: string;
  /** Hint that the caller wants JSON; we instruct the model in-prompt rather
   *  than via response_format, because reasoning models (e.g. z-ai/glm-5)
   *  route response_format JSON output to `reasoning` and leave `content` null. */
  json?: boolean;
  temperature?: number;
}

interface OpenRouterMessage {
  content?: string | null;
  reasoning?: string | null;
  reasoning_details?: Array<{ text?: string }>;
}

/**
 * Call the configured OpenRouter model. Returns the assistant message content.
 * Falls back to `reasoning` for reasoning models that leave `content` null.
 * Throws on non-2xx or missing key.
 */
export async function chat({
  system,
  user,
  json = false,
  temperature = 0.2,
}: ChatOptions): Promise<string> {
  const apiKey = process.env.OPENROUTER_API_KEY;
  const model = process.env.OPENROUTER_MODEL ?? "z-ai/glm-5";
  if (!apiKey) throw new Error("OPENROUTER_API_KEY is not set in .env.local");

  const messages: ChatMessage[] = [
    { role: "system", content: system },
    { role: "user", content: user },
  ];

  const body: Record<string, unknown> = { model, messages, temperature };
  // NOTE: we deliberately do NOT set response_format. For reasoning models on
  // OpenRouter, json_object mode puts the answer in `reasoning` and returns
  // content=null. The system prompt already demands JSON-only output, and the
  // caller extracts {...} as a fallback for stray markdown fences.
  void json;

  const res = await fetch(`${BASE_URL}/chat/completions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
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
