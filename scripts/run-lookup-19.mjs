// M5 validation: drives runV8Pipeline for lookup-19 (the 32-INCI Hada Labo
// product that stalled) with proper run context so llm_calls is populated.
// Run: npx tsx scripts/run-lookup-19.mjs
//
// This makes real OpenRouter API calls (costs credits, ~2 min wall-clock).

import { readFileSync } from "node:fs";

// Parse .env.local manually (the project doesn't depend on dotenv)
const envText = readFileSync(".env.local", "utf8");
for (const line of envText.split("\n")) {
  const m = line.match(/^([A-Z_]+)=(.*)$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}

const { getDb } = await import("../src/lib/db");
const {
  createAgentRun,
  finalizeAgentRun,
  failAgentRun,
  addAgentLog,
  updateAgentRunStatus,
} = await import("../src/lib/agent/db");
const { withRun } = await import("../src/lib/agent/runContext");
const { runV8Pipeline } = await import("../src/lib/agent/v8Pipeline");

// Force migrations
getDb();

const LOOKUP_ID = 6;
const IDENTIFIER = "hada labo brightening multi-revitaliser super hydrogel day & night";
const ROLE = "SkinAnalyst v8 (validation re-run)";
const ROUNDS = 7;

const runId = createAgentRun(LOOKUP_ID, ROLE, ROUNDS);
console.log(`[run-lookup-19] agent_run id=${runId}, lookup=${LOOKUP_ID}`);
console.log(`[run-lookup-19] model=${process.env.OPENROUTER_MODEL ?? "(default)"}`);
console.log(`[run-lookup-19] starting pipeline at ${new Date().toISOString()}`);

const onProgress = (p) => {
  if (p.log !== undefined) {
    addAgentLog(runId, p.round ?? 0, p.log);
    console.log(`  [round ${p.round ?? "?"}] ${p.log}`);
  }
  if (p.step && p.step !== "Log") {
    updateAgentRunStatus(runId, p.step, p.round ?? 0);
  }
};

const start = Date.now();
try {
  const result = await withRun(runId, LOOKUP_ID, () =>
    runV8Pipeline({ identifier: IDENTIFIER, type: "name", lookupId: LOOKUP_ID, onProgress }),
  );
  const elapsed = ((Date.now() - start) / 1000).toFixed(1);
  console.log(`\n[run-lookup-19] DONE in ${elapsed}s`);
  console.log(`  productId=${result.productId} slug=${result.slug}`);
  finalizeAgentRun(runId, result.productId, result.narrative);
  console.log(`  agent_run ${runId} finalized`);
} catch (e) {
  const elapsed = ((Date.now() - start) / 1000).toFixed(1);
  console.error(`\n[run-lookup-19] FAILED in ${elapsed}s:`, e.message);
  if (e.stack) console.error(e.stack);
  failAgentRun(runId);
  process.exit(1);
}
