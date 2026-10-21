import g1 from "@/assets/g1.jpg";
import hero from "@/assets/hero.jpg";
import p1 from "@/assets/p1.jpg";
import p2 from "@/assets/p2.jpg";
import p3 from "@/assets/p3.jpg";
import p4 from "@/assets/p4.jpg";
import p5 from "@/assets/p5.jpg";
import p6 from "@/assets/p6.jpg";
import snakelaceHero from "@/assets/Snakelace/44479A85-2A0A-43E9-AEA8-5E2F5E17ABCB_0.webp";
import snakelaceFlat from "@/assets/Snakelace/6C1C585D-20B9-48E0-8455-EBE27BB92E94_0.webp";
import snakelaceExtenders from "@/assets/Snakelace/B262AC94-2387-458E-81D6-26795BCF3CB9_0.webp";
import snakelaceVideoA from "@/assets/Snakelace/gemini_generated_video_9e982815.mp4";
import snakelaceVideoB from "@/assets/Snakelace/gemini_generated_video_bd4f5728.mp4";

export type Finish = "gold" | "silver";
export type Category = "pendants" | "chains" | "layered" | "chokers";

export interface Review {
  id: string;
  name: string;
  rating: number;
  title: string;
  body: string;
  date: string;
  verified: boolean;
  photo?: string | undefined;
}

/** Storefront product — loaded from /api/products (Supabase or local seed). */
export interface Product {
  id: string;
  slug: string;
  name: string;
  tagline: string;
  description: string;
  /** USD list price (storefront multi-currency base). */
  priceUsd: number;
  price_paise: number;
  category: Category | string;
  finishes: Finish[] | string[];
  styles: string[];
  lengths: string[];
  stock: number;
  images: string[];
  image_url?: string | null;
  videos?: string[];
  highlight?: boolean;
  rating: number;
  reviews: Review[];
  benefits: string[];
  active?: boolean;
}

export const gallery = [g1, hero, p3, p1, p6, p4];
export const heroImage = hero;
export const PLACEHOLDER_IMAGE = hero;

export const categoryLabels: Record<string, string> = {
  pendants: "Pendants",
  chains: "Chains",
  layered: "Layered",
  chokers: "Chokers",
};

export const FREE_SHIPPING_USD = 75;

const INR_PER_USD = 83.5;

const baseBenefits = [
  "18k gold PVD plating over 316L stainless steel",
  "Waterproof, tarnish-resistant and hypoallergenic",
  "Nickel-free — gentle on sensitive skin",
  "Arrives in a signature gift box",
];

/** Original media + merchandising for each slug when admin has not uploaded a new image. */
const LOCAL_ENRICH: Record<
  string,
  Partial<Product> & { images: string[]; priceUsd: number }
> = {
  snakelace: {
    priceUsd: 129,
    images: [snakelaceHero, snakelaceFlat, snakelaceExtenders],
    videos: [snakelaceVideoA, snakelaceVideoB],
    highlight: true,
    rating: 5,
    benefits: [
      ...baseBenefits,
      "Adjustable gold extender for a custom fit",
      "Statement omega silhouette with true scale texture",
    ],
    reviews: [
      {
        id: "r-snake-1",
        name: "Maya R.",
        rating: 5,
        title: "Looks unreal in motion",
        body: "The scale texture catches light differently all day. Waterproof claim is real — wore it swimming.",
        date: "2026-10-12",
        verified: true,
        photo: snakelaceHero,
      },
      {
        id: "r-snake-2",
        name: "Aisha K.",
        rating: 5,
        title: "Instant compliments",
        body: "Heavier than a thin chain in the best way. The extender makes layering easy.",
        date: "2026-10-08",
        verified: true,
      },
    ],
  },
  // One coherent shot per SKU (do not mix unrelated jewelry photos in one gallery).
  // Only Snakelace has a real multi-angle set above.
  "serpentine-pendant": {
    priceUsd: 89,
    images: [p1],
    rating: 4.8,
    benefits: baseBenefits,
    reviews: [],
  },
  "herringbone-silver": {
    priceUsd: 69,
    images: [p3],
    rating: 4.7,
    benefits: baseBenefits,
    reviews: [],
  },
  "twin-coil-layered": {
    priceUsd: 99,
    images: [p2],
    rating: 4.9,
    benefits: baseBenefits,
    reviews: [],
  },
  "cobra-choker": {
    priceUsd: 119,
    images: [p5],
    rating: 4.8,
    benefits: baseBenefits,
    reviews: [],
  },
  "ouroboros-medallion": {
    priceUsd: 109,
    images: [p4],
    rating: 4.9,
    benefits: baseBenefits,
    reviews: [],
  },
  "serpent-lariat": {
    priceUsd: 79,
    images: [p6],
    rating: 4.7,
    benefits: baseBenefits,
    reviews: [],
  },
};

/** Map API row → Product used by UI (restores original photos/prices when DB has no image). */
export function mapApiProduct(raw: Record<string, unknown>): Product {
  const slug = String(raw.slug ?? "");
  const enrich = LOCAL_ENRICH[slug];

  const priceUsd =
    typeof raw.price_usd === "number"
      ? raw.price_usd
      : typeof raw.priceUsd === "number"
        ? raw.priceUsd
        : enrich?.priceUsd ??
          Math.round((Number(raw.price_paise ?? 0) / 100 / INR_PER_USD) * 100) / 100;

  const pricePaise =
    Number(raw.price_paise ?? raw.amountInrPaise) ||
    Math.round(priceUsd * INR_PER_USD * 100);

  const imageUrl = (raw.image_url as string | null) || null;
  const apiImages = Array.isArray(raw.images) ? (raw.images as string[]) : [];
  const images =
    imageUrl && !imageUrl.startsWith("data:")
      ? [imageUrl, ...(enrich?.images ?? [])]
      : apiImages.length > 0 && apiImages[0] !== PLACEHOLDER_IMAGE
        ? apiImages
        : enrich?.images ?? [PLACEHOLDER_IMAGE];

  return {
    id: String(raw.id ?? slug),
    slug,
    name: String(raw.name ?? enrich?.name ?? "Product"),
    tagline: String(raw.tagline || enrich?.tagline || ""),
    description: String(raw.description || enrich?.description || ""),
    priceUsd,
    price_paise: pricePaise,
    category: String(raw.category ?? "pendants"),
    finishes: (raw.finishes as string[]) || ["gold"],
    styles: (raw.styles as string[]) || ["Classic"],
    lengths: (raw.lengths as string[]) || ['18"'],
    stock: Number(raw.stock ?? 0),
    images,
    image_url: imageUrl,
    videos: enrich?.videos,
    highlight: Boolean(raw.highlight ?? enrich?.highlight),
    rating: Number(raw.rating ?? enrich?.rating ?? 5),
    reviews: (raw.reviews as Review[])?.length
      ? (raw.reviews as Review[])
      : enrich?.reviews ?? [],
    benefits: (raw.benefits as string[])?.length
      ? (raw.benefits as string[])
      : enrich?.benefits ?? baseBenefits,
    active: raw.active !== false,
  };
}
