/* ===================================================================
   SkinAnalyst Pro — v8 Product Data Model
   Product-centric document with embedded sub-objects.
   Provenance (source + confidence) on every researched fact.
   Raw numeric values; the FE derives formatted strings.

   Adopted from datamodel-v8.ts (repo root). Runtime (DB) functions
   live at the bottom; they import better-sqlite3 via @/lib/db, so any
   module that imports those functions is effectively server-only. Type
   imports (`import type { ProductDocument } from "@/lib/product-v8"`)
   pull no runtime dependency and are safe in client islands.
   =================================================================== */

import { getDb } from "@/lib/db";
import type { ProductRow } from "@/lib/products";
import { getProfile } from "@/lib/users";
import { computeMatchScore, parseProfile, isEmptyProfile } from "@/lib/agent/matchScore";

// ──────────────────────── SHARED ────────────────────────

export type SourceType =
  | "clinical-study"
  | "ingredient-glossary"
  | "social-listening"
  | "brand-marketing"
  | "retailer"
  | "expert-review"
  | "crowdsourced"
  | "meta-analysis";

/** Every researched fact carries this. Intrinsic product facts
 *  (name, brand, SKU) do not. */
export interface Source {
  id: string;
  type: SourceType;
  title: string;
  url?: string;
  retrievedAt: string; // ISO 8601
  confidence: number; // 0–1, agent self-assessment
  notes?: string; // reasoning for confidence
}

export interface Money {
  amount: number; // 72  (raw)
  currency: string; // "GBP"
  formatted: string; // "£72" (FE-ready, derived)
}

// ──────────────────────── PRODUCT ROOT ────────────────────────

export interface ProductAttribute {
  label: string; // "pH 5.4"
  type: "size" | "ph" | "feature" | "certification";
  source?: Source; // brand-provided attributes may omit
}

export interface PricingBlock {
  averageRetail: Money;
  bestPrice: Money;
  bestRetailer: string;
  retailers: RetailerPrice[];
  source: Source; // price-comparison source
}

export interface RetailerPrice {
  retailer: string; // "Cult Beauty"
  price: Money;
  url?: string; // deep link
  isBest?: boolean;
  inStock?: boolean;
  source: Source;
}

// ──────────────────────── INGREDIENTS ────────────────────────

export interface Ingredient {
  id: string; // "niacinamide"
  inciName: string; // "Niacinamide"
  commonName?: string; // "Vitamin B3"
  level: "L1" | "L2" | "L3" | "L4";
  levelType: "BASE" | "ACTIVE" | "HIGH";
  concentration: { value: number | null; unit: "%" };
  chatter: {
    status: "high" | "trending" | "moderate" | "low" | "issues" | null;
    label: string | null; // "HIGH CHATTER" (FE display)
    mentionCount?: number; // raw
  };
  positives: string; // evidence-backed
  negatives: string; // risk / caveat
  category?: string; // "Key Ingredient" (from lookfantastic)
  benefits?: string[]; // ["Brightening","Barrier-Supporting"]
  evidenceLevel: "verified" | "claimed" | "mixed";
  glossaryUrl?: string; // ingredient page URL
  imageUrl?: string;
  source: Source; // where efficacy claims originate
}

// ──────────────────── SOCIAL INTELLIGENCE ────────────────────

export interface ViralityTheme {
  theme: string; // "Barrier repair"
  mentionCount: number;
  mentionCountFormatted: string; // "4.8k"
  viralIndex: number; // 0–100
  polarity: "good" | "bad";
  source: Source;
}

export interface SentimentSummary {
  positivePct: number; // 87
  neutralPct: number; // 8
  negativePct: number; // 5
  headline: string; // "87% positive"
  description: string;
  source: Source; // NLP analysis
}

export type SocialPlatform =
  | "Instagram"
  | "TikTok"
  | "Reddit"
  | "YouTube"
  | "X"
  | "other";

export interface SocialPost {
  quote: string;
  author: string; // "@skin_tech"
  date: string; // ISO date
  platform: SocialPlatform;
  likes: number;
  likesFormatted: string; // "2,412"
  postUrl?: string;
  source: Source;
}

