/* ===================================================================
   SkinAnalyst Pro — Variation 8 Data Model
   Product-centric document with embedded sub-objects.
   Provenance (source + confidence) on every researched fact.
   Raw numeric values; FE derives formatted strings.
   ================================================================== */

// ──────────────────────── SHARED ────────────────────────

/** Every researched fact carries this. Intrinsic product facts
 *  (name, brand, SKU) do not. */
interface Source {
  id: string;
  type:
    | "clinical-study"
    | "ingredient-glossary"
    | "social-listening"
    | "brand-marketing"
    | "retailer"
    | "expert-review"
    | "crowdsourced"
    | "meta-analysis";
  title: string;
  url?: string;
  retrievedAt: string;     // ISO 8601
  confidence: number;       // 0–1, agent self-assessment
  notes?: string;           // reasoning for confidence
}

interface Money {
  amount: number;           // 72  (raw)
  currency: string;         // "GBP"
  formatted: string;        // "£72" (FE-ready, derived)
}

// ──────────────────────── PRODUCT ROOT ────────────────────────

interface ProductDocument {
  // — Identity (intrinsic) —
  id: string;               // "lum-pbs-30"
  name: string;              // "Lumenis Peptide Barrier Serum"
  brand: string;             // "LUMENIS"
  tagline: string;           // "Night recovery · barrier-first formula"
  category: string;          // "Premium skincare serum"
  size: string;              // "30 ml"
  sku: string;               // "LUM-PBS-30"

  // — Attributes —
  attributes: ProductAttribute[];

  // — Rating —
  rating: { score: number; reviewCount: number; source: Source };

  // — Pricing —
  pricing: PricingBlock;

  // — Packshot —
  packshotImage?: string;
  packshotCaption?: string;  // "Pack shot · studio"

  // — Intelligence (research-agent-populated) —
  ingredients: Ingredient[];
  socialIntelligence: SocialIntelligence;
  benefitProfile: BenefitProfile;
  personas: Persona[];
  recommendations: Recommendation[];

  // — Meta —
  lastUpdated: string;       // ISO 8601
}

interface ProductAttribute {
  label: string;             // "pH 5.4"
  type: "size" | "ph" | "feature" | "certification";
  source?: Source;           // brand-provided attributes may omit
}

// ──────────────────────── PRICING ────────────────────────

interface PricingBlock {
  averageRetail: Money;
  bestPrice: Money;
  bestRetailer: string;
  retailers: RetailerPrice[];
  source: Source;            // price-comparison source
}

interface RetailerPrice {
  retailer: string;          // "Cult Beauty"
  price: Money;
  url?: string;              // deep link
  isBest?: boolean;
  inStock?: boolean;
  source: Source;
}

// ──────────────────────── INGREDIENTS ────────────────────────

interface Ingredient {
  id: string;                // "niacinamide"
  inciName: string;          // "Niacinamide"
  commonName?: string;       // "Vitamin B3"
  level: "L1" | "L2" | "L3" | "L4";
  levelType: "BASE" | "ACTIVE" | "HIGH";
  concentration: { value: number; unit: "%" };
  chatter: {
    status: "high" | "trending" | "moderate" | "low" | "issues";
    label: string;          // "HIGH CHATTER" (FE display)
    mentionCount?: number;  // raw
  };
  positives: string;         // evidence-backed
  negatives: string;         // risk / caveat
  category?: string;         // "Key Ingredient" (from lookfantastic)
  benefits?: string[];       // ["Brightening","Barrier-Supporting"]
  evidenceLevel: "verified" | "claimed" | "mixed";
  glossaryUrl?: string;      // ingredient page URL
  imageUrl?: string;
  source: Source;            // where efficacy claims originate
}

// ──────────────────── SOCIAL INTELLIGENCE ────────────────────

interface SocialIntelligence {
  windowDays: number;        // 30
  totalMentions: number;     // 12400 (raw)
  totalMentionsFormatted: string; // "12.4k"
  themes: ViralityTheme[];
  sentiment: SentimentSummary;
  topPosts: SocialPost[];
  source: Source;            // social-listening platform
}

interface ViralityTheme {
  theme: string;             // "Barrier repair"
  mentionCount: number;
  mentionCountFormatted: string; // "4.8k"
  viralIndex: number;        // 0–100
  polarity: "good" | "bad";
  source: Source;
}

