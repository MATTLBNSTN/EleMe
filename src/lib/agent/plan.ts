// Plan step — the LLM decides which tools to call (up to 3) based on the
// current objectives, findings, and unvisited resources in the pool.
// Ports blockagi/chains/plan.py PlanChain._call.

import { chatWithRetry, parseLlmJson } from "@/lib/agent/llm";
import { formatObjectives, formatResources, formatTools, toJsonStr } from "@/lib/agent/utils";
import type { AgentTool } from "@/lib/agent/tools";
import type { ResourcePool } from "@/lib/agent/resourcePool";
import type { Objective, Findings, ResearchTask } from "@/lib/agent/schema";

interface PlanOpts {
  agentRole: string;
  objectives: Objective[];
  findings: Findings;
  pool: ResourcePool;
  tools: AgentTool[];
}

export async function planStep(opts: PlanOpts): Promise<{ researchTasks: ResearchTask[] }> {
  const { agentRole, objectives, findings, pool, tools } = opts;

  const responseFormatExample: ResearchTask[] = [
    { tool: "ToolName", args: { param: "value" } as Record<string, unknown>, reasoning: "why you choose this tool" },
  ];

  const systemPrompt = `You are ${agentRole}. ` +
    "Your job is to create a plan to utilize tools to become expert in the primary goals " +
    "under OBJECTIVES and the secondary goals under GENERATED_OBJECTIVES. " +
    "Take into account the limitation of all the tools available to you.\n\n" +
    "## USER OBJECTIVES:\n" +
    `${formatObjectives(objectives)}\n\n` +
    "## GENERATED OBJECTIVES:\n" +
    `${formatObjectives(findings.generatedObjectives)}\n\n` +
    "## REMARK:\n" +
    `${findings.remark || "(none)"}\n\n` +
    "You should ONLY respond in the JSON format as described below\n" +
    "## RESPONSE FORMAT:\n" +
    `${toJsonStr(responseFormatExample)}`;

  const userPrompt = "## PREVIOUS FINDINGS:\n" +
    "```\n" +
    `${findings.narrative}\n` +
    "```\n\n" +
    "## RESOURCE POOL\n" +
    `${formatResources(pool.getUnvisited())}\n\n` +
    "## AVAILABLE TOOLS:\n" +
    `${formatTools(tools)}\n\n` +
    "# YOUR TASK:\n" +
    "Consider PREVIOUS FINDINGS and derive a plan to use up to 3 tools to become expert. " +
    "Only use tools and links specified above. Do NOT use tools to visit unknown links.\n" +
    "Prioritize visiting links under RESOURCE POOL over searching the internet " +
    "unless the existing resources are not enough to answer your research questions.\n\n" +
    "Important notes:\n" +
    "- Prioritize finding more about topics with low expertise.\n" +
    "- When your expertise is low, consider finding more resource and gather generic information.\n" +
    "- When your expertise is high, consider visiting specific resources over finding generic answer.\n" +
    '- When "No resources available", do not visit any link.\n\n' +
    "Respond using ONLY the format specified above:";

  const content = await chatWithRetry({ system: systemPrompt, user: userPrompt, temperature: 0.3 });

  const tasks = parseLlmJson<ResearchTask[]>(content);

  if (!Array.isArray(tasks)) {
    throw new Error("Plan step: LLM did not return a JSON array of tasks.");
  }

  return { researchTasks: tasks };
}
