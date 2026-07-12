import { braveSearch, fetchPageText, type BraveResult, type FetchedPage } from "@/lib/brave";
import { chat } from "@/lib/openrouter";
import type { ProductReport } from "@/lib/types";

export const SYSTEM_PROMPT = `You are "Product Intel", a meticulous cosmetics and skincare product researcher.

You are given: (a) a product identifier (a brand/product name, a URL, or a barcode/EAN/UPC), and (b) text fetched from web pages about that product (brand pages, retailer product pages, review blogs, forums). Your job is to synthesize a single JSON report from that fetched context.

STRICT INTEGRITY RULES:
- Use ONLY information present in the provided fetched text. Do not invent ingredients, prices, quotes, or claims.
- Cite the URL each fact came from in the "sources" array.
- If something is not in the context, mark it unknown: null for unknown strings/numbers, [] for unknown lists, the literal "unknown" for the boolean-ish flags. Never omit a key.
- Do not paraphrase ingredient names in inci_full — copy them verbatim from the context when available.
- Do not give medical advice. "Helps barrier function" (a claim) is fine; "cures eczema" is not.
- Representative quotes must be verbatim text that appears in the context, each with the platform/url it came from. If no real user quotes are present, return an empty array — do not fabricate.
- Produce one product per run.

OUTPUT: respond with ONLY a JSON object (no markdown fences, no prose) matching exactly this schema:

{
  "product": { "brand": null, "name": null, "variant": null, "size": null, "sku_or_upc": null, "category": null, "country": null },
  "researched_date": "<YYYY-MM-DD>",
  "sources": [ { "kind": "brand_page|retailer|review|forum|other", "url": "...", "title": null, "retailer": null, "accessed": "<YYYY-MM-DD>" } ],
  "ingredients": {
    "inci_full": [],
    "source_url": null,
    "notable": { "actives": [], "potential_irritants": [], "comedogenic_flags": [] },
    "contains_fragrance": false, "contains_essential_oils": false, "contains_alcohol": false,
    "cruelty_free": false, "vegan": "unknown"
  },
  "claims": [],
  "pricing": [ { "retailer": "...", "url": "...", "currency": "USD", "price": 0, "list_price": null, "size": null, "price_per_ml": null, "in_stock": null, "checked": "<YYYY-MM-DD>" } ],
  "sentiment": {
    "consensus": "",
    "positive_pct": 0, "neutral_pct": 0, "negative_pct": 0,
    "praise_themes": [], "complaint_themes": [],
    "representative_quotes": [ { "quote": "...", "platform": "reddit|youtube|instagram|tiktok|blog|other", "author": null, "url": null, "date": null } ]
  },
  "verdict": "2-4 sentences synthesizing ingredients + value + sentiment. Who it's best for and who should avoid it.",
  "confidence": { "overall": "low|medium|high", "gaps": [] }
}

The boolean-ish flags contains_fragrance / contains_essential_oils / contains_alcohol / cruelty_free may be true, false, or "unknown". vegan may be true, false, or "unknown".`;

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

/** Build the Brave search query from the identifier. */
function buildQuery(identifier: string, type: "barcode" | "name" | "url"): string {
  if (type === "barcode") return identifier;
  if (type === "url") return identifier; // refined below after first fetch
  return identifier;
}

/** Pick the most authoritative fetched pages to feed the model. */
function pickContextPages(
  results: BraveResult[],
  fetched: FetchedPage[],
  seeded: FetchedPage[],
  max = 6,
): FetchedPage[] {
  const all = [...seeded, ...fetched];
  // Prefer brand pages and big retailers, then others.
  const priority = /(sephora|ulta|boots|lookfantastic|cultbeauty|amazon|walmart|target|cerave|theordinary|paulaschoice|influenster|reddit|cosdna|skincarisma|ewg)/i;
  const seen = new Set<string>();
  const deduped = all.filter((p) => {
    if (seen.has(p.url)) return false;
    seen.add(p.url);
    return p.text.length > 0;
  });
  const ranked = [...deduped].sort((a, b) => {
    const ap = priority.test(a.url) ? 0 : 1;
    const bp = priority.test(b.url) ? 0 : 1;
    return ap - bp;
  });
  return ranked.slice(0, max);
}

