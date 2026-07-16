// Brave Search + page fetch helpers. The LLM can't browse, so we gather
// authoritative page text server-side and hand it to the model as context.

const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";

export interface BraveResult {
  title: string;
  url: string;
  description: string;
}

/** A fetched page: text for the LLM plus a product image URL (og:image). */
export interface FetchedPage {
  url: string;
  title: string;
  text: string;
  image: string | null;
}

/**
 * Query the Brave Web Search API. Returns up to `count` results.
 * Returns [] if no key is configured (the lookup will surface a friendly error).
 */
export async function braveSearch(
  query: string,
  count = 8,
): Promise<BraveResult[]> {
  const key = process.env.BRAVE_SEARCH_API_KEY;
  if (!key) return [];
  const url = new URL("https://api.search.brave.com/res/v1/web/search");
  url.searchParams.set("q", query);
  url.searchParams.set("count", String(count));
  url.searchParams.set("country", "all");

  const res = await fetch(url, {
    headers: {
      Accept: "application/json",
      "X-Subscription-Token": key,
    },
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) return [];
  const data = (await res.json()) as {
    web?: { results?: Array<{ title?: string; url?: string; description?: string }> };
  };
  return (data.web?.results ?? [])
    .filter((r) => r.url)
    .map((r) => ({
      title: r.title ?? "",
      url: r.url as string,
      description: r.description ?? "",
    }));
}

/**
 * Fetch a URL and extract visible text (tags stripped, whitespace collapsed)
 * plus the page's og:image / twitter:image (the most reliable source of a
 * real product photo — retailer and brand pages always set one). Caps text at
 * ~maxChars to keep the LLM context bounded.
 *
 * If a `cache` Map is passed, checks it before fetching and stores the result
 * after. This lets multiple agents in the same pipeline run share fetched
 * pages (e.g. bootstrap and pricing both fetch the same retailer page).
 * A `null` entry in the cache means "already tried, page unavailable" —
 * avoids re-fetching a page that returned null (404, timeout, etc.).
 */
export async function fetchPageText(
  url: string,
  maxChars = 4000,
  cache?: Map<string, FetchedPage | null>,
): Promise<FetchedPage | null> {
  if (cache) {
    const cached = cache.get(url);
    if (cached !== undefined) return cached;
  }
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": BROWSER_UA, Accept: "text/html,*/*" },
      redirect: "follow",
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) {
      if (cache) cache.set(url, null);
      return null;
    }
    const html = await res.text();
    const title = extractTitle(html);
    const text = stripTags(html).slice(0, maxChars);
    const image = resolveUrl(extractImage(html), url);
    const page: FetchedPage = { url, title, text, image };
    if (cache) cache.set(url, page);
    return page;
  } catch {
    if (cache) cache.set(url, null);
    return null;
  }
}

/** Resolve a possibly-relative URL against the page it came from. */
function resolveUrl(href: string | null, base: string): string | null {
  if (!href) return null;
  try {
    return new URL(href, base).href;
  } catch {
    return null;
  }
}

/**
 * Pull a representative image URL out of the page's <meta> tags. Checks
 * og:image (and og:image:url) then twitter:image / twitter:image:src, in
 * both attribute orders, since sites emit them inconsistently.
 */
function extractImage(html: string): string | null {
  const patterns: RegExp[] = [
    /<meta[^>]+property=["']og:image(?::url)?["'][^>]+content=["']([^"']+)["']/i,
    /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image(?::url)?["']/i,
    /<meta[^>]+name=["']og:image(?::url)?["'][^>]+content=["']([^"']+)["']/i,
    /<meta[^>]+content=["']([^"']+)["'][^>]+name=["']og:image(?::url)?["']/i,
    /<meta[^>]+name=["']twitter:image(?:src)?["'][^>]+content=["']([^"']+)["']/i,
    /<meta[^>]+content=["']([^"']+)["'][^>]+name=["']twitter:image(?:src)?["']/i,
  ];
  for (const re of patterns) {
    const m = html.match(re);
    if (m?.[1]) return m[1].trim();
  }
  return null;
}

function extractTitle(html: string): string {
  const m = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  return m ? m[1].trim().slice(0, 200) : "";
}

/** Naive HTML→text: drop scripts/styles/tags, decode entities, collapse whitespace. */
export function stripTags(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/\s+/g, " ")
    .trim();
}
