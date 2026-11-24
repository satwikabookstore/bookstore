export type Finish = string;
export type Category = string;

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

export interface BookCategory {
  id: string;
  slug: string;
  name: string;
  description: string;
  active: boolean;
  sort_order: number;
  created_at?: string | null;
}

/** Storefront book. The products table name is retained for order compatibility. */
export interface Product {
  id: string;
  slug: string;
  name: string;
  tagline: string;
  description: string;
  /** USD conversion base used by the existing checkout/currency helpers. */
  priceUsd: number;
  mrpUsd: number;
  price_paise: number;
  mrp_paise: number;
  category: Category;
  author: string;
  publisher: string;
  isbn: string;
  language: string;
  pages: number;
  edition: string;
  format: string;
  finishes: Finish[];
  styles: string[];
  lengths: string[];
  stock: number;
  images: string[];
  image_url?: string | null;
  videos?: string[];
  highlight?: boolean;
  featured?: boolean;
  rating: number;
  reviews: Review[];
  benefits: string[];
  active?: boolean;
}

export const FREE_SHIPPING_INR = 999;
export const FREE_SHIPPING_USD = FREE_SHIPPING_INR / 83.5;

export const DEFAULT_CATEGORIES: BookCategory[] = [
  {
    id: "current-affairs",
    slug: "current-affairs",
    name: "Current Affairs",
    description: "Daily updates, annual reviews and competitive-exam current affairs.",
    active: true,
    sort_order: 1,
  },
  {
    id: "history",
    slug: "history",
    name: "History",
    description: "Indian, world and Maharashtra history for curious readers and aspirants.",
    active: true,
    sort_order: 2,
  },
  {
    id: "polity",
    slug: "polity",
    name: "Polity",
    description: "Constitution, governance and public administration made approachable.",
    active: true,
    sort_order: 3,
  },
  {
    id: "economics",
    slug: "economics",
    name: "Economics",
    description: "Indian economy, finance and development for exams and everyday learning.",
    active: true,
    sort_order: 4,
  },
  {
    id: "geography",
    slug: "geography",
    name: "Geography",
    description: "Physical, human and Indian geography with maps and practice sets.",
    active: true,
    sort_order: 5,
  },
  {
    id: "competitive-exams",
    slug: "competitive-exams",
    name: "Competitive Exams",
    description: "Practice, strategy and reference books for MPSC, UPSC and other exams.",
    active: true,
    sort_order: 6,
  },
];

export const categoryLabels: Record<string, string> = Object.fromEntries(
  DEFAULT_CATEGORIES.map((category) => [category.slug, category.name]),
);

const INR_PER_USD = 83.5;
const coverPalettes = [
  ["#2b1207", "#7a3517", "#e3a62f"],
  ["#35160a", "#a35420", "#f0c66a"],
  ["#2d1b0b", "#80611f", "#e8b84f"],
  ["#42150c", "#91351f", "#e8aa3a"],
  ["#251108", "#613815", "#d99a2b"],
  ["#39200d", "#8a6825", "#f2cf78"],
] as const;

function hash(value: string) {
  let result = 0;
  for (let index = 0; index < value.length; index += 1) {
    result = (result * 31 + value.charCodeAt(index)) >>> 0;
  }
  return result;
}

function escapeXml(value: string) {
  return value.replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&apos;",
    };
    return entities[character] || character;
  });
}

function titleLines(title: string) {
  const words = title.trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  for (const word of words) {
    const current = lines.at(-1) || "";
    if (!current || (current.length + word.length + 1 <= 18 && lines.length <= 2)) {
      if (lines.length === 0 || current.length >= 18) lines.push(word);
      else lines[lines.length - 1] = `${current} ${word}`;
    } else if (lines.length < 3) {
      lines.push(word);
    }
  }
  if (words.join(" ").length > lines.join(" ").length && lines.length) {
    const lastIndex = lines.length - 1;
    lines[lastIndex] = `${(lines[lastIndex] ?? "").slice(0, 15)}…`;
  }
  return lines.slice(0, 3);
}

