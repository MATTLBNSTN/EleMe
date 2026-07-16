# 05 — Pricing Agent

> System prompt: `00-shared-system-prompt.md`

---

## Source hierarchy

1. **Retailer sites** (direct scrape) — Cult Beauty, Space NK, Sephora UK, LookFantastic, Boots, Feelunique, Harrods. Use the brand's known retail partners.
2. **Brand DTC site** — the brand's own e-commerce page for the product.
3. **Price-comparison aggregators** — Idealo, PriceSpy, Google Shopping. Use as a fallback to discover retailers you missed.

All prices must be live at `retrievedAt`. Do not use cached or historical prices without noting them as stale.

## Field-by-field extraction rules

### `averageRetail`
Mean of all non-DTC retailer prices. If only DTC is available, `averageRetail` = DTC price and `source.notes: "no third-party retailers found; average equals DTC"`.

### `bestPrice` / `bestRetailer`
The lowest price across all retailers including DTC. `bestRetailer` is the retailer name. `inStock` must be true for the price to qualify as best — a lower out-of-stock price does not count.

### `retailers[]`
One entry per retailer found. Each:
- `retailer` — canonical name ("Cult Beauty")
- `price` — `Money` with raw `amount`, `currency`, derived `formatted`
- `url` — deep link to the exact product page on that retailer
- `isBest` — `true` if this is the best price
- `inStock` — `true` / `false` / `null` (null if couldn't determine)
- `source` — `type: "retailer"`, `title: "{retailer} product page"`, `url` is the retailer page

### `Money` formatting
- `amount`: raw numeric (`72`)
- `currency`: ISO 4217 (`"GBP"`)
- `formatted`: derived (`"£72"` for GBP, `$54"` for USD). If the agent can't determine the currency symbol, use the ISO code (`"GBP 72"`).

## Edge cases

- **Different sizes on same page**: filter to the SKU size (30 ml). If a retailer only stocks 50 ml, note it: `source.notes: "retailer stocks 50ml only; price is for 50ml"` and do not include in `averageRetail` calculation.
- **Sale/promo pricing**: use the current sale price as `price.amount`. Note the promo in `source.notes: "on sale from £80; sale price £62"`. Do not use the strikethrough original price.
- **Currency mismatch**: if retailers are in different currencies, convert to the product's primary market currency at the current FX rate. Note the conversion.
- **Geo-restricted retailer**: if a retailer page blocks the agent, set `inStock: null`, `price: null`, `source.notes: "retailer page inaccessible from agent location"`.
