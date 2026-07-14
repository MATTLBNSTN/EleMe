/* ===================================================================
   v8 agent prompts — shared system prompt + 7 domain briefs.

   Loaded once (module-level cache) from research-prompts/*.md at repo
   root. This module is server-only: it is imported only by the agent
   pipeline (src/lib/agent/v8Pipeline.ts) and the recommendations route,
   which run on the server. The .md files are the human-readable source
   of truth; reading them at module init (cached) avoids transcription
   drift and the backtick-escaping burden of embedding 800+ lines of
   markdown in template literals.

   If a brief file is missing at runtime, the export is an empty string
   and the calling agent will fail loudly (chatWithRetry receives an
   empty brief → the LLM cannot satisfy the target interface → the slice
   parses to null/[] and that panel renders its "no data" state).
   =================================================================== */

import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";

const PROMPTS_DIR = resolve(process.cwd(), "research-prompts");

/** Read a brief file once; cache the result. Empty string if missing. */
function loadBrief(filename: string): string {
  const path = resolve(PROMPTS_DIR, filename);
  if (!existsSync(path)) {
    // Warn loudly at module load so a missing brief is obvious in dev.
    console.warn(`[v8-prompts] missing brief file: ${path}`);
    return "";
  }
  return readFileSync(path, "utf8");
}

/** Shared system prompt (00) — prepended as the LLM `system` message for every agent. */
export const SHARED_SYSTEM_PROMPT: string = loadBrief("00-shared-system-prompt.md");

/** Agent 01 — Ingredients → Ingredient[]. */
export const BRIEF_INGREDIENTS: string = loadBrief("01-ingredients-agent.md");

/** Agent 02 — Social Intelligence → SocialIntelligence. */
export const BRIEF_SOCIAL: string = loadBrief("02-social-intelligence-agent.md");

/** Agent 03 — Benefit Profile → BenefitProfile (5 fixed dimensions). */
export const BRIEF_BENEFIT: string = loadBrief("03-benefit-profile-agent.md");

/** Agent 04 — Personas → Persona[] (4 fixed personas; deterministic scoring).
 *  Note: the match-percentage formulas in this brief are implemented as a pure
 *  TypeScript function (computePersonas), not an LLM call. The brief text is
 *  retained for reference and for the descriptive prose. */
export const BRIEF_PERSONAS: string = loadBrief("04-personas-agent.md");

/** Agent 05 — Pricing → PricingBlock. */
export const BRIEF_PRICING: string = loadBrief("05-pricing-agent.md");

/** Agent 06 — Recommendations → Recommendation[] (3 types, 2 items each). */
export const BRIEF_RECOMMENDATIONS: string = loadBrief("06-recommendations-agent.md");

/** Agent 07 — Match Score → MatchScore (deterministic scoring; implemented as
 *  computeMatchScore, not an LLM call). Retained for reference. */
export const BRIEF_MATCH_SCORE: string = loadBrief("07-match-score-agent.md");
