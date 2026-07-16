// Unit tests for the schema → strict-JSON-schema transform.
// Run: npx tsx scripts/test-schemas.ts
import { z } from "zod";
import { toStrictJsonSchema, STRICT } from "../src/lib/agent/schemas";
import { buildChatBody } from "../src/lib/openrouter";

let failures = 0;
function assert(cond: boolean, msg: string) {
  if (cond) { console.log(`  ok — ${msg}`); }
  else { console.error(`  FAIL — ${msg}`); failures++; }
}

// Collect every object node in a schema tree.
function collectObjects(node: unknown, out: Record<string, unknown>[] = []): Record<string, unknown>[] {
  if (!node || typeof node !== "object") return out;
  const n = node as Record<string, unknown>;
  if (n.type === "object" && n.properties) out.push(n);
  if (n.properties && typeof n.properties === "object") {
    for (const c of Object.values(n.properties as Record<string, unknown>)) collectObjects(c, out);
  }
  if (n.items) collectObjects(n.items, out);
  if (Array.isArray(n.anyOf)) n.anyOf.forEach((c) => collectObjects(c, out));
  return out;
}

// ── toStrictJsonSchema ──
const dummy = z.object({ a: z.string(), nested: z.object({ b: z.number().nullable() }) });
const spec = toStrictJsonSchema(dummy, "dummy");

console.log("toStrictJsonSchema:");
assert(spec.name === "dummy", "name is set");
assert(spec.strict === STRICT, "strict flag matches STRICT");
assert((spec.schema as Record<string, unknown>).additionalProperties === false, "root additionalProperties false");
const objs = collectObjects(spec.schema);
assert(objs.every((o) => o.additionalProperties === false), "every object has additionalProperties false");
assert(objs.every((o) => Array.isArray(o.required)), "every object has required array");

// optionals-as-nullables: a nullable field must surface "null" (either as a
// type array including "null" or as an anyOf member).
function isNullable(prop: unknown): boolean {
  const p = prop as Record<string, unknown>;
  if (Array.isArray(p.type) && (p.type as string[]).includes("null")) return true;
  if (Array.isArray(p.anyOf)) return p.anyOf.some((m) => (m as Record<string, unknown>).type === "null");
  return false;
}
const nullableSpec = toStrictJsonSchema(
  z.object({ opt: z.string().nullable() }),
  "nullable",
);
const props = (nullableSpec.schema as Record<string, unknown>).properties as Record<string, unknown>;
assert(isNullable(props.opt), "nullable → includes null (type array or anyOf)");

// root must not be an array
assert((spec.schema as Record<string, unknown>).type === "object", "root is an object, not array");

import {
  BootstrapResultSchema,
  IngredientsResponseSchema,
  PricingBlockSchema,
  SocialIntelligenceSchema,
  BenefitProfileSchema,
  RecommendationsResponseSchema,
} from "../src/lib/agent/schemas";

console.log("\nagent schemas:");
const agentSchemas: Array<[string, z.ZodTypeAny]> = [
  ["bootstrap", BootstrapResultSchema],
  ["ingredients", IngredientsResponseSchema],
  ["pricing", PricingBlockSchema],
  ["social", SocialIntelligenceSchema],
  ["benefit", BenefitProfileSchema],
  ["recommendations", RecommendationsResponseSchema],
];
for (const [name, schema] of agentSchemas) {
  const s = toStrictJsonSchema(schema, name);
  const objs = collectObjects(s.schema);
  assert((s.schema as Record<string, unknown>).type === "object", `${name} root is object`);
  assert(objs.every((o) => o.additionalProperties === false), `${name}: all objects additionalProperties false`);
  assert(objs.every((o) => Array.isArray(o.required) && (o.required as string[]).length > 0), `${name}: all objects have required`);
}

// buildChatBody needs env vars; set placeholders for the pure-function test.
process.env.OPENROUTER_API_KEY = "test-key";
process.env.OPENROUTER_MODEL = "test/model";

console.log("\nbuildChatBody:");
const withSchema = buildChatBody({
  system: "s", user: "u",
  responseSchema: { name: "n", strict: true, schema: { type: "object" } },
});
const rf = withSchema.response_format as Record<string, unknown>;
assert(rf?.type === "json_schema", "response_format set when schema provided");
const js = rf?.json_schema as Record<string, unknown>;
assert(js?.name === "n" && js?.strict === true, "json_schema name+strict propagated");

const noSchema = buildChatBody({ system: "s", user: "u" });
assert(noSchema.response_format === undefined, "response_format omitted when no schema");

if (failures === 0) { console.log("\nPASS"); process.exit(0); }
console.error(`\n${failures} failure(s)`); process.exit(1);