/** A polished, deterministic cover used until the admin uploads the real cover. */
export function makeBookCover(title: string, author = "Satwika Book Store", category = "books") {
  const [deep, mid, accent] = coverPalettes[hash(`${title}-${category}`) % coverPalettes.length]!;
  const lines = titleLines(title || "New Book");
  const titleSvg = lines
    .map(
      (line, index) =>
        `<text x="70" y="${300 + index * 62}" fill="#fff8e8" font-family="Georgia,serif" font-size="48" font-weight="700">${escapeXml(line)}</text>`,
    )
    .join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="720" height="960" viewBox="0 0 720 960">
    <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop stop-color="${deep}"/><stop offset="1" stop-color="${mid}"/></linearGradient></defs>
    <rect width="720" height="960" rx="8" fill="url(#g)"/>
    <circle cx="620" cy="90" r="180" fill="${accent}" opacity=".18"/>
    <circle cx="105" cy="850" r="240" fill="#fff4d6" opacity=".08"/>
    <rect x="70" y="92" width="86" height="7" rx="4" fill="${accent}"/>
    <text x="70" y="145" fill="${accent}" font-family="Arial,sans-serif" font-size="22" font-weight="700" letter-spacing="4">${escapeXml(category.toUpperCase().replaceAll("-", " "))}</text>
    ${titleSvg}
    <path d="M70 585h580" stroke="${accent}" stroke-width="3" opacity=".9"/>
    <text x="70" y="640" fill="#fff4d6" opacity=".88" font-family="Arial,sans-serif" font-size="25">${escapeXml((author || "Satwika Book Store").slice(0, 34))}</text>
    <g transform="translate(70 760)"><path d="M0 0c46-21 91-21 137 0v96c-46-21-91-21-137 0z" fill="none" stroke="${accent}" stroke-width="5"/><path d="M137 0c46-21 91-21 137 0v96c-46-21-91-21-137 0z" fill="none" stroke="${accent}" stroke-width="5"/><path d="M137 0v96" stroke="${accent}" stroke-width="5"/></g>
    <text x="650" y="895" text-anchor="end" fill="#fff4d6" opacity=".72" font-family="Arial,sans-serif" font-size="18" letter-spacing="3">SATWIKA BOOKS</text>
  </svg>`;
  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}

export const PLACEHOLDER_IMAGE = makeBookCover("A New Chapter", "Satwika Book Store", "books");

/** Map API row to the book shape used throughout the storefront. */
export function mapApiProduct(raw: Record<string, unknown>): Product {
  const slug = String(raw.slug ?? "");
  const name = String(raw.name ?? "Book");
  const category = String(raw.category ?? "books");
  const author = String(raw.author ?? "");
  const storedPaise = Number(raw.price_paise ?? raw.amountInrPaise);
  const pricePaise = Number.isFinite(storedPaise) && storedPaise >= 0 ? Math.round(storedPaise) : 0;
  const storedMrp = Number(raw.mrp_paise);
  const mrpPaise = Number.isFinite(storedMrp) && storedMrp >= pricePaise ? Math.round(storedMrp) : pricePaise;
  const imageUrl = typeof raw.image_url === "string" && raw.image_url.trim() ? raw.image_url : null;
  const apiImages = Array.isArray(raw.images)
    ? (raw.images as unknown[]).filter((item): item is string => typeof item === "string" && Boolean(item))
    : [];
  const images = imageUrl ? [imageUrl, ...apiImages.filter((image) => image !== imageUrl)] : apiImages;

  return {
    id: String(raw.id ?? slug),
    slug,
    name,
    tagline: String(raw.tagline || ""),
    description: String(raw.description || ""),
    priceUsd: pricePaise / 100 / INR_PER_USD,
    mrpUsd: mrpPaise / 100 / INR_PER_USD,
    price_paise: pricePaise,
    mrp_paise: mrpPaise,
    category,
    author,
    publisher: String(raw.publisher ?? ""),
    isbn: String(raw.isbn ?? ""),
    language: String(raw.language ?? "English"),
    pages: Math.max(0, Math.round(Number(raw.pages) || 0)),
    edition: String(raw.edition ?? ""),
    format: String(raw.format ?? "Paperback"),
    finishes: Array.isArray(raw.finishes) ? (raw.finishes as string[]) : [],
    styles: Array.isArray(raw.styles) ? (raw.styles as string[]) : [],
    lengths: Array.isArray(raw.lengths) ? (raw.lengths as string[]) : [],
    stock: Math.max(0, Math.round(Number(raw.stock) || 0)),
    images: images.length ? images : [makeBookCover(name, author, category)],
    image_url: imageUrl,
    highlight: Boolean(raw.highlight ?? raw.featured),
    featured: Boolean(raw.featured ?? raw.highlight),
    rating: Number(raw.rating ?? 4.8),
    reviews: [],
    benefits: Array.isArray(raw.benefits) && raw.benefits.length
      ? (raw.benefits as string[])
      : ["Carefully packed", "Secure payments", "Pan-India delivery"],
    active: raw.active !== false,
  };
}

/**
 * Reference catalog shown in local development when an old jewelry database is
 * still connected. Slugs match the SQL seed and IDs match the local server seed,
 * keeping local cart and admin checks deterministic.
 */
export const SAMPLE_BOOKS: Product[] = [
  {
    id: "10000000-0000-4000-8000-000000000001",
    slug: "current-affairs-yearbook-2027",
    name: "Current Affairs Yearbook 2027",
    tagline: "One year. Every important event.",
    description: "A month-by-month review of national and international events, schemes, awards, sports, science and the economy.",
    price_paise: 29900,
    mrp_paise: 49900,
    stock: 38,
    category: "current-affairs",
    author: "Satwika Editorial Board",
    publisher: "Satwika Publications",
    isbn: "9788198500101",
    language: "English",
    pages: 512,
    edition: "2027 Edition",
    format: "Paperback",
    featured: true,
    active: true,
  },
  {
    id: "10000000-0000-4000-8000-000000000003",
    slug: "modern-india-and-maharashtra",
    name: "Modern India & Maharashtra",
    tagline: "History, reform and movements in one volume.",
    description: "A chronological guide to modern Indian and Maharashtra history with exam-focused summaries.",
    price_paise: 55500,
    mrp_paise: 94000,
    stock: 14,
    category: "history",
    author: "Samadhan Mahajan",
    publisher: "SM Publications",
    isbn: "9788198500103",
    language: "English",
    pages: 784,
    edition: "11th Edition",
    format: "Paperback",
    featured: true,
    active: true,
  },
  {
    id: "10000000-0000-4000-8000-000000000005",
    slug: "indian-polity-simplified",
    name: "Indian Polity Simplified",
    tagline: "The Constitution explained without the clutter.",
    description: "An accessible guide to the Constitution, Parliament, judiciary, federalism and constitutional bodies.",
    price_paise: 34900,
    mrp_paise: 57500,
    stock: 42,
    category: "polity",
    author: "Ananya Deshpande",
    publisher: "Civic Learning House",
    isbn: "9788198500105",
    language: "English",
    pages: 624,
    edition: "6th Edition",
    format: "Paperback",
    featured: true,
    active: true,
  },
  {
    id: "10000000-0000-4000-8000-000000000007",
    slug: "indian-economy-essentials",
    name: "Indian Economy Essentials",
    tagline: "Concepts, data and policy—connected.",
    description: "Growth, inflation, banking, public finance, agriculture and industry explained with current examples.",
    price_paise: 32600,
    mrp_paise: 54000,
    stock: 22,
    category: "economics",
    author: "Meera Joshi",
    publisher: "Insight Academic",
    isbn: "9788198500107",
    language: "English",
    pages: 496,
    edition: "5th Edition",
    format: "Paperback",
    featured: true,
    active: true,
  },
  {
    id: "10000000-0000-4000-8000-000000000008",
    slug: "geography-through-maps",
    name: "Geography Through Maps",
    tagline: "See the concept. Remember the answer.",
    description: "Physical and Indian geography taught through annotated maps, diagrams and climate charts.",
    price_paise: 31000,
    mrp_paise: 50000,
    stock: 18,
    category: "geography",
    author: "Nikhil More",
    publisher: "Atlas Study Press",
    isbn: "9788198500108",
    language: "English",
    pages: 448,
    edition: "3rd Edition",
    format: "Paperback",
    featured: false,
    active: true,
  },
  {
    id: "10000000-0000-4000-8000-000000000009",
    slug: "mpsc-prelims-master-guide",
    name: "MPSC Prelims Master Guide",
    tagline: "One plan, every General Studies paper.",
    description: "An integrated guide with syllabus mapping, subject summaries, previous-year trends and mock tests.",
    price_paise: 59900,
    mrp_paise: 99900,
    stock: 12,
    category: "competitive-exams",
    author: "Satwika Exam Team",
    publisher: "Satwika Publications",
    isbn: "9788198500109",
    language: "English",
    pages: 960,
    edition: "2027 Edition",
    format: "Paperback",
    featured: true,
    active: true,
  },
].map((row) => mapApiProduct(row));