export interface SocialIntelligence {
  windowDays: number; // 30
  totalMentions: number; // 12400 (raw)
  totalMentionsFormatted: string; // "12.4k"
  themes: ViralityTheme[];
  sentiment: SentimentSummary;
  topPosts: SocialPost[];
  source: Source; // social-listening platform
}

// ──────────────────────── BENEFIT PROFILE ────────────────────────

export interface BenefitDimension {
  name: string; // "Hydration" (short, for radar axis label)
  fullName: string; // "Hydration & Moisture Retention"
  verifiedScore: number; // 88 (0–100)
  claimedScore: number; // 95 (0–100, from brand marketing)
  gap: number; // claimed - verified (derived)
  verifiedSource: Source; // clinical/expert source for 88
  claimedSource: Source; // brand marketing source for 95
}

export interface BenefitProfile {
  dimensions: BenefitDimension[];
  source: Source; // verified scores source
}

// ──────────────────────── PERSONAS ────────────────────────

export interface Persona {
  id: string; // "hype-skeptic"
  name: string; // "The Savvy Hype-Skeptic"
  matchPercentage: number; // 96
  description: string;
  tags: string[]; // ["INCI-first","Low FOMO"]
  avatar: string;
  source: Source; // how match was derived
}

// ──────────────────── MATCH SCORE (personalized) ────────────────────
// User-scoped (one row per product+user), so it never lives in the
// product-scoped document. Computed at view time by computeMatchScore
// (brief 07's deterministic formulas, src/lib/agent/matchScore.ts) and
// cached in the match_scores table. Read via getMatchScore(), never out
// of the document.

export interface MatchScore {
  productId: string;
  userProfileId: number; // → profiles.user_id (FK to users.id)
  score: number; // 89 (/100)
  breakdown: MatchBreakdownItem[];
  methodology: string; // human-readable, references profile fields
  profileSnapshot: ProfileSnapshot; // fields used in computation (frozen)
  computedAt: string; // ISO timestamp
  source: Source; // how the scoring weights were derived
}

/** Frozen copy of the profile fields the scoring algorithm consumes. */
export interface ProfileSnapshot {
  skinType: string; // "combination"  ← profiles.skin_type
  concerns: string[]; // ["barrier-compromised"]  ← split(profiles.concerns)
  conditions: string[]; // ["mild rosacea"]  ← split(profiles.conditions)
  allergies: string[]; // []  ← split(profiles.allergies)
  fitzpatrick: string; // "III"  ← profiles.fitzpatrick
  age: number | null; // 34  ← profiles.age
  lifestyle: string[]; // ["outdoor"]  ← split(profiles.lifestyle)
}

export interface MatchBreakdownItem {
  name: string; // "Ingredient quality"
  score: number; // 28
  maxScore: number; // 30
  weightPct: number; // 30 (weight in weighted sum)
  barWidthPct: number; // 93 (derived: score/maxScore*100)
  /** Which profile fields drove this subscore. */
  drivenBy: ProfileField[];
}

export type ProfileField =
  | "skin_type"
  | "concerns"
  | "conditions"
  | "allergies"
  | "fitzpatrick"
  | "age"
  | "lifestyle";

// ──────────────────────── RECOMMENDATIONS ────────────────────────

export type RecommendationType =
  | "alternative"
  | "complementary"
  | "budget";

export interface Recommendation {
  type: RecommendationType;
  items: RecommendationItem[];
  source: Source;
}

export interface RecommendationItem {
  productId?: string; // if item is itself a ProductDocument
  name: string;
  price?: Money; // alternatives + budget
  size?: string; // "25 ml"
  matchPercentage?: number; // alternatives (86)
  savingsPct?: number; // budget (−65)
  timing?: "AM" | "PM"; // complementary pairings
  rationale: string; // "Higher ceramide load, no retinol…"
  keyIngredientOverlap?: string[]; // cross-ref: ["ceramides","niacinamide"]
  source: Source;
}

// ──────────────────────── PRODUCT DOCUMENT ────────────────────────

export interface ProductDocument {
  schemaVersion: "v8";
  // — Identity (intrinsic) —
  id: string; // "lum-pbs-30"
  name: string; // "Lumenis Peptide Barrier Serum"
  brand: string; // "LUMENIS"
  tagline: string; // "Night recovery · barrier-first formula"
  category: string; // "Premium skincare serum"
  size: string; // "30 ml"
  sku: string; // "LUM-PBS-30"

