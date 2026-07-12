// LLM retry wrapper — exponential backoff around the OpenRouter chat client.
// Ports blockagi/chains/base.py retry_llm(). Retries on any exception with
// delays of 500ms, 1s, 2s, 4s (4 retries = 5 total attempts).

import { chat } from "@/lib/openrouter";

interface ChatOpts {
  system: string;
  user: string;
  json?: boolean;
  temperature?: number;
}

export async function chatWithRetry(opts: ChatOpts, retries = 4): Promise<string> {
  let delay = 500;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await chat(opts);
    } catch (e) {
      if (attempt === retries) throw e;
      console.error(
        `[agent] LLM attempt ${attempt + 1} failed: ${e instanceof Error ? e.message : e}; retrying in ${delay}ms`,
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
