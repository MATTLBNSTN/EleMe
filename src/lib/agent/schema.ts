// Agent schema — TypeScript types mirroring BlockAGI's dataclasses
// (blockagi/schema.py). Used throughout the agent pipeline.

import type { ProductReport } from "@/lib/types";
import type { IdentifierType } from "@/lib/products";

export interface Objective {
  topic: string;
  expertise: number;
}

export interface Resource {
  url: string;
  description: string | null;
  visited: boolean;
  content: string | null;
}

export interface ResearchTask {
  tool: string;
  args: Record<string, unknown>;
  reasoning: string;
}

export interface ResearchResult {
  tool: string;
  args: Record<string, unknown>;
  reasoning: string;
  result: unknown;
  citation: string | null;
}

export interface Narrative {
  markdown: string;
}

export interface Findings {
  narrative: string;
  remark: string;
  generatedObjectives: Objective[];
}

export interface AgentProgress {
  round: number;
  totalRounds: number;
  step: string;
  logs: string[];
}

export interface AgentLogEntry {
  round: number;
  message: string;
  timestamp: string;
}

export interface AgentResearchResult {
  report: ProductReport;
  slug: string;
  imageUrl: string | null;
  contextUrls: string[];
  narrative: string;
  objectives: Objective[];
  logs: AgentLogEntry[];
  resources: Resource[];
}

export type { ProductReport, IdentifierType };
