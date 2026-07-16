/* Integration test: fires one real OpenRouter call per agent schema and
   asserts the model returns JSON that safeParse accepts.
   Run: npx tsx scripts/test-structured-outputs.ts
   Requires OPENROUTER_API_KEY in .env.local. Surfaces early whether the
   configured model supports response_format json_schema. */

import { readFileSync } from "fs";
import {
  toStrictJsonSchema,
  BootstrapResultSchema,
  IngredientsResponseSchema,
  PricingBlockSchema,
  SocialIntelligenceSchema,
  BenefitProfileSchema,
  RecommendationsResponseSchema,
} from "../src/lib/agent/schemas";

// Parse .env.local manually (the project doesn't depend on dotenv).
const envText = readFileSync(".env.local", "utf8");
for (const line of envText.split("\n")) {
  const m = line.match(/^([A-Z_]+)=(.*)$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}

const BASE_URL = process.env.OPENROUTER_BASE_URL ?? "https://openrouter.ai/api/v1";
const MODEL = process.env.OPENROUTER_MODEL ?? "z-ai/glm-5";
const API_KEY = process.env.OPENROUTER_API_KEY;
if (!API_KEY) { console.error("OPENROUTER_API_KEY not set in .env.local"); process.exit(1); }

const cases: Array<{ name: string; schema: import("zod").ZodTypeAny; prompt: string }> = [
  { name: "bootstrap", schema: BootstrapResultSchema, prompt: 'Return JSON for a skincare product: { "brand","name","size","sku","category","tagline","imageUrl","inciList":[{"inciName","concentration": number|null}] }. Use "CeraVe PM Facial Moisturizing Lotion".' },
  { name: "ingredients", schema: IngredientsResponseSchema, prompt: 'Return { "items": [<2 ingredients>] } for niacinamide + hyaluronic acid in a serum.' },
  { name: "pricing", schema: PricingBlockSchema, prompt: 'Return a PricingBlock for "CeraVe PM Facial Moisturizing Lotion" with 2 retailers.' },
  { name: "social", schema: SocialIntelligenceSchema, prompt: 'Return a SocialIntelligence object for "The Ordinary Niacinamide 10%",' },
  { name: "benefit", schema: BenefitProfileSchema, prompt: 'Return a BenefitProfile with 3 dimensions for a niacinamide serum.' },
  { name: "recommendations", schema: RecommendationsResponseSchema, prompt: 'Return { "items": [<3 recommendations: one alternative, one complementary, one budget>] } for "The Ordinary Niacinamide 10%".' },
];

let ok = 0;
(async () => {
for (const c of cases) {
  const spec = toStrictJsonSchema(c.schema, c.name);
  try {
    const res = await fetch(`${BASE_URL}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${API_KEY}`,
        "Content-Type": "application/json",
        "HTTP-Referer": "http://localhost:3000",
        "X-Title": "TheLook-StructuredTest",
      },
      body: JSON.stringify({
        model: MODEL,
        messages: [
          { role: "system", content: "You are a skincare research assistant. Respond ONLY with the JSON object matching the schema." },
          { role: "user", content: c.prompt },
        ],
        temperature: 0.2,
        response_format: { type: "json_schema", json_schema: spec },
      }),
    });
    if (!res.ok) {
      const text = await res.text();
      console.log(`${c.name}: HTTP ${res.status} — ${text.slice(0, 200)}`);
      continue;
    }
    const data = await res.json() as { choices?: Array<{ message?: { content?: string | null; reasoning?: string | null } }> };
    const msg = data.choices?.[0]?.message;
    const content = msg?.content ?? msg?.reasoning ?? null;
    if (!content) { console.log(`${c.name}: no message content`); continue; }
    const result = c.schema.safeParse(JSON.parse(content));
    if (result.success) { console.log(`${c.name}: OK`); ok++; }
    else { console.log(`${c.name}: parsed but schema failed — ${JSON.stringify(result.error.issues.slice(0, 3))}`); }
  } catch (e) {
    console.log(`${c.name}: FAILED — ${e instanceof Error ? e.message : e}`);
  }
}

console.log(`\nResults: ${ok}/${cases.length}`);
if (ok === cases.length) { console.log("PASS — model supports structured outputs for all agent schemas"); process.exit(0); }
console.log("FAIL — at least one schema did not validate (see above; may indicate the model lacks json_schema support)"); process.exit(1);
})();
