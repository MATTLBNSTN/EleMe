// Agent utilities — formatting helpers that port blockagi/utils/format_data.py
// and blockagi/utils/format_tools.py. Used by Plan, Narrate, and Evaluate
// prompts to render structured data as readable text for the LLM.

import type { Objective, Resource } from "@/lib/agent/schema";
import type { AgentTool } from "@/lib/agent/tools";

export function formatObjectives(objectives: Objective[]): string {
  if (objectives.length === 0) return "- None";
  return objectives
    .map((o, i) => `${i + 1}. ${o.topic} (expertise: ${o.expertise})`)
    .join("\n");
}

export function formatResources(resources: Resource[]): string {
  if (resources.length === 0) return "- No resources available";
  return resources
    .map((r) => `- ${r.url} (${r.description ?? "no description"})`)
    .join("\n");
}

export function toJsonStr(data: unknown): string {
  return JSON.stringify(data, null, 2);
}

export function formatTools(tools: AgentTool[]): string {
  return tools
    .map((tool, i) => {
      const argsJson = JSON.stringify({
        name: tool.name,
        args: tool.argsSchema,
      });
      return `${i + 1}. ${tool.name} - ${tool.description}\n  usage: ${argsJson}`;
    })
    .join("\n");
}