  // — Attributes —
  attributes: ProductAttribute[];

  // — Rating —
  rating: { score: number; reviewCount: number; source: Source };

  // — Pricing —
  pricing: PricingBlock;

  // — Packshot —
  packshotImage?: string;
  packshotCaption?: string; // "Pack shot · studio"

  // — Intelligence (research-agent-populated) —
  ingredients: Ingredient[];
  socialIntelligence: SocialIntelligence;
  benefitProfile: BenefitProfile;
  personas: Persona[];
  recommendations: Recommendation[];

  // — Meta —
  lastUpdated: string; // ISO 8601
}

// ===================================================================
// Runtime — server-only (imports better-sqlite3 via @/lib/db)
// ===================================================================

/** Load the v8 document for a product, or null if none / unparseable. */
export function getV8Document(productId: number): ProductDocument | null {
  const row = getDb()
    .prepare(
      "SELECT document_json FROM product_documents WHERE product_id = ?",
    )
    .get(productId) as { document_json: string } | undefined;
  if (!row?.document_json) return null;
  try {
    const doc = JSON.parse(row.document_json) as ProductDocument;
    if (doc.schemaVersion !== "v8") return null;
    return doc;
  } catch {
    return null;
  }
}

/** Insert-or-update the v8 document for a product in one transaction. */
export function upsertV8Document(productId: number, doc: ProductDocument): void {
  const db = getDb();
  const now = new Date().toISOString();
  const json = JSON.stringify(doc);
  const tx = db.transaction(() => {
    db.prepare(
      `INSERT INTO product_documents (product_id, schema_version, document_json, last_updated)
       VALUES (?, 'v8', ?, ?)
       ON CONFLICT(product_id) DO UPDATE SET
         schema_version = 'v8',
         document_json = excluded.document_json,
         last_updated = excluded.last_updated`,
    ).run(productId, json, now);
  });
  tx();
}

/**
 * Personalized match score for a product + user. Loads the user's profile,
 * computes the 4-subscore weighted score (computeMatchScore, brief 07),
 * and caches it in match_scores. Returns null when there is no logged-in
 * user, no profile, or no v8 document — the page panel renders its
 * "complete your profile" state in that case. The cache TTL defaults to
 * 7 days (MATCH_SCORE_TTL_HOURS env).
 */
export function getMatchScore(productId: number, userId: number | null): MatchScore | null {
  if (userId == null) return null;
  const profileRow = getProfile(userId);
  if (!profileRow) return null;
  const profile = parseProfile(profileRow);
  if (isEmptyProfile(profile)) return null;
  const doc = getV8Document(productId);
  if (!doc) return null;

  const ttlHours = Number(process.env.MATCH_SCORE_TTL_HOURS ?? 168);
  const cached = getDb()
    .prepare(
      "SELECT score, breakdown_json, methodology, profile_snapshot_json, computed_at FROM match_scores WHERE product_id = ? AND user_id = ?",
    )
    .get(productId, userId) as
    | {
        score: number;
        breakdown_json: string;
        methodology: string;
        profile_snapshot_json: string;
        computed_at: string;
      }
    | undefined;
  if (cached) {
    const ageMs = Date.now() - new Date(cached.computed_at).getTime();
    if (ageMs < ttlHours * 3600_000) {
      return {
        productId: doc.id,
        userProfileId: userId,
        score: cached.score,
        breakdown: JSON.parse(cached.breakdown_json) as MatchBreakdownItem[],
        methodology: cached.methodology,
        profileSnapshot: JSON.parse(cached.profile_snapshot_json) as ProfileSnapshot,
        computedAt: cached.computed_at,
        source: {
          id: `match-score-${doc.id}-user-${userId}`,
          type: "meta-analysis",
          title: "Personalized match score computation",
          retrievedAt: cached.computed_at,
          confidence: 0.85,
          notes: "Cached computation.",
        },
      };
    }
  }

  const ms = computeMatchScore(doc, profile, userId);
  getDb()
    .prepare(
      `INSERT INTO match_scores (product_id, user_id, score, breakdown_json, methodology, profile_snapshot_json, computed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(product_id, user_id) DO UPDATE SET
         score = excluded.score,
         breakdown_json = excluded.breakdown_json,
         methodology = excluded.methodology,
         profile_snapshot_json = excluded.profile_snapshot_json,
         computed_at = excluded.computed_at`,
    )
    .run(
      productId,
      userId,
      ms.score,
      JSON.stringify(ms.breakdown),
      ms.methodology,
      JSON.stringify(ms.profileSnapshot),
      ms.computedAt,
    );
  return ms;
}

