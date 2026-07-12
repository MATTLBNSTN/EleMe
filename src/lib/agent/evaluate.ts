// Evaluate step — the agent self-assesses its expertise on each objective,
// generates up to 1 new sub-objective, and writes a remark for the next round.
// Ports blockagi/chains/evaluate.py EvaluateChain._call.

import { chatWithRetry, parseLlmJson } from "@/lib/agent/llm";
import { formatObjectives, toJsonStr } from "@/lib/agent/utils";
import type { Objective, Findings, Narrative } from "@/lib/agent/schema";

interface EvaluateOpts {
  agentRole: string;
  objectives: Objective[];
  findings: Findings;
  narrative: Narrative;
}

interface EvaluateResponse {
  updated_findings: {
    generated_objectives: Array<{ topic: string; expertise: number }>;
    remark: string;
  };
  updated_objectives: Array<{ topic: string; expertise: number }>;
}

export async function evaluateStep(opts: EvaluateOpts): Promise<{
  updatedFindings: Findings;
  updatedObjectives: Objective[];
}> {
  const { agentRole, objectives, findings, narrative } = opts;

  const responseFormatExample = {
    updated_findings: {
      generated_objectives: [
        {
          topic: "additional objective that helps achieve the user objectives",
          expertise: "a float in [0, 1] indicating expertise of this objective",
        },
        "... include all generated objectives",
      ],
      remark: "a note to the next iteration of the agent to help it improve",
    },
    updated_objectives: [
      {
        topic: "same as the user objectives",
        expertise: "a float in [0, 1] indicating expertise of this objective",
      },
      "... include all objectives",
    ],
  };

  const systemPrompt = `You are ${agentRole}. ` +
    "Your job is to evaluate YOUR FINDING become expert in the primary goals " +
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

  const userPrompt = "You just finished a research iteration and formulated a FINDING below.\n" +
    "## YOUR FINDINGS:\n" +
    "```\n" +
    `${narrative.markdown}\n` +
    "```\n\n" +
    "# YOUR TASK:\n" +
    "Give a thorough evaluation of your work and plan to become a better expert. " +
    "Your evaluation should include:\n" +
    "- Modified up to 1 new GENERATED OBJECTIVE to help yourself become an " +
    "expert and answer USER OBJECTIVES with further research. Do not modify the USER OBJECTIVES.\n" +
    "- A remark to help the next iteration of the agent improve. Be critical and suggest " +
    "only concise and helpful feedback for the AI agent.\n" +
    "- A new expertise weight between (0 and 1) of all the OBJECTIVES. " +
    "If the goal is close to being met, its expertise should be higher.\n\n" +
    "Respond using ONLY the format specified above:";

  const content = await chatWithRetry({ system: systemPrompt, user: userPrompt, temperature: 0.3 });

  const result = parseLlmJson<EvaluateResponse>(content);

  if (!result.updated_findings || !result.updated_objectives) {
    throw new Error("Evaluate step: LLM response missing required fields.");
  }

  const updatedFindings: Findings = {
    narrative: narrative.markdown,
    remark: result.updated_findings.remark ?? "",
    generatedObjectives: (result.updated_findings.generated_objectives ?? []).map((o) => ({
      topic: String(o.topic ?? ""),
      expertise: clampExpertise(Number(o.expertise ?? 0)),
    })),
  };

  const updatedObjectives: Objective[] = (result.updated_objectives ?? []).map((o) => ({
    topic: String(o.topic ?? ""),
    expertise: clampExpertise(Number(o.expertise ?? 0)),
  }));

  return { updatedFindings, updatedObjectives };
}

function clampExpertise(value: number): number {
  if (isNaN(value)) return 0;
  return Math.max(0, Math.min(1, value));
}
