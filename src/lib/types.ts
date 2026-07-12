// ProductReport — the JSON schema the LLM returns (mirrors Agent.MD).
// Use null for unknown strings, [] for unknown lists; never omit a key.

export interface ProductReport {
  product: {
    brand: string | null;
    name: string | null;
    variant: string | null;
    size: string | null;
    sku_or_upc: string | null;
    category: string | null;
    country: string | null;
  };
  researched_date: string;
  sources: Array<{
    kind: string;
    url: string;
    title: string | null;
    retailer?: string | null;
    accessed: string;
  }>;
  ingredients: {
    inci_full: string[];
    source_url: string | null;
    notable: {
      actives: string[];
      potential_irritants: string[];
      comedogenic_flags: string[];
    };
    contains_fragrance: boolean | "unknown";
    contains_essential_oils: boolean | "unknown";
    contains_alcohol: boolean | "unknown";
    cruelty_free: boolean | "unknown";
    vegan: boolean | "unknown";
  };
  claims: string[];
  pricing: Array<{
    retailer: string;
    url: string;
    currency: string;
    price: number;
    list_price: number | null;
    size: string | null;
    price_per_ml: number | null;
    in_stock: boolean | null;
    checked: string;
  }>;
  sentiment: {
    consensus: string;
    positive_pct: number;
    neutral_pct: number;
    negative_pct: number;
    praise_themes: string[];
    complaint_themes: string[];
    representative_quotes: Array<{
      quote: string;
      platform: string;
      author: string | null;
      url: string | null;
      date: string | null;
    }>;
  };
  verdict: string;
  confidence: {
    overall: "low" | "medium" | "high";
    gaps: string[];
  };
}
