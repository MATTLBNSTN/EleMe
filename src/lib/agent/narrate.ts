// Narrate step — takes all research results, chunks them by size, and
// incrementally builds a markdown report with footnote citations across
// chunks. Ports blockagi/chains/narrate.py NarrateChain._call.

import { chatWithRetry } from "@/lib/agent/llm";
import { formatObjectives, toJsonStr } from "@/lib/agent/utils";
import type { Objective, Findings, ResearchResult, Narrative } from "@/lib/agent/schema";

interface NarrateOpts {
  agentRole: string;
  objectives: Objective[];
  findings: Findings;
  researchResults: ResearchResult[];
  onLog?: (message: string) => void;
}

const MAX_CHUNK_SIZE = 20000;

export async function narrateStep(opts: NarrateOpts): Promise<{ narrative: Narrative }> {
  const { agentRole, objectives, findings, researchResults, onLog } = opts;

  // Sort research results by size (smaller first) — same as BlockAGI
  const sortedResults = [...researchResults].sort(
    (a, b) => toJsonStr(a).length - toJsonStr(b).length,
  );

  // Pack into chunks of at most MAX_CHUNK_SIZE characters
  const chunks: ResearchResult[][] = [];
  let currentChunk: ResearchResult[] = [];
  let currentSize = 0;

  for (const result of sortedResults) {
    const resultSize = toJsonStr(result).length;
    if (currentChunk.length > 0 && currentSize + resultSize > MAX_CHUNK_SIZE) {
      chunks.push(currentChunk);
      currentChunk = [result];
      currentSize = resultSize;
    } else {
      currentChunk.push(result);
      currentSize += resultSize;
    }
  }
  if (currentChunk.length > 0) chunks.push(currentChunk);

  onLog?.(
    `Applying ${researchResults.length} results splitting into ${chunks.length} chunks`,
  );

  // Call each chunk and pass the narrative to the next chunk
  let currentNarrative = findings.narrative;
  for (let i = 0; i < chunks.length; i++) {
    onLog?.(`Narrating chunk ${i + 1}/${chunks.length}`);
    currentNarrative = await callChunk({
      agentRole,
      objectives,
      findings: {
        narrative: currentNarrative,
        remark: findings.remark,
        generatedObjectives: findings.generatedObjectives,
      },
      researchResults: chunks[i],
    });
  }

  return { narrative: { markdown: currentNarrative } };
}

interface ChunkOpts {
  agentRole: string;
  objectives: Objective[];
  findings: Findings;
  researchResults: ResearchResult[];
}

async function callChunk(opts: ChunkOpts): Promise<string> {
  const { agentRole, objectives, findings, researchResults } = opts;

  const systemPrompt = `You are ${agentRole}. ` +
    "Your job is to write a comprehensive report to fulfill the primary goals " +
    "under OBJECTIVES and the secondary goals under GENERATED_OBJECTIVES.\n\n" +
    "## USER OBJECTIVES:\n" +
    `${formatObjectives(objectives)}\n\n` +
    "## GENERATED OBJECTIVES:\n" +
    `${formatObjectives(findings.generatedObjectives)}\n\n` +
    "## REMARK:\n" +
    `${findings.remark || "(none)"}\n\n` +
    "## PREVIOUS FINDINGS:\n" +
    "```\n" +
    `${findings.narrative}\n` +
    "```\n\n" +
    "You should ONLY respond in the JSON format as described below\n" +
    "## RESPONSE FORMAT:\n" +
    "- Markdown document with up to 8 sections, each with up to 350 words.\n" +
    "- The content should be concise and easy to digest. Avoid repeating yourself.\n" +
    "- First section is ALWAYS about what you learned from the research results " +
    "and how you plan to rewrite the report.\n" +
    "- Start the markdown with a H1 heading with emoji (e.g. `# ⛳️ Title`).\n" +
    "- Start each section with a H2 heading with emoji (e.g. `## 🤖 Section Title`).\n" +
    "- Use appropriate emoji for each section's content.\n" +
    "- Use bullet points when appropriate to make the document easy to digest.\n" +
    "- Use footnote for citations (e.g. `[^1^]` for referring to link [1]).\n" +
    "- Add footnotes at the end of markdown document " +
    "(e.g `[^1^]: [<description>](<link>)` for describing link [1]). Note the colon (:) sign.\n\n" +
    "## EXAMPLE RESPONSE:\n" +
    "```\n" +
    "> Plan: based on the results, I will revise ... I will add ... I will remove ...\n" +
    "Finally I will add all the references at the end.\n" +
    "# 🤔 What is BlockAGI\n" +
    "## 🌈 Automated AI Agent\n" +
    "BlockAGI is an open-source research agent built with Python3, " +
    "utilizing the capabilities of LangChain and OpenAI [^1^]. ...\n" +
    "## 📚 Capabilities of BlockAGI\n" +
    "Users can interact with BlockAGI through self-hosting the software [^2^].\n\n" +
    "[^1^]: [BlockAGI Github](https://github.com/blockpipe/blockagi)\n" +
    '[^2^]: Research Result: WebSearch "BlockAGI"\n' +
    "```";

  const userPrompt = "You just finished a research iteration. Here are the raw results:\n\n" +
    "## RESEARCH RESULTS:\n" +
    `${toJsonStr(researchResults)}\n\n` +
    "## YOUR TASK:\n" +
    "Write a report on the USER OBJECTIVES by iterating over the PREVIOUS FINDINGS " +
    "and adding new information from RESEARCH RESULTS. Use ALL the facts and citation in the PREVIOUS FINDINGS. " +
    "All new facts must be supported by references to RESEARCH RESULTS.\n\n" +
    "Important notes:\n" +
    "- Always write plan first. The plan should focus on new information you received, " +
    "and what would you like to revise. Keep it concise and avoid using bullet points. Then write the report.\n" +
    "- Preserve all the footnote references. Make sure every mention of `[^<number>]` has a link in the footnote.\n" +
    "- Make sure the number of footnote references is greater or equal to PREVIOUS FINDINGS footnotes.\n" +
    `- Avoid mentioning how ${agentRole} works.\n` +
    "- Avoid mentioning tools used in the writing. If result is not helpful then exclude it.\n" +
    "- Avoid mentioning `## PREVIOUS FINDINGS` section in the markdown. Return new content only.\n" +
    "Respond using ONLY the markdown format specified above:";

  return await chatWithRetry({ system: systemPrompt, user: userPrompt, temperature: 0.7 });
}
