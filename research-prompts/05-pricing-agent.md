# 05 — Pricing Agent

> System prompt: `00-shared-system-prompt.md`
> Target interface: `PricingBlock` (single object)

---

## Input you receive

```
{
  "product": { "name": "Lumenis Peptide Barrier Serum", "brand": "LUMENIS", "sku": "LUM-PBS-30", "size": "30 ml" }
}
```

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

## Output

```json
{
  "averageRetail": { "amount": 70, "currency": "GBP", "formatted": "£70" },
  "bestPrice": { "amount": 62, "currency": "GBP", "formatted": "£62" },
  "bestRetailer": "Brand DTC",
  "retailers": [
    {
      "retailer": "Cult Beauty",
      "price": { "amount": 72, "currency": "GBP", "formatted": "£72" },
      "url": "https://www.cultbeauty.co.uk/lumenis-peptide-barrier-serum-30ml",
      "isBest": false,
      "inStock": true,
      "source": {
        "id": "cult-beauty-lum-pbs-30",
        "type": "retailer",
        "title": "Cult Beauty product page",
        "url": "https://www.cultbeauty.co.uk/lumenis-peptide-barrier-serum-30ml",
        "retrievedAt": "2026-07-13T15:30:00Z",
        "confidence": 0.95
      }
    },
    {
      "retailer": "Space NK",
      "price": { "amount": 70, "currency": "GBP", "formatted": "£70" },
      "url": "https://www.spacenk.com/lumenis-peptide-barrier-serum",
      "isBest": false,
      "inStock": true,
      "source": { "...": "..." }
    },
    {
      "retailer": "Sephora UK",
      "price": { "amount": 68, "currency": "GBP", "formatted": "£68" },
      "url": "https://www.sephora.co.uk/lumenis-peptide-barrier-serum",
      "isBest": false,
      "inStock": true,
      "source": { "...": "..." }
    },
    {
      "retailer": "Brand DTC",
      "price": { "amount": 62, "currency": "GBP", "formatted": "£62" },
      "url": "https://lumenis.example/peptide-barrier-serum",
      "isBest": true,
      "inStock": true,
      "source": { "...": "..." }
    }
  ],
  "source": {
    "id": "pricing-aggregate-lum-pbs-30",
    "type": "retailer",
    "title": "Live price scrape across 4 retailers",
    "retrievedAt": "2026-07-13T15:32:00Z",
    "confidence": 0.92,
    "notes": "4 retailers checked; all in stock; no promo pricing in effect"
  }
}
```
