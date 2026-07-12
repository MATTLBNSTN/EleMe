// Agent loop — orchestrates N iterations of Plan → Research → Narrate → Evaluate.
// Ports blockagi/chains/compose.py BlockAGIChain._call and blockagi/run.py run_blockagi.
// The caller provides callbacks that are fired at each step boundary so the
// status route can write live progress to the DB.

import { ResourcePool } from "@/lib/agent/resourcePool";
import {
  createBraveSearchAnswerTool,
  createBraveSearchLinksTool,
  createVisitWebTool,
  type AgentTool,
} from "@/lib/agent/tools";
import { planStep } from "@/lib/agent/plan";
import { researchStep } from "@/lib/agent/research";
import { narrateStep } from "@/lib/agent/narrate";
import { evaluateStep } from "@/lib/agent/evaluate";
import type { Objective, Findings, Narrative, ResearchResult, Resource } from "@/lib/agent/schema";

export interface AgentCallbacks {
  onIterationStart(round: number, total: number): void;
  onStepStart(step: string): void;
  onStepEnd(step: string): void;
  onLog(message: string): void;
  onObjectivesUpdated(objectives: Objective[], isUserObjectives: boolean): void;
  onResourceAdded(resource: Resource, round: number): void;
  onResourceVisited(url: string): void;
}

export interface AgentLoopResult {
  finalNarrative: Narrative;
  finalObjectives: Objective[];
  generatedObjectives: Objective[];
  pool: ResourcePool;
  allResearchResults: ResearchResult[];
}

interface AgentLoopOpts {
  agentRole: string;
  objectives: Objective[];
  iterationCount: number;
  callbacks: AgentCallbacks;
}

export async function runAgentLoop(opts: AgentLoopOpts): Promise<AgentLoopResult> {
  const { agentRole, objectives, iterationCount, callbacks } = opts;

  const pool = new ResourcePool();

  // Wrap the pool so that adds/visits fire callbacks. We track the round
  // via a mutable closure variable.
  let currentRound = 0;
  const trackedPool: ResourcePool = {
    find: (url) => pool.find(url),
    add: (url, description, visited, content) => {
      const wasNew = pool.find(url) === undefined;
      pool.add(url, description, visited, content);
      if (wasNew) {
        const resource = pool.find(url);
        if (resource) callbacks.onResourceAdded(resource, currentRound);
      }
    },
    visit: (url, content) => {
      pool.visit(url, content);
      callbacks.onResourceVisited(url);
    },
    getAll: () => pool.getAll(),
    getUnvisited: () => pool.getUnvisited(),
  } as ResourcePool;

  const tools: AgentTool[] = [
    createBraveSearchAnswerTool(),
    createBraveSearchLinksTool(trackedPool),
    createVisitWebTool(trackedPool),
  ];

  callbacks.onLog(
    `Using ${tools.length} tools:\n` +
      tools.map((t, i) => `${i + 1}. ${t.name} - ${t.description}`).join("\n"),
  );

  let currentObjectives = objectives;
  let findings: Findings = {
    narrative: "Nothing",
    remark: "",
    generatedObjectives: [],
  };

  const allResearchResults: ResearchResult[] = [];

  for (let i = 0; i < iterationCount; i++) {
    currentRound = i + 1;
    callbacks.onIterationStart(currentRound, iterationCount);
    callbacks.onLog(`Beginning round ${currentRound}/${iterationCount}`);

    // 1. Plan
    callbacks.onStepStart("Plan");
    const { researchTasks } = await planStep({
      agentRole,
      objectives: currentObjectives,
      findings,
      pool: trackedPool,
      tools,
    });
    callbacks.onLog(
      `Planned ${researchTasks.length} tasks:\n` +
        researchTasks.map((t, idx) => `${idx + 1}. ${t.tool} — ${t.reasoning}`).join("\n"),
    );
    callbacks.onStepEnd("Plan");

    // 2. Research
    callbacks.onStepStart("Research");
    const { researchResults } = await researchStep({
      researchTasks,
      tools,
      onLog: callbacks.onLog,
    });
    allResearchResults.push(...researchResults);
    callbacks.onStepEnd("Research");

    // 3. Narrate
    callbacks.onStepStart("Narrate");
    const { narrative } = await narrateStep({
      agentRole,
      objectives: currentObjectives,
      findings,
      researchResults,
      onLog: callbacks.onLog,
    });
    callbacks.onStepEnd("Narrate");

    // 4. Evaluate
    callbacks.onStepStart("Evaluate");
    const { updatedFindings, updatedObjectives } = await evaluateStep({
      agentRole,
      objectives: currentObjectives,
      findings,
      narrative,
    });
    callbacks.onObjectivesUpdated(updatedObjectives, true);
    callbacks.onObjectivesUpdated(updatedFindings.generatedObjectives, false);
    callbacks.onLog(`Agent's remark: "${updatedFindings.remark}"`);
    callbacks.onStepEnd("Evaluate");

    // Update for next iteration
    currentObjectives = updatedObjectives;
    findings = updatedFindings;
  }

  callbacks.onLog(`Agent finished running (${iterationCount} rounds)`);

  return {
    finalNarrative: { markdown: findings.narrative },
    finalObjectives: currentObjectives,
    generatedObjectives: findings.generatedObjectives,
    pool,
    allResearchResults,
  };
}