interface SentimentSummary {
  positivePct: number;       // 87
  neutralPct: number;        // 8
  negativePct: number;      // 5
  headline: string;          // "87% positive"
  description: string;
  source: Source;           // NLP analysis
}

interface SocialPost {
  quote: string;
  author: string;            // "@skin_tech"
  date: string;              // ISO date
  platform: "Instagram" | "TikTok" | "Reddit" | "YouTube" | "X" | "other";
  likes: number;
  likesFormatted: string;    // "2,412"
  postUrl?: string;
  source: Source;
}

// ──────────────────────── BENEFIT PROFILE ────────────────────────

interface BenefitProfile {
  dimensions: BenefitDimension[];
  source: Source;            // verified scores source
}

interface BenefitDimension {
  name: string;              // "Hydration" (short, for radar axis label)
  fullName: string;           // "Hydration & Moisture Retention"
  verifiedScore: number;     // 88 (0–100)
  claimedScore: number;       // 95 (0–100, from brand marketing)
  gap: number;               // claimed - verified (derived)
  verifiedSource: Source;    // clinical/expert source for 88
  claimedSource: Source;      // brand marketing source for 95
}

// ──────────────────────── PERSONAS ────────────────────────

interface Persona {
  id: string;                // "hype-skeptic"
  name: string;              // "The Savvy Hype-Skeptic"
  matchPercentage: number;    // 96
  description: string;
  tags: string[];             // ["INCI-first","Low FOMO"]
  avatar: string;
  source: Source;            // how match was derived
}

// ──────────────────── MATCH SCORE (personalized) ────────────────────
// Delivered separately — depends on UserSkinProfile (user's existing entity)
// Source schema (SQL `profiles` table):
//   user_id, display_name, skin_type, concerns, allergies, age, region,
//   gender, fitzpatrick, foundation, conditions, lifestyle
// TEXT fields (concerns, conditions, allergies, lifestyle) are treated as
// comma- or JSON-encoded arrays at the application layer.

interface MatchScore {
  productId: string;
  userProfileId: number;     // → profiles.user_id (FK to users.id)
  score: number;              // 89 (/100)
  breakdown: MatchBreakdownItem[];
  methodology: string;       // human-readable, references profile fields
  profileSnapshot: ProfileSnapshot; // fields used in computation (frozen at compute time)
  computedAt: string;         // ISO timestamp
  source: Source;             // how the scoring weights were derived
}

/** Frozen copy of the profile fields the scoring algorithm consumes.
 *  Captured at compute time so the methodology string stays truthful
 *  even if the user later edits their profile. */
interface ProfileSnapshot {
  skinType: string;           // "combination"  ← profiles.skin_type
  concerns: string[];         // ["barrier-compromised"]  ← split(profiles.concerns)
  conditions: string[];       // ["mild rosacea"]  ← split(profiles.conditions)
  allergies: string[];        // []  ← split(profiles.allergies)
  fitzpatrick: string;        // "III"  ← profiles.fitzpatrick
  age: number | null;         // 34  ← profiles.age
  lifestyle: string[];       // ["outdoor"]  ← split(profiles.lifestyle)
}

interface MatchBreakdownItem {
  name: string;              // "Ingredient quality"
  score: number;              // 28
  maxScore: number;           // 30
  weightPct: number;          // 30 (weight in weighted sum)
  barWidthPct: number;        // 93 (derived: score/maxScore*100)
  /** Which profile fields drove this subscore. */
  drivenBy: ProfileField[];
}

type ProfileField =
  | "skin_type"
  | "concerns"
  | "conditions"
  | "allergies"
  | "fitzpatrick"
  | "age"
  | "lifestyle";

// ──────────────────────── RECOMMENDATIONS ────────────────────────
// Single entity, type discriminator (per your decision)

interface Recommendation {
  type: "alternative" | "complementary" | "budget";
  items: RecommendationItem[];
  source: Source;
}

interface RecommendationItem {
  productId?: string;        // if item is itself a ProductDocument
  name: string;
  price?: Money;              // alternatives + budget
  size?: string;              // "25 ml"
  matchPercentage?: number;   // alternatives (86)
  savingsPct?: number;         // budget (−65)
  timing?: "AM" | "PM";       // complementary pairings
  rationale: string;          // "Higher ceramide load, no retinol…"
  keyIngredientOverlap?: string[]; // cross-ref: ["ceramides","niacinamide"]
  source: Source;
}