// ──────────────────────── DEMO SEED ────────────────────────

const DEMO_SLUG = "lumenis-peptide-barrier-serum";

/** Resolve the demo product's DB id by slug, or null if not seeded. */
function getDemoProductId(): number | null {
  const row = getDb()
    .prepare("SELECT id FROM product WHERE slug = ? LIMIT 1")
    .get(DEMO_SLUG) as { id: number } | undefined;
  return row?.id ?? null;
}

/**
 * Idempotent seed of the Lumenis demo product (anchor row + v8 document).
 * Returns the product id. Safe to run repeatedly.
 */
export function seedDemoProduct(): number {
  const db = getDb();
  const now = new Date().toISOString();

  const tx = db.transaction(() => {
    db.prepare(
      `INSERT OR IGNORE INTO product (
         product_name, sku_code, barcode, short_description, long_description,
         slug, image_url, identifier, identifier_type, brand, variant, size, category,
         created_at, last_queried_at
       ) VALUES (?, ?, ?, ?, ?, ?, NULL, ?, 'name', ?, NULL, ?, ?, ?, ?)`,
    ).run(
      "Lumenis Peptide Barrier Serum",
      "LUM-PBS-30",
      null,
      "Night recovery · barrier-first formula",
      "Night recovery · barrier-first formula",
      DEMO_SLUG,
      DEMO_SLUG,
      "LUMENIS",
      "30 ml",
      "Premium skincare serum",
      now,
      now,
    );

    const productId = getDemoProductId()!;
    upsertV8Document(productId, buildDemoDocument());
    return productId;
  });

  return tx();
}

