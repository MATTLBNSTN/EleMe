/* Zod schemas — single source of truth for the v8 LLM output contract.
   The inferred types carry `| null` where the domain interfaces
   (product-v8.ts) use optionals; the coerce* helpers in v8Pipeline.ts bridge
   null → domain default at runtime. Emitted JSON schemas are OpenRouter
   strict-mode compatible (additionalProperties: false, all properties
   required, root is an object). */

import { z, toJSONSchema } from "zod";

/** Escape hatch: flip to false if the active model can't satisfy strict mode. */
export const STRICT = true;

/** Shape passed into chat() to drive response_format. */
export interface ResponseSchemaSpec {
  name: string;
  strict: boolean;
  schema: Record<string, unknown>;
}

// ──────────────────────── shared sub-schemas ────────────────────────

export const SourceTypeEnum = z.enum([
  "clinical-study",
  "ingredient-glossary",
  "social-listening",
  "brand-marketing",
  "retailer",
  "expert-review",
  "crowdsourced",
  "meta-analysis",
]);

export const SourceSchema = z.object({
  id: z.string(),
  type: SourceTypeEnum,
  title: z.string(),
  url: z.string().nullable(),
  retrievedAt: z.string(),
  confidence: z.number(),
  notes: z.string().nullable(),
});

export const MoneySchema = z.object({
  amount: z.number(),
  currency: z.string(),
  formatted: z.string(),
});

// ──────────────────────── strict transform ────────────────────────

/**
 * Recursively enforce OpenRouter/OpenAI strict-mode rules on a JSON schema node:
 *  - every object gets additionalProperties: false
 *  - every object's `required` lists all its properties (so optionals, which
 *    we model as .nullable() in Zod, become required-nullable)
 *  - recurse into properties, array items, and anyOf/oneOf/allOf branches
 *    (nullable objects are emitted as anyOf by zod-to-json-schema).
 */
function enforceStrict(node: unknown): void {
  if (!node || typeof node !== "object") return;
  const n = node as Record<string, unknown>;
  if (n.type === "object" && n.properties && typeof n.properties === "object") {
    n.additionalProperties = false;
    n.required = Object.keys(n.properties as Record<string, unknown>);
    for (const child of Object.values(n.properties as Record<string, unknown>)) {
      enforceStrict(child);
    }
  }
  if (n.items) enforceStrict(n.items);
  for (const key of ["anyOf", "oneOf", "allOf"] as const) {
    if (Array.isArray(n[key])) (n[key] as unknown[]).forEach(enforceStrict);
  }
}

/** Convert a Zod schema to an OpenRouter strict-mode response_format spec.
 *  Uses zod v4's native toJSONSchema (flattens $refs; already emits
 *  additionalProperties:false + required). We strip the $schema key and
 *  re-run enforceStrict as a belt-and-suspenders guarantee. */
export function toStrictJsonSchema(
  zodSchema: z.ZodTypeAny,
  name: string,
): ResponseSchemaSpec {
  const raw = toJSONSchema(zodSchema) as Record<string, unknown>;
  delete raw.$schema;
  enforceStrict(raw);
  return { name, strict: STRICT, schema: raw };
}
