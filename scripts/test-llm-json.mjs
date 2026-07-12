// M1 prototyping test — validates the LLM returns parseable JSON for Plan
// and Evaluate prompts. Run from the repo root:
//   node scripts/test-llm-json.mjs

import { readFileSync } from 'fs';

// Parse .env.local manually (the project doesn't depend on dotenv)
const envText = readFileSync('.env.local', 'utf8');
for (const line of envText.split('\n')) {
  const m = line.match(/^([A-Z_]+)=(.*)$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
}

const BASE_URL = process.env.OPENROUTER_BASE_URL ?? 'https://openrouter.ai/api/v1';
const MODEL = process.env.OPENROUTER_MODEL ?? 'z-ai/glm-5';
const API_KEY = process.env.OPENROUTER_API_KEY;

if (!API_KEY) {
  console.error('OPENROUTER_API_KEY not set in .env.local');
  process.exit(1);
}

async function chat(system, user, temperature = 0.3) {
  const res = await fetch(`${BASE_URL}/chat/completions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${API_KEY}`,
      'Content-Type': 'application/json',
      'HTTP-Referer': 'http://localhost:3000',
      'X-Title': 'TheLook-AgentTest',
    },
    body: JSON.stringify({
      model: MODEL,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
      temperature,
    }),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`OpenRouter ${res.status}: ${text.slice(0, 300)}`);
  }
  const data = await res.json();
  const msg = data.choices?.[0]?.message;
  const content = msg?.content ?? msg?.reasoning ?? msg?.reasoning_details?.[0]?.text;
  if (!content) throw new Error('No message content');
  return content;
}

function extractJson(content) {
  try { return JSON.parse(content); } catch {}
  // Try array first, then object
  const arrMatch = content.match(/\[[\s\S]*\]/);
  if (arrMatch) { try { return JSON.parse(arrMatch[0]); } catch {} }
  const objMatch = content.match(/\{[\s\S]*\}/);
  if (objMatch) { try { return JSON.parse(objMatch[0]); } catch {} }
  throw new Error('Could not parse JSON');
}

const planSystem = `You are a Product Research Assistant specializing in cosmetics and skincare.
Your job is to create a plan to utilize tools to become expert in the primary goals
under OBJECTIVES and the secondary goals under GENERATED_OBJECTIVES.
Take into account the limitation of all the tools available to you.

## USER OBJECTIVES:
1. Identify the exact product: brand, name, variant, size, and any SKU/UPC for: CeraVe PM Facial Moisturizing Lotion (expertise: 0)
2. Gather the full INCI ingredient list from the brand's official product page (expertise: 0)
3. Gather current pricing from at least 2 retailers (Amazon, Sephora, Ulta, Boots, etc.) (expertise: 0)
4. Gather social-media sentiment and representative user quotes from Reddit, YouTube, and blogs (expertise: 0)

## GENERATED OBJECTIVES:
- None

## REMARK:

You should ONLY respond in the JSON format as described below
## RESPONSE FORMAT:
[{"tool":"ToolName","args":"tool arguments","reasoning":"why you choose this tool"},"... use up to 3 tools"]`;

const planUser = `## PREVIOUS FINDINGS:
\`\`\`
Nothing
\`\`\`

## RESOURCE POOL
- No resources available

## AVAILABLE TOOLS:
1. BraveSearchAnswer - Useful for when you need an answer to a QUESTION on current events over the internet using Brave Search.
  usage: {"name":"BraveSearchAnswer","args":{"query":{"title":"QUESTION","type":"string","description":"A well formed question."}}}
2. BraveSearchLinks - Useful for when you need more links to websites that point to information about a TOPIC over the internet using Brave Search.
  usage: {"name":"BraveSearchLinks","args":{"query":{"title":"TOPIC","type":"string","description":"Any topic you want to find relevant links for."},"limit":{"title":"NUMBER","type":"number","description":"Amount of links you want."}}}
3. VisitWeb - Useful for when you need to visit a website in the RESOURCE POOL and extract information from it.
  usage: {"name":"VisitWeb","args":{"url":{"title":"URL","type":"string","description":"A url in the RESOURCE POOL."}}}

# YOUR TASK:
Consider PREVIOUS FINDINGS and derive a plan to use up to 3 tools to become expert.
Only use tools and links specified above. Do NOT use tools to visit unknown links.
Prioritize visiting links under RESOURCE POOL over searching the internet
unless the existing resources are not enough to answer your research questions.

Respond using ONLY the format specified above:`;

const evalSystem = `You are a Product Research Assistant specializing in cosmetics and skincare.
Your job is to evaluate YOUR FINDING become expert in the primary goals
under OBJECTIVES and the secondary goals under GENERATED_OBJECTIVES.

## USER OBJECTIVES:
1. Identify the exact product: brand, name, variant, size, and any SKU/UPC for: CeraVe PM Facial Moisturizing Lotion (expertise: 0.2)
2. Gather the full INCI ingredient list from the brand's official product page (expertise: 0.1)
3. Gather current pricing from at least 2 retailers (expertise: 0)
4. Gather social-media sentiment and representative user quotes (expertise: 0)

## GENERATED OBJECTIVES:
- None

## REMARK:

You should ONLY respond in the JSON format as described below
## RESPONSE FORMAT:
{"updated_findings":{"generated_objectives":[{"topic":"additional objective","expertise":0.5}],"remark":"a note to the next iteration"},"updated_objectives":[{"topic":"same as user objectives","expertise":0.3}]}`;

const evalUser = `You just finished a research iteration and formulated a FINDING below.
## YOUR FINDINGS:
\`\`\`
# CeraVe PM Facial Moisturizing Lotion

## Overview
CeraVe PM is a nighttime moisturizer...
\`\`\`

# YOUR TASK:
Give a thorough evaluation of your work and plan to become a better expert.
Respond using ONLY the format specified above:`;

let planOk = 0;
let evalOk = 0;

for (let i = 0; i < 3; i++) {
  try {
    const planContent = await chat(planSystem, planUser, 0.3);
    const planJson = extractJson(planContent);
    if (Array.isArray(planJson) && planJson.length > 0 && planJson[0].tool) {
      planOk++;
      console.log(`Plan attempt ${i+1}: OK (${planJson.length} tasks) — tools: ${planJson.map(t => t.tool).join(', ')}`);
    } else {
      console.log(`Plan attempt ${i+1}: parsed but wrong shape: ${JSON.stringify(planJson).slice(0, 100)}`);
    }
  } catch (e) {
    console.log(`Plan attempt ${i+1}: FAILED — ${e.message}`);
  }

  try {
    const evalContent = await chat(evalSystem, evalUser, 0.3);
    const evalJson = extractJson(evalContent);
    if (evalJson.updated_objectives && evalJson.updated_findings) {
      evalOk++;
      console.log(`Evaluate attempt ${i+1}: OK (${evalJson.updated_objectives.length} objectives, remark: "${evalJson.updated_findings.remark?.slice(0, 60)}")`);
    } else {
      console.log(`Evaluate attempt ${i+1}: parsed but wrong shape: ${JSON.stringify(evalJson).slice(0, 100)}`);
    }
  } catch (e) {
    console.log(`Evaluate attempt ${i+1}: FAILED — ${e.message}`);
  }
}

console.log(`\nResults: Plan ${planOk}/3, Evaluate ${evalOk}/3`);
if (planOk >= 2 && evalOk >= 2) {
  console.log('PASS — LLM returns parseable JSON for both prompts');
  process.exit(0);
} else {
  console.log('FAIL — LLM JSON parsing needs adjustment');
  process.exit(1);
}