/** The full demo ProductDocument, values lifted from newproductpage.html. */
function buildDemoDocument(): ProductDocument {
  const retrieved = "2026-07-13T00:00:00Z";
  const src = (
    id: string,
    type: SourceType,
    title: string,
    confidence: number,
    notes?: string,
  ): Source => ({
    id,
    type,
    title,
    retrievedAt: retrieved,
    confidence,
    notes,
  });

  return {
    schemaVersion: "v8",
    id: "lum-pbs-30",
    name: "Lumenis Peptide Barrier Serum",
    brand: "LUMENIS",
    tagline: "Night recovery · barrier-first formula",
    category: "Premium skincare serum",
    size: "30 ml",
    sku: "LUM-PBS-30",

    attributes: [
      { label: "30 ml", type: "size" },
      { label: "pH 5.4", type: "ph" },
      { label: "Fragrance-free", type: "feature" },
      { label: "Derm-tested", type: "certification" },
    ],

    rating: {
      score: 4.6,
      reviewCount: 1284,
      source: src("demo-rating", "retailer", "Aggregated retailer reviews", 0.7),
    },

    pricing: {
      averageRetail: { amount: 68, currency: "GBP", formatted: "£68" },
      bestPrice: { amount: 62, currency: "GBP", formatted: "£62" },
      bestRetailer: "Brand DTC",
      retailers: [
        {
          retailer: "Cult Beauty",
          price: { amount: 72, currency: "GBP", formatted: "£72" },
          inStock: true,
          source: src("demo-price-cb", "retailer", "Cult Beauty listing", 0.8),
        },
        {
          retailer: "Space NK",
          price: { amount: 70, currency: "GBP", formatted: "£70" },
          inStock: true,
          source: src("demo-price-sn", "retailer", "Space NK listing", 0.8),
        },
        {
          retailer: "Sephora UK",
          price: { amount: 68, currency: "GBP", formatted: "£68" },
          inStock: true,
          source: src("demo-price-se", "retailer", "Sephora UK listing", 0.8),
        },
        {
          retailer: "Brand DTC",
          price: { amount: 62, currency: "GBP", formatted: "£62" },
          isBest: true,
          inStock: true,
          source: src("demo-price-dtc", "brand-marketing", "Brand DTC store", 0.9),
        },
      ],
      source: src("demo-price-aggregate", "retailer", "Price comparison aggregate", 0.75),
    },

    packshotCaption: "Pack shot · studio",

    ingredients: [
      {
        id: "niacinamide",
        inciName: "Niacinamide",
        commonName: "Vitamin B3",
        level: "L3",
        levelType: "ACTIVE",
        concentration: { value: 5.0, unit: "%" },
        chatter: { status: "high", label: "HIGH CHATTER", mentionCount: 14800 },
        positives: "Barrier ceramide synthesis; Sebum regulation at 4–5%",
        negatives: "Flush risk above 10%; May pill under silicones",
        category: "Key Ingredient",
        benefits: ["Brightening", "Barrier-Supporting", "Pore-Refining"],
        evidenceLevel: "verified",
        source: src("demo-nia", "clinical-study", "Niacinamide 5% barrier RCT", 0.9),
      },
      {
        id: "multi-weight-ha",
        inciName: "Multi-weight HA",
        level: "L2",
        levelType: "ACTIVE",
        concentration: { value: 2.0, unit: "%" },
        chatter: { status: "trending", label: "TRENDING", mentionCount: 6200 },
        positives: "Multi-depth hydration; Plumps fine dehydration lines",
        negatives: "Can feel tacky if over-layered",
        evidenceLevel: "verified",
        source: src("demo-ha", "ingredient-glossary", "Hyaluronic acid glossary", 0.75),
      },
      {
        id: "palmitoyl-tripeptide-5",
        inciName: "Palmitoyl Tripeptide-5",
        level: "L2",
        levelType: "ACTIVE",
        concentration: { value: 1.2, unit: "%" },
        chatter: { status: "moderate", label: "MODERATE", mentionCount: 4100 },
        positives: "Supports collagen density; Low irritation vs retinol",
        negatives: "Results take 6–8 weeks",
        evidenceLevel: "claimed",
        source: src("demo-pep", "expert-review", "Peptide signal review", 0.6),
      },
      {
        id: "ceramide-np",
        inciName: "Ceramide NP",
        level: "L1",
        levelType: "BASE",
        concentration: { value: 0.8, unit: "%" },
        chatter: { status: "low", label: "LOW", mentionCount: 900 },
        positives: "Lipid-barrier rebuild",
        negatives: "Cost-heavy at higher loads",
        evidenceLevel: "verified",
        source: src("demo-cer", "clinical-study", "Ceramide barrier restoration", 0.85),
      },
      {
        id: "panthenol",
        inciName: "Panthenol",
        commonName: "Provitamin B5",
        level: "L1",
        levelType: "BASE",
        concentration: { value: 1.5, unit: "%" },
        chatter: { status: "low", label: "LOW", mentionCount: 700 },
        positives: "Soothes post-procedure skin",
        negatives: "Rare contact sensitivity",
        evidenceLevel: "verified",
        source: src("demo-pan", "ingredient-glossary", "Panthenol glossary", 0.75),
      },
      {
        id: "encapsulated-retinol",
        inciName: "Encapsulated Retinol",
        level: "L4",
        levelType: "HIGH",
        concentration: { value: 0.3, unit: "%" },
        chatter: { status: "issues", label: "KNOWN ISSUES", mentionCount: 2200 },
        positives: "Cell turnover & texture; Encapsulation lowers sting",
        negatives: "Photosensitivity — SPF required; Not for pregnancy",
        evidenceLevel: "verified",
        source: src("demo-ret", "clinical-study", "Encapsulated retinol tolerability", 0.9),
      },
    ],

    socialIntelligence: {
      windowDays: 30,
      totalMentions: 12400,
      totalMentionsFormatted: "12.4k",
      themes: [
        {
          theme: "Barrier repair",
          mentionCount: 4800,
          mentionCountFormatted: "4.8k",
          viralIndex: 92,
          polarity: "good",
          source: src("demo-theme-1", "social-listening", "Social listening aggregate", 0.6),
        },
        {
          theme: "Texture / glow",
          mentionCount: 3100,
          mentionCountFormatted: "3.1k",
          viralIndex: 78,
          polarity: "good",
          source: src("demo-theme-2", "social-listening", "Social listening aggregate", 0.6),
        },
        {
          theme: "Gentle actives",
          mentionCount: 2400,
          mentionCountFormatted: "2.4k",
          viralIndex: 71,
          polarity: "good",
          source: src("demo-theme-3", "social-listening", "Social listening aggregate", 0.6),
        },
        {
          theme: "Price friction",
          mentionCount: 1400,
          mentionCountFormatted: "1.4k",
          viralIndex: 34,
          polarity: "bad",
          source: src("demo-theme-4", "social-listening", "Social listening aggregate", 0.6),
        },
        {
          theme: "Pilling under makeup",
          mentionCount: 700,
          mentionCountFormatted: "0.7k",
          viralIndex: 18,
          polarity: "bad",
          source: src("demo-theme-5", "social-listening", "Social listening aggregate", 0.6),
        },
      ],
      sentiment: {
        positivePct: 87,
        neutralPct: 8,
        negativePct: 5,
        headline: "87% positive",
        description:
          "Strongly positive on barrier outcomes; friction clusters on price and layering. Net tone is clinical-enthusiast, not hype-only.",
        source: src("demo-sentiment", "social-listening", "NLP sentiment analysis", 0.7),
      },
      topPosts: [
        {
          quote:
            "Barrier finally feels sealed after two weeks — no more tight midday face. This is my recovery night staple.",
          author: "@skin_tech",
          date: "2026-06-12",
          platform: "Instagram",
          likes: 2412,
          likesFormatted: "2,412",
          source: src("demo-post-1", "social-listening", "Instagram post", 0.5),
        },
        {
          quote:
            "Peptide density without the retinol burn. My rosacea days are quieter — pairing with mineral SPF only.",
          author: "@derm_notes",
          date: "2026-06-08",
          platform: "TikTok",
          likes: 1184,
          likesFormatted: "1,184",
          source: src("demo-post-2", "social-listening", "TikTok post", 0.5),
        },
        {
          quote:
            "Worth the price if you cycle actives — this is the recovery night hero. Skip if you're on a strict budget.",
          author: "@lab_glow",
          date: "2026-06-03",
          platform: "Reddit",
          likes: 890,
          likesFormatted: "890",
          source: src("demo-post-3", "social-listening", "Reddit post", 0.5),
        },
      ],
      source: src("demo-social-root", "social-listening", "Social listening platform", 0.65),
    },

    benefitProfile: {
      dimensions: [
        {
          name: "Hydration",
          fullName: "Hydration & Moisture Retention",
          verifiedScore: 88,
          claimedScore: 95,
          gap: 7,
          verifiedSource: src("demo-dim-hyd-v", "clinical-study", "Hydration clinical", 0.88),
          claimedSource: src("demo-dim-hyd-c", "brand-marketing", "Brand claim", 0.4),
        },
        {
          name: "Fine Lines",
          fullName: "Fine Line Softening",
          verifiedScore: 72,
          claimedScore: 88,
          gap: 16,
          verifiedSource: src("demo-dim-fl-v", "clinical-study", "Fine line clinical", 0.82),
          claimedSource: src("demo-dim-fl-c", "brand-marketing", "Brand claim", 0.4),
        },
        {
          name: "Firmness",
          fullName: "Structural Firmness",
          verifiedScore: 81,
          claimedScore: 90,
          gap: 9,
          verifiedSource: src("demo-dim-fir-v", "clinical-study", "Firmness clinical", 0.8),
          claimedSource: src("demo-dim-fir-c", "brand-marketing", "Brand claim", 0.4),
        },
        {
          name: "Radiance",
          fullName: "Radiance & Luminosity",
          verifiedScore: 85,
          claimedScore: 94,
          gap: 9,
          verifiedSource: src("demo-dim-rad-v", "expert-review", "Radiance expert review", 0.7),
          claimedSource: src("demo-dim-rad-c", "brand-marketing", "Brand claim", 0.4),
        },
        {
          name: "Barrier",
          fullName: "Barrier Integrity",
          verifiedScore: 92,
          claimedScore: 96,
          gap: 4,
          verifiedSource: src("demo-dim-bar-v", "clinical-study", "Barrier clinical", 0.9),
          claimedSource: src("demo-dim-bar-c", "brand-marketing", "Brand claim", 0.4),
        },
      ],
      source: src("demo-benefit-root", "meta-analysis", "Verified-scores aggregate", 0.8),
    },

    personas: [
      {
        id: "hype-skeptic",
        name: "The Savvy Hype-Skeptic",
        matchPercentage: 96,
        description:
          "Reads INCI before marketing. Buys when actives are dosed and evidence-backed.",
        tags: ["INCI-first", "Low FOMO"],
        avatar: "/img/Skeptic.png",
        source: src("demo-persona-1", "crowdsourced", "Persona derivation", 0.6),
      },
      {
        id: "high-roi",
        name: "The High-ROI Investor",
        matchPercentage: 94,
        description:
          "Pays premium when cost-per-result is clear. Fewer bottles, higher density.",
        tags: ["Value density", "Premium OK"],
        avatar: "/img/high-ROI.png",
        source: src("demo-persona-2", "crowdsourced", "Persona derivation", 0.6),
      },
      {
        id: "formulation-purist",
        name: "The Formulation Purist",
        matchPercentage: 91,
        description:
          "Obsessed with vehicle, pH, and encapsulation. Clinical stacks over fragrance.",
        tags: ["Lab-minded", "pH-aware"],
        avatar: "/img/formulation.png",
        source: src("demo-persona-3", "crowdsourced", "Persona derivation", 0.6),
      },
      {
        id: "time-poor",
        name: "The Time-Poor Decision Maker",
        matchPercentage: 88,
        description:
          "Wants one night serum that covers barrier, peptides, and gentle retinol.",
        tags: ["One-step PM", "Low effort"],
        avatar: "/img/time-poor.png",
        source: src("demo-persona-4", "crowdsourced", "Persona derivation", 0.6),
      },
    ],

    recommendations: [
      {
        type: "alternative",
        items: [
          {
            name: "Aether Lipid Concentrate",
            price: { amount: 54, currency: "GBP", formatted: "£54" },
            size: "25 ml",
            matchPercentage: 86,
            rationale:
              "Higher ceramide load, no retinol — better if you already use a separate retinoid.",
            source: src("demo-reco-alt-1", "expert-review", "Alternative derivation", 0.6),
          },
          {
            name: "Vera Multi-Peptide Fluid",
            price: { amount: 59, currency: "GBP", formatted: "£59" },
            size: "30 ml",
            matchPercentage: 84,
            rationale:
              "Lighter texture for humid climates; similar peptide complex, lower HA tack.",
            source: src("demo-reco-alt-2", "expert-review", "Alternative derivation", 0.6),
          },
        ],
        source: src("demo-reco-alt-root", "expert-review", "Alternatives root", 0.6),
      },
      {
        type: "complementary",
        items: [
          {
            name: "Mineral SPF 50 Fluid",
            timing: "AM",
            rationale:
              "Encapsulated retinol raises UV sensitivity — a non-comedogenic mineral SPF closes the protocol without stinging compromised barrier skin.",
            source: src("demo-reco-comp-1", "expert-review", "Complementary derivation", 0.6),
          },
          {
            name: "Ceramide Cream Cleanser",
            timing: "PM",
            rationale:
              "Low-foam cleanse preserves the lipid matrix this serum rebuilds; stripping surfactants would cancel the barrier gains.",
            source: src("demo-reco-comp-2", "expert-review", "Complementary derivation", 0.6),
          },
        ],
        source: src("demo-reco-comp-root", "expert-review", "Complementary root", 0.6),
      },
      {
        type: "budget",
        items: [
          {
            name: "Clinic Lab Barrier Gel",
            price: { amount: 24, currency: "GBP", formatted: "£24" },
            size: "50 ml",
            savingsPct: -65,
            rationale:
              "Matches panthenol + HA hydration path without peptides or retinol. Solid bridge product.",
            source: src("demo-reco-bud-1", "expert-review", "Budget derivation", 0.6),
          },
          {
            name: "Oak & Zinc Niacinamide 5%",
            price: { amount: 18, currency: "GBP", formatted: "£18" },
            size: "30 ml",
            savingsPct: -74,
            rationale:
              "Same 5% niacinamide dose for sebum control at a fraction of cost.",
            source: src("demo-reco-bud-2", "expert-review", "Budget derivation", 0.6),
          },
        ],
        source: src("demo-reco-bud-root", "expert-review", "Budget root", 0.6),
      },
    ],

    lastUpdated: retrieved,
  };
}

// Re-export the ProductRow type so the page component can import both the
// document and the anchor row from a single module if desired.
export type { ProductRow };