/**
 * Choose a product image. og:image from a brand/retailer product page is the
 * most reliable real photo; prefer priority retailers, then the seeded URL
 * (when the user pasted a direct product link), then any page that exposed one.
 */
function pickProductImage(
  seeded: FetchedPage[],
  fetched: FetchedPage[],
): string | null {
  const priority = /(sephora|ulta|boots|lookfantastic|cultbeauty|amazon|walmart|target|cerave|theordinary|paulaschoice)/i;
  const all = [...seeded, ...fetched];
  const withImg = all.filter((p) => p.image);
  if (withImg.length === 0) return null;
  return (
    withImg.find((p) => priority.test(p.url))?.image ??
    seeded.find((p) => p.image)?.image ??
    withImg[0].image
  );
}

export function slugifyReport(report: ProductReport, fallbackIdentifier: string): string {
  const { brand, name, variant, size } = report.product;
  const parts = [brand, name, variant, size]
    .filter((x): x is string => typeof x === "string" && x.trim().length > 0)
    .map((x) => x.trim());
  const base = parts.length ? parts.join(" ") : fallbackIdentifier;
  return base
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

export interface ProductIntelResult {
  report: ProductReport;
  slug: string;
  contextUrls: string[];
  imageUrl: string | null;
}

/**
 * Research a product: search the web, fetch the most authoritative pages,
 * and ask the OpenRouter model to synthesize the structured JSON report.
 */
export async function runProductIntel(
  identifier: string,
  type: "barcode" | "name" | "url",
): Promise<ProductIntelResult> {
  // 1. Seed context: if the user gave a URL, fetch it directly.
  const seeded: FetchedPage[] = [];
  let query = buildQuery(identifier, type);
  if (type === "url") {
    const page = await fetchPageText(identifier);
    if (page) {
      seeded.push(page);
      if (page.title) query = `${page.title} skincare ingredients`;
    }
  } else if (type === "barcode") {
    // Barcodes research best when also searching brand+name once known, but we
    // only have the code, so search the code plainly (retailer pages echo it).
    query = identifier;
  }

  // 2. Brave search.
  const results = type === "barcode"
    ? await braveSearch(identifier, 8)
    : await braveSearch(query, 8);

  // 3. Fetch the top result pages.
  const fetchedRaw = await Promise.all(
    results.slice(0, 6).map((r) => fetchPageText(r.url)),
  );
  const fetched = fetchedRaw.filter((p): p is FetchedPage => p !== null);

  // 4. Build context bundle + pick a product image from the fetched pages.
  const contextPages = pickContextPages(results, fetched, seeded);
  if (contextPages.length === 0) {
    throw new Error(
      "Could not fetch any usable product pages. Try a more specific name or a direct product URL.",
    );
  }
  const imageUrl = pickProductImage(seeded, fetched);

  const contextBlock = contextPages
    .map((p, i) => `--- SOURCE ${i + 1}: ${p.url} ---\nTitle: ${p.title}\n${p.text}`)
    .join("\n\n");

  const userMessage = `Product identifier: ${identifier} (type: ${type})
Today: ${today()}

Below is fetched text from web pages about this product. Synthesize the JSON report from this context only.

${contextBlock}

Return ONLY the JSON object.`;

  // 5. Call the LLM.
  const content = await chat({
    system: SYSTEM_PROMPT,
    user: userMessage,
    json: true,
  });

  // 6. Parse + validate.
  let report: ProductReport;
  try {
    report = JSON.parse(content) as ProductReport;
  } catch {
    // Some models wrap JSON in prose despite response_format; try to extract.
    const m = content.match(/\{[\s\S]*\}/);
    if (!m) throw new Error("LLM did not return valid JSON.");
    report = JSON.parse(m[0]) as ProductReport;
  }
  report.researched_date = report.researched_date || today();

  const slug = slugifyReport(report, identifier);
  return { report, slug, contextUrls: contextPages.map((p) => p.url), imageUrl };
}
