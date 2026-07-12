// Research step — executes the research tasks from the Plan step by calling
// the named tools. Ports blockagi/chains/research.py ResearchChain._call.
// Tools that throw are silently skipped (matching BlockAGI's behavior); the
// optional onLog callback can be used to log failures.

import type { AgentTool } from "@/lib/agent/tools";
import type { ResearchTask, ResearchResult } from "@/lib/agent/schema";

interface ResearchOpts {
  researchTasks: ResearchTask[];
  tools: AgentTool[];
  onLog?: (message: string) => void;
}

export async function researchStep(opts: ResearchOpts): Promise<{ researchResults: ResearchResult[] }> {
  const { researchTasks, tools, onLog } = opts;
  const researchResults: ResearchResult[] = [];

  onLog?.(`Executing ${researchTasks.length} research tasks`);

  for (let index = 0; index < researchTasks.length; index++) {
    const task = researchTasks[index];
    onLog?.(`Task ${index + 1}) ${task.tool} ${JSON.stringify(task.args)}`);

    const tool = tools.find((t) => t.name === task.tool);
    if (!tool) {
      onLog?.(`Tool "${task.tool}" not found — skipping`);
      continue;
    }

    try {
      const taskResult = await tool.run(task.args);
      researchResults.push({
        tool: task.tool,
        args: task.args,
        reasoning: task.reasoning,
        result: taskResult.result,
        citation: taskResult.citation,
      });
    } catch (e) {
      onLog?.(`Task ${index + 1} (${task.tool}) failed: ${e instanceof Error ? e.message : e}`);
    }
  }

  onLog?.("Updating resource pool ...");
  return { researchResults };
}
