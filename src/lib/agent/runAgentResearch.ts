// runAgentResearch — the main entry point that the status route calls instead
// of runProductIntel. Runs the iterative agent loop, then synthesizes the
// final narrative into a structured ProductReport JSON.

import { runAgentLoop, type AgentCallbacks } from "@/lib/agent/agentLoop";
import { deriveObjectives } from "@/lib/agent/objectives";
import { chatWithRetry, parseLlmJson } from "@/lib/agent/llm";
import { SYSTEM_PROMPT, slugifyReport } from "@/lib/productIntel";
import type { ProductReport } from "@/lib/types";
import type {
  Objective,
  Resource,
  AgentLogEntry,
  AgentResearchResult,
} from "@/lib/agent/schema";
import type { IdentifierType } from "@/lib/products";

const PRIORITY_RETAILER_RE =
  /(sephora|ulta|boots|lookfantastic|cultbeauty|amazon|walmart|target|cerave|theordinary|paulaschoice)/i;

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

interface RunOpts {
  identifier: string;
  type: IdentifierType;
  onProgress?: (progress: {
    step: string;
    round: number;
    log?: string;
    objectives?: Objective[];
    isUserObjectives?: boolean;
    resource?: Resource;
    visitedUrl?: string;
  }) => void;
}

export async function runAgentResearch(opts: RunOpts): Promise<AgentResearchResult> {
  const { identifier, type, onProgress } = opts;

  const agentRole =
    process.env.AGENT_ROLE ?? "a Product Research Assistant specializing in cosmetics and skincare";
  const iterationCount = Number(process.env.AGENT_ITERATION_COUNT ?? 3);

  const initialObjectives = deriveObjectives(identifier, type);
  const logs: AgentLogEntry[] = [];
  let currentRound = 0;

  const callbacks: AgentCallbacks = {
    onIterationStart(round, _total) {
      currentRound = round;
      onProgress?.({ step: "Iteration", round });
    },
    onStepStart(step) {
      onProgress?.({ step, round: currentRound });
    },
    onStepEnd(_step: string) {
      // No-op — progress is tracked via onStepStart
    },
    onLog(message) {
      const entry: AgentLogEntry = {
        round: currentRound,
        message,
        timestamp: new Date().toISOString(),
      };
      logs.push(entry);
      onProgress?.({ step: "Log", round: currentRound, log: message });
    },
    onObjectivesUpdated(objectives, isUserObjectives) {
      onProgress?.({ step: "Evaluate", round: currentRound, objectives, isUserObjectives });
    },
    onResourceAdded(resource, round) {
      onProgress?.({ step: "Research", round, resource });
    },
    onResourceVisited(url) {
      onProgress?.({ step: "Research", round: currentRound, visitedUrl: url });
    },
  };

  // Run the agent loop
  const loopResult = await runAgentLoop({
    agentRole,
    objectives: initialObjectives,
    iterationCount,
    callbacks,
  });

  // Synthesis step: convert the narrative + research results into ProductReport JSON
  onProgress?.({ step: "Synthesize", round: currentRound });

  const synthesisUserMessage = `Product identifier: ${identifier} (type: ${type})
Today: ${today()}

Below is a research narrative synthesized by an AI agent across multiple rounds of web research.
Convert this narrative into the JSON report. Use the narrative's facts and citations; do not invent new information.

## RESEARCH NARRATIVE:
${loopResult.finalNarrative.markdown}

## ALL RESEARCH RESULTS (raw tool outputs with citations):
${JSON.stringify(loopResult.allResearchResults, null, 2).slice(0, 30000)}

Return ONLY the JSON object.`;

  const synthesisContent = await chatWithRetry({
    system: SYSTEM_PROMPT,
    user: synthesisUserMessage,
    json: true,
    temperature: 0.2,
  });

  let report: ProductReport;
  try {
    report = JSON.parse(synthesisContent) as ProductReport;
  } catch {
    report = parseLlmJson<ProductReport>(synthesisContent);
  }
  report.researched_date = report.researched_date || today();

  // Pick a product image from visited resources in the pool
  const imageUrl = pickProductImage(loopResult.pool.getAll());

  // Backfill sources from the resource pool's visited URLs
  const contextUrls = loopResult.pool
    .getAll()
    .filter((r) => r.visited)
    .map((r) => r.url);

  const haveUrls = new Set(report.sources.map((s) => s.url));
  for (const url of contextUrls) {
    if (!haveUrls.has(url)) {
      const resource = loopResult.pool.find(url);
      report.sources.push({
        kind: "other",
        url,
        title: resource?.description ?? null,
        retailer: null,
        accessed: today(),
      });
    }
  }

  const slug = slugifyReport(report, identifier);

  return {
    report,
    slug,
    imageUrl,
    contextUrls,
    narrative: loopResult.finalNarrative.markdown,
    objectives: loopResult.finalObjectives,
    logs,
    resources: loopResult.pool.getAll(),
  };
}

function pickProductImage(resources: Resource[]): string | null {
  const visited = resources.filter((r) => r.visited && r.content);
  // We can't extract og:image from content (it was stripped to text), so
  // prefer visited priority-retailer URLs as a proxy. The VisitWeb tool's
  // fetchPageText already extracts og:image, but it's stored in the FetchedPage
  // not the Resource.content. For now, return null — the ProductDetails
  // component handles null image_url gracefully.
  const priorityMatch = visited.find((r) => PRIORITY_RETAILER_RE.test(r.url));
  if (priorityMatch) return null; // Image extraction deferred to persistReport
  return null;
}
