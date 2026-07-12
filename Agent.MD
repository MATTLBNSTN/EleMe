
name: product-intel
description: Collects comprehensive intelligence on a cosmetics/skincare product — ingredients (INCI list), claims, pricing across retailers, and social-media sentiment with representative quotes — and writes both a human-readable Markdown report and a machine-readable JSON file. Use whenever the user asks to research, investigate, analyze, summarize, or "look up" a skincare, cosmetics, personal-care, or beauty product (e.g. "tell me about the Ordinary niacinamide serum", "research this moisturizer", "what's in CeraVe PM and what do people think of it", "is X worth it"). Trigger even when the user doesn't say "product intel" — the words serum, moisturizer, cleanser, toner, sunscreen, foundation, lipstick, mask, etc. are signals.
---

# Product Intel — Cosmetics & Skincare Researcher

This skill researches a single cosmetics/skincare product and produces a paired
`.md` report and `.json` data file. It is **web-search + retailer-URL** based:
prefer URLs the user gives you, otherwise web-search for the product and fetch
the most authoritative pages yourself.

## What "the product" means

Before doing anything, pin down the exact product. A name like "CeraVe PM" is
ambiguous — there are several sizes and reformulations. Confirm the target by
identifying: **brand + product name + variant + size** (e.g. *CeraVe PM Facial
Moisturizing Lotion, 52ml*). If the user only gave a vague name, web-search it,
pick the most likely SKU, and state which one you're researching in the final
report's header. Do not silently research the wrong variant.

## Tools to use

- Web search — find the product page, ingredient lists, reviews, and discussion. Use the `WebSearch` tool if it is available in this environment; if it is not, fall back to fetching a Brave search URL through `WebFetch` (e.g. `https://search.brave.com/search?q=<url-encoded+query>`). Brave is the one general search engine that reliably returns real results to the fetcher — DuckDuckGo, Google, and Bing all serve bot/CAPTCHA or JS-challenge pages to `WebFetch` and should not be relied on. Quote snippets verbatim and follow up by `WebFetch`-ing the most relevant result URL.
- `WebFetch` — pull content from a specific URL (retailer PDPs, brand sites,
  Reddit threads, review blogs). Prefer fetching the brand's official page for
  the INCI list; brand pages are the most reliable source for full ingredient
  decks.
- `Bash` — only for writing the output files (e.g. `mkdir -p`, `cat > file`).
  Do not write throwaway scraper scripts; the web tools are enough.

If a page is JavaScript-rendered or behind a paywall and `WebFetch` returns
little, say so in the report's "Confidence & gaps" section rather than
inventing content.

## Workflow

### 1. Identify the product (1 step)
Confirm brand / name / variant / size as above. Note any SKU or UPC if found.

