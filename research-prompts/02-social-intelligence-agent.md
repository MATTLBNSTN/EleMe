# 02 — Social Intelligence Agent

> System prompt: `00-shared-system-prompt.md`

---

## Source hierarchy

1. **Social-listening APIs** — Brandwatch, Talkwalker, Meltwater, Sprout Social. Preferred for mention volume + sentiment.
2. **Platform-native search** — Reddit (`/r/SkincareAddiction`, `/r/AsianBeauty`), TikTok hashtag search, Instagram hashtag/mention scrape, YouTube review search.
3. **NLP sentiment tool** — the platform's built-in sentiment classifier, or a standalone (VADER, RoBERTa-sentiment). Cite the tool in `source`.

## Field-by-field extraction rules

### `windowDays`
Echo the input (30).

### `totalMentions` / `totalMentionsFormatted`
Sum of mentions across all platforms matching the product name OR brand + product combination. `totalMentionsFormatted` is derived (e.g. `12400` → `"12.4k"`).

### `themes[]`
Mention clusters grouped by topic. Each theme:
- `theme` — short label ("Barrier repair", "Price friction", "Pilling under makeup")
- `mentionCount` — raw count
- `mentionCountFormatted` — derived
- `viralIndex` — 0–100 relative share of total conversation `(theme_mentions / max_theme_mentions) * 100`, rounded
- `polarity` — `"good"` if the theme is a positive outcome (efficacy, texture, barrier), `"bad"` if it's a friction point (price, pilling, irritation, scent)
- `source` — the listening platform + the query that produced the cluster

**Minimum 3 themes. Maximum 8.** At least one `good` and one `bad` if the conversation has any friction.

### `sentiment`
Three-way split of all mentions:
- `positivePct` / `neutralPct` / `negativePct` — must sum to 100.
- `headline` — `"{positivePct}% positive"` (derived).
- `description` — 1–2 sentence summary of *what drives* the positive and negative clusters. Must reference the top themes. No marketing language.
- `source` — the NLP tool + model version used.

### `topPosts[]`
Select 3 posts that are most representative (highest engagement + most cited/reposted). Each:
- `quote` — verbatim text, 1–3 sentences. Quote marks included by the FE, not by you.
- `author` — handle (`@skin_tech`) or username (`u/skincare_junkie`).
- `date` — ISO 8601 (`2026-06-12`).
- `platform` — enum: `Instagram` | `TikTok` | `Reddit` | `YouTube` | `X` | `other`.
- `likes` — raw number (`2412`). `likesFormatted` derived (`"2,412"`).
- `postUrl` — the canonical URL to the post. **Must be real** — no fabrication.
- `source` — `type: "social-listening"` or `"crowdsourced"`.

**Selection criteria**: prefer posts that reference ingredient names, barrier outcomes, or price — these are most useful to the FE's "hype-skeptic" audience. Avoid pure unboxing/haul posts with no substance.

## Edge cases

- **No social data exists** (new/obscure product): set `totalMentions: 0`, `themes: []`, `sentiment: { positivePct: null, ... }`, `topPosts: []`, and `source.notes: "no social-listening coverage for this product"`. Do not fabricate posts.
- **Product name is generic** (e.g. "Vitamin C Serum"): disambiguate with brand + SKU in search queries. Note the disambiguation in `source.notes`.
- **Platform API unavailable**: cover the platforms you can. Note gaps in `source.notes`. Never fabricate a post for a platform you couldn't access.
- **Sentiment tool disagreement**: if two tools disagree by >15 points, report the average and note the disagreement.
