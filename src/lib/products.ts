import p1 from "@/assets/p1.jpg";
import p2 from "@/assets/p2.jpg";
import p3 from "@/assets/p3.jpg";
import p4 from "@/assets/p4.jpg";
import p5 from "@/assets/p5.jpg";
import p6 from "@/assets/p6.jpg";
import g1 from "@/assets/g1.jpg";
import hero from "@/assets/hero.jpg";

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

export interface Product {
  slug: string;
  name: string;
  tagline: string;
  description: string;
  priceUsd: number;
  category: Category;
  finishes: Finish[];
  styles: string[];
  lengths: string[];
  stock: number;
  images: string[];
  rating: number;
  reviews: Review[];
  benefits: string[];
}

const baseBenefits = [
  "18k gold PVD plating over 316L stainless steel",
  "Waterproof, tarnish-resistant and hypoallergenic",
  "Nickel-free — gentle on sensitive skin",
  "Arrives in a signature gift box",
];

export const products: Product[] = [
  {
    slug: "serpentine-pendant",
    name: "Serpentine Pendant",
    tagline: "Our signature coiled serpent",
    description:
      "A sculpted serpent with hand-finished scales, suspended from a fine cable chain. A quiet talisman for transformation and renewal.",
    priceUsd: 89,
    category: "pendants",
    finishes: ["gold", "silver"],
    styles: ["Classic", "Emerald Eyes"],
    lengths: ['16"', '18"', '20"'],
    stock: 24,
    images: [p1, hero, g1],
    rating: 4.8,
    benefits: baseBenefits,
    reviews: [
      { id: "r1", name: "Amara K.", rating: 5, title: "Wear it every day", body: "Haven't taken it off in two months — showers, gym, beach. Still looks brand new.", date: "2026-08-14", verified: true, photo: g1 },
      { id: "r2", name: "Priya S.", rating: 5, title: "Beautiful detail", body: "The scales catch the light so nicely. Packaging felt really premium too.", date: "2026-07-30", verified: true },
      { id: "r3", name: "Elena M.", rating: 4, title: "Lovely, slightly smaller than expected", body: "Gorgeous piece. The pendant is dainty, so check the size guide.", date: "2026-07-02", verified: true },
    ],
  },
  {
    slug: "herringbone-silver",
    name: "Herringbone Chain",
    tagline: "Liquid-smooth flat chain",
    description:
      "A fluid herringbone chain that lies flat against the skin and reflects light like water. Effortless alone, perfect for layering.",
    priceUsd: 69,
    category: "chains",
    finishes: ["silver", "gold"],
    styles: ["4mm", "6mm"],
    lengths: ['16"', '18"'],
    stock: 40,
    images: [p2, p4],
    rating: 4.7,
    benefits: baseBenefits,
    reviews: [
      { id: "r4", name: "Jordan T.", rating: 5, title: "Lies perfectly flat", body: "No kinking after weeks of wear. Exactly what I wanted.", date: "2026-09-01", verified: true },
      { id: "r5", name: "Sofia R.", rating: 4, title: "Great quality", body: "Heavier than it looks, in a good way.", date: "2026-08-10", verified: true },
    ],
  },
  {
    slug: "twin-coil-layered",
    name: "Twin Coil Layered",
    tagline: "Two strands, one story",
    description:
      "A pre-layered satellite chain paired with a tiny serpent charm with emerald-green crystal eyes. No tangling, no fuss.",
    priceUsd: 99,
    category: "layered",
    finishes: ["gold"],
    styles: ["Emerald Eyes", "Clear Eyes"],
    lengths: ['16" + 18"', '18" + 20"'],
    stock: 15,
    images: [p3, g1],
    rating: 4.9,
    benefits: baseBenefits,
    reviews: [
      { id: "r6", name: "Hannah L.", rating: 5, title: "Gift for my sister", body: "She loved it. Layers stay separated as promised.", date: "2026-09-12", verified: true },
    ],
  },
  {
    slug: "cobra-choker",
    name: "Cobra Choker",
    tagline: "Bold, sculptural, statement",
    description:
      "A wide 8mm snake chain choker with real weight and presence. Designed to sit just above the collarbone.",
    priceUsd: 119,
    category: "chokers",
    finishes: ["gold", "silver"],
    styles: ["8mm"],
    lengths: ['14"', '15"', '16"'],
    stock: 9,
    images: [p4, p2],
    rating: 4.6,
    benefits: baseBenefits,
    reviews: [
      { id: "r7", name: "Nadia F.", rating: 5, title: "Statement piece", body: "Get compliments every time I wear it.", date: "2026-08-21", verified: true },
      { id: "r8", name: "Chloe B.", rating: 4, title: "Gorgeous", body: "Sized down to 14\" and it sits perfectly.", date: "2026-07-18", verified: false },
    ],
  },
  {
    slug: "ouroboros-medallion",
    name: "Ouroboros Medallion",
    tagline: "The eternal circle",
    description:
      "A polished disc embraced by a finely scaled serpent — the ancient symbol of infinity. Engraving-ready on the reverse.",
    priceUsd: 109,
    category: "pendants",
    finishes: ["silver", "gold"],
    styles: ["Plain", "Engraved initial"],
    lengths: ['18"', '20"', '22"'],
    stock: 18,
    images: [p5],
    rating: 4.8,
    benefits: baseBenefits,
    reviews: [
      { id: "r9", name: "Marcus D.", rating: 5, title: "Wears great on men too", body: "Got the 22\" for myself. Solid feel.", date: "2026-09-05", verified: true },
    ],
  },
  {
    slug: "serpent-lariat",
    name: "Serpent Lariat",
    tagline: "A whisper of a drop",
    description:
      "An adjustable Y-lariat finishing in a tiny serpent head. Slide the bead to set your perfect drop.",
    priceUsd: 79,
    category: "layered",
    finishes: ["gold"],
    styles: ["Classic"],
    lengths: ["Adjustable 16–20\""],
    stock: 30,
    images: [p6, hero],
    rating: 4.7,
    benefits: baseBenefits,
    reviews: [
      { id: "r10", name: "Ivy W.", rating: 5, title: "So delicate", body: "Perfect with a low neckline.", date: "2026-08-02", verified: true },
    ],
  },
];

export const gallery = [g1, hero, p3, p1, p6, p4];
export const heroImage = hero;

export const getProduct = (slug: string) => products.find((p) => p.slug === slug);

export const categoryLabels: Record<Category, string> = {
  pendants: "Pendants",
  chains: "Chains",
  layered: "Layered",
  chokers: "Chokers",
};

export const FREE_SHIPPING_USD = 75;
