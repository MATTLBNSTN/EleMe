// Derive initial research objectives from a product identifier.
// Based on the Agent.MD product-intel workflow, which defines the research
// steps: identify the product, gather ingredients, gather pricing, gather
// sentiment. Each objective starts with expertise 0.

import type { Objective } from "@/lib/agent/schema";
import type { IdentifierType } from "@/lib/products";

export function deriveObjectives(identifier: string, type: IdentifierType): Objective[] {
  let identifyTopic: string;

  if (type === "barcode") {
    identifyTopic = `Identify the product associated with barcode ${identifier} — find brand, name, variant, size, and SKU/UPC`;
  } else if (type === "url") {
    identifyTopic = `Confirm the product at ${identifier} — identify brand, name, variant, size, and SKU/UPC`;
  } else {
    identifyTopic = `Identify the exact product: brand, name, variant, size, and any SKU/UPC for: ${identifier}`;
  }

  return [
    { topic: identifyTopic, expertise: 0 },
    {
      topic: "Gather the full INCI ingredient list from the brand's official product page",
      expertise: 0,
    },
    {
      topic:
        "Gather current pricing from at least 2 retailers (Amazon, Sephora, Ulta, Boots, LookFantastic, etc.)",
      expertise: 0,
    },
    {
      topic:
        "Gather social-media sentiment and representative user quotes from Reddit, YouTube, and blogs",
      expertise: 0,
    },
  ];
}