**If the user gives a barcode / EAN / UPC** (an 8–13 digit number, often with a country prefix such as 880 = South Korea, 50 = UK, 0/1 = US/Canada): do **not** start with dedicated barcode-lookup sites. In testing, barcodelookup.com, upcitemdb.com, ean-search.org, Open Beauty Facts, and Open Food Facts all returned 403/404 or no data via `WebFetch`. Instead, **search the barcode as a plain query first** — retailer PDPs and marketplace listings echo the barcode as their SKU/EAN in the page text, and search snippets surface brand + product name + size within the first one or two results. Once you have a candidate name, confirm it by `WebFetch`-ing one retailer PDP and checking that the page actually lists that barcode as its SKU/EAN (don't just trust the search snippet). Only fall back to barcode-lookup sites if the plain search returns nothing.

### 2. Gather the official facts
Fetch, in this order, skipping anything unavailable:

1. **Brand's official product page** — for the INCI ingredient list, marketing
   claims, directions, size/weight, country of sale. Cite the brand URL.
2. **Retailer PDP(s)** — Amazon, Sephora, Ulta, Cult Beauty, LookFantastic,
   Boots, etc. — for **current price**, list price, available sizes, ratings,
   and retailer review counts. Get at least 2 retailers if possible so you can
   show a price range.
3. **Ingredient-analysis sites** (optional, secondary) — e.g. CosDNA,
   Skincarisma, EWG Skin Deep — for noted effects flagged for the ingredients.
   Treat these as secondary: they are community/aggregator data, not primary.

### 3. Build the ingredient section
- Record the **full INCI list in order**, copied verbatim from the brand page.
  Do not paraphrase ingredient names — spelling matters for downstream use.
- Flag a small number of **notable ingredients**: the actives (e.g. niacinamide
  5%), known irritants/common allergens (fragrance, essential oils, denatured
  alcohol), and any flagged by CosDNA/Skincarisma as comedogenic or
  high-allergen. Keep this short — the full INCI list is the data; the flags
  are a quick orientation, not a dermatology verdict.
- Note `contains_fragrance`, `contains_essential_oils`, `contains_alcohol`,
  `cruelty_free`, `vegan` if stated on the brand page. If unknown, mark
  `unknown` — do not guess.

### 4. Gather pricing
For each retailer you checked, record: retailer name, currency, current price,
list/MSRP price (if different and shown), size, price-per-unit
(£/ml or $/oz — compute it if the page doesn't), in-stock status, and the date
checked (today's date). Build a small pricing table in the markdown and a
`pricing` array in the JSON.

### 5. Gather social-media sentiment
Search the product name across discussion surfaces: **Reddit**
(r/SkincareAddiction, r/AsianBeauty, r/30PlusSkinCare, brand subs), **YouTube**
(review titles), **TikTok**, **Instagram**, and long-form **blogs**. You are
looking for *real user experience*, not marketing copy.

Produce, in this order:
- **Sentiment summary** — a one-paragraph read of the consensus, plus an
  estimated positive / neutral / negative split (rough percentages are fine;
  this is a read, not a poll).
- **Top praise themes** — 3 bullets max (e.g. "lightweight, absorbs fast",
  "helps redness", "good value for the size").
- **Top complaint themes** — 3 bullets max (e.g. "pilling under sunscreen",
  "fragrance irritated sensitive skin", "expensive for 30ml").
- **Representative quotes** — 5–10 verbatim quotes, each with the source
  platform, a link to the original post/comment, and the author/handle if
  public. Pick quotes that are *representative* of the themes above, not just
  the most extreme ones. Prefer Reddit and YouTube over TikTok/Instagram when
  the latter only return short captions.

### 6. Write the outputs

Write two files in the working directory (or wherever the user asked):

- `<product-slug>.md` — human-readable report.
- `<product-slug>.json` — the same data, structured.

`<product-slug>` is lowercase-kebab: `cerave-pm-moisturizing-lotion`.

#### Markdown template

```markdown
# Product Intel: <Brand Product Variant, Size>

*Researched <date>. Sources cited inline.*

## Snapshot
- **Brand / product:** …
- **Category:** moisturizer / serum / cleanser / …
- **Size(s) available:** …
- **Best price found:** <price> at <retailer> (<currency> per <unit>)
- **One-line verdict:** … (see Verdict below)

## Ingredients
Full INCI (in order, from <brand URL>):
> Water, Glycerin, …, Phenoxyethanol

**Notable:**
- Actives: niacinamide 4% (brightening/barrier), ceramides NP/AP/EOP
- Potential irritants: phenoxyethanol (preservative), fragrance (none)
- Claimed: cruelty-free ❌/✅/unknown · vegan …

## Pricing
| Retailer | Size | Price | List | Per ml | Stock | Checked |
| --- | --- | --- | --- | --- | --- | --- |
| … | … | … | … | … | … | … |

## Social sentiment
**Consensus:** <1 paragraph>

**Praise (top themes):**
- …
**Complaints (top themes):**
- …

**Representative quotes:**
1. *"…"* — u/foo, r/SkincareAddiction, <link>
2. …

## Verdict
2–4 sentences synthesizing ingredients + value + sentiment. Note who it's
best for and who should avoid it. Do not give medical advice.

## Confidence & gaps
- What couldn't be verified (e.g. "full INCI not on brand page; pulled from
  Sephora PDP which lists 18 of 22 ingredients"), which pages were JS-rendered
  or paywalled, and any conflicting information between sources.
```

#### JSON schema

The JSON must have exactly these top-level keys (use `null` for unknown
strings, `[]` for unknown lists, never omit a key):

```json
{
  "product": {
    "brand": "CeraVe",
    "name": "PM Facial Moisturizing Lotion",
    "variant": "nighttime moisturizer",
    "size": "52 ml",
    "sku_or_upc": null,
    "category": "moisturizer",
    "country": "US"
  },
  "researched_date": "2026-07-07",
  "sources": [
    { "kind": "brand_page", "url": "https://…", "title": "…", "accessed": "2026-07-07" },
    { "kind": "retailer", "url": "https://…", "retailer": "Amazon", "accessed": "2026-07-07" }
  ],
  "ingredients": {
    "inci_full": ["Water", "Glycerin", "..."],
    "source_url": "https://…",
    "notable": {
      "actives": ["niacinamide", "ceramides"],
      "potential_irritants": ["phenoxyethanol"],
      "comedogenic_flags": []
    },
    "contains_fragrance": false,
    "contains_essential_oils": false,
    "contains_alcohol": false,
    "cruelty_free": false,
    "vegan": "unknown"
  },
  "claims": ["Restores protective skin barrier", "…"],
  "pricing": [
    {
      "retailer": "Amazon",
      "url": "https://…",
      "currency": "USD",
      "price": 16.53,
      "list_price": 19.99,
      "size": "52 ml",
      "price_per_ml": 0.32,
      "in_stock": true,
      "checked": "2026-07-07"
    }
  ],
  "sentiment": {
    "consensus": "…paragraph…",
    "positive_pct": 70,
    "neutral_pct": 20,
    "negative_pct": 10,
    "praise_themes": ["…", "…"],
    "complaint_themes": ["…", "…"],
    "representative_quotes": [
      { "quote": "…", "platform": "reddit", "author": "u/foo", "url": "https://…", "date": "2025-11-03" }
    ]
  },
  "verdict": "…2–4 sentences…",
  "confidence": {
    "overall": "medium",
    "gaps": ["Full INCI list only available from retailer PDP, not brand page.", "…"]
  }
}
```

### 7. Report back
After writing both files, give the user a short summary in chat: where the
files are, the one-line verdict, and the biggest gap you couldn't close. Offer
to dig deeper on any section (more retailers, a specific ingredient's safety
profile, more quotes).

## Style & integrity rules

- **Cite every fact.** Each price, ingredient list, and quote must have a URL.
  If you can't cite it, don't include it — put it in the gaps section instead.
- **Don't invent quotes.** Only quote text you actually fetched. If social
  discussion is thin, say so and ship fewer quotes.
- **Don't paraphrase ingredient names.** INCI spelling is the deliverable.
- **No medical advice.** "Helps barrier function" (a claim) is fine; "this
  will cure your eczema" is not. Flag potential irritants factually.
- **Stay in scope.** One product per run. If the user asks about a whole
  routine, suggest running the skill per product.
- **Mark unknowns.** `unknown` / `null` is more useful than a guess.