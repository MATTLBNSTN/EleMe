// Agent tools — wraps TheLook's existing Brave Search + fetchPageText
// infrastructure as BlockAGI-style tools. Each tool has a name, description,
// args schema, and an async run() method returning { citation, result }.

import { braveSearch, fetchPageText } from "@/lib/brave";
import { ResourcePool } from "@/lib/agent/resourcePool";

export interface AgentTool {
  name: string;
  description: string;
  argsSchema: Record<string, { title: string; type: string; description: string }>;
  run(args: Record<string, unknown>): Promise<{ citation: string; result: string }>;
}

/** Brave Search Answer — instant search results as text. Mirrors DDGSearchAnswerTool. */
export function createBraveSearchAnswerTool(): AgentTool {
  return {
    name: "BraveSearchAnswer",
    description:
      "Useful for when you need an answer to a QUESTION on current events over the internet using Brave Search.",
    argsSchema: {
      query: {
        title: "QUESTION",
        type: "string",
        description: "A well formed question.",
      },
    },
    async run(args: Record<string, unknown>) {
      const query = String(args.query ?? "");
      const results = await braveSearch(query, 5);
      const text = results
        .map((r, i) => `${i + 1}. ${r.title}\n   ${r.url}\n   ${r.description}`)
        .join("\n\n");
      return {
        citation: `Brave Search Answer: ${query}`,
        result: text || "No results found.",
      };
    },
  };
}

/** Brave Search Links — adds found URLs to the resource pool. Mirrors DDGSearchLinksTool. */
export function createBraveSearchLinksTool(pool: ResourcePool): AgentTool {
  return {
    name: "BraveSearchLinks",
    description:
      "Useful for when you need more links to websites that point to information about a TOPIC over the internet using Brave Search.",
    argsSchema: {
      query: {
        title: "TOPIC",
        type: "string",
        description: "Any topic you want to find relevant links for.",
      },
      limit: {
        title: "NUMBER",
        type: "number",
        description: "Amount of links you want.",
      },
    },
    async run(args: Record<string, unknown>) {
      const query = String(args.query ?? "");
      const limit = Number(args.limit ?? 10);
      const results = await braveSearch(query, limit);
      for (const r of results) {
        pool.add(r.url, r.title);
      }
      return {
        citation: `Brave Search Links: ${query}`,
        result: JSON.stringify(results, null, 2),
      };
    },
  };
}

/** Visit Web — fetches a page from the resource pool and marks it visited. Mirrors VisitWebTool (HTTP fetch instead of Playwright). */
export function createVisitWebTool(pool: ResourcePool): AgentTool {
  return {
    name: "VisitWeb",
    description:
      "Useful for when you need to visit a website in the RESOURCE POOL and extract information from it.",
    argsSchema: {
      url: {
        title: "URL",
        type: "string",
        description: "A url in the RESOURCE POOL.",
      },
    },
    async run(args: Record<string, unknown>) {
      const url = String(args.url ?? "");
      const resource = pool.find(url);
      if (!resource) {
        throw new Error(`URL ${url} not found in RESOURCE POOL.`);
      }
      const page = await fetchPageText(url, 20000);
      if (!page) {
        pool.visit(url, "Error: Could not fetch page content.");
        return {
          citation: `[${resource.description ?? url}](${url})`,
          result: "Error: Could not fetch page content.",
        };
      }
      pool.visit(url, page.text);
      return {
        citation: `[${resource.description ?? url}](${url})`,
        result: page.text,
      };
    },
  };
}
