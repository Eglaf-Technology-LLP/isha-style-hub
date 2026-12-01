import heroFashion from "@/assets/hero-fashion.jpg";

// Static storefront content: curated tiles and brand copy. Everything here
// is editorial - products, categories and boutiques always come live from
// the database.
//
// The home page hero slides are edited by admins (Admin > Home Banner,
// table hero_slides). HERO_SLIDES below is only the fallback shown if that
// table can't be read; anything without an image falls back to the on-brand
// pattern design.

export interface HeroSlide {
  id: string;
  eyebrow?: string;
  title?: string;
  // Second line, set in italic.
  titleAccent?: string;
  subtitle?: string;
  // A link without a label makes the whole slide clickable, with no button.
  cta?: { label?: string; href: string };
  secondaryCta?: { label: string; href: string };
  image?: string;
  // Used instead of `image` on phones, for a portrait crop.
  mobileImage?: string;
  // Optional muted, looping background video (mp4); the image is its poster.
  video?: string;
  // Where the text sits over the picture.
  align?: "left" | "center";
  // Darkening over the picture so white text reads; off for banners whose
  // text is already in the picture. Default on.
  overlay?: boolean;
}

export const HERO_SLIDES: HeroSlide[] = [
  {
    id: "wedding",
    eyebrow: "The Wedding Edit",
    title: "Heirlooms in the making,",
    titleAccent: "for your big day",
    subtitle: "Bridal lehengas and festive sarees, hand-picked from India's finest boutiques.",
    cta: { label: "Shop the edit", href: "/category/lehenga" },
    secondaryCta: { label: "Explore sarees", href: "/category/sarees" },
    image: heroFashion,
    align: "left",
  },
  {
    id: "boutiques",
    eyebrow: "One address",
    title: "India's boutiques,",
    titleAccent: "under one roof",
    subtitle: "Ethnic, western and party wear from India's best boutiques and designer brands.",
    cta: { label: "Meet the boutiques", href: "/boutiques" },
    secondaryCta: { label: "New in", href: "/category/all?sort=newest" },
    align: "center",
  },
  {
    id: "made-to-order",
    eyebrow: "Made for you",
    title: "Crafted to order,",
    titleAccent: "finished by hand",
    subtitle: "Pieces made the moment you order them - and checked at our quality centre before they reach you.",
    cta: { label: "Shop made to order", href: "/category/all?availability=made-to-order" },
    align: "center",
  },
];

// "For every occasion" - each tile opens a category (by its slug). A tile
// shows the category's own image, else a product photo from it, else the
// pattern design. Tiles whose category doesn't exist or has no live piece
// are skipped. The slugs are the v11 listing-sheet categories (client,
// 29 Nov 2026) - the older lehenga / sarees / kurti / western-wear ones are
// empty.
export interface OccasionTile {
  label: string;
  categorySlug: string;
  blurb: string;
}

export const OCCASIONS: OccasionTile[] = [
  { label: "Bridal", categorySlug: "bridal-lehenga", blurb: "Lehengas for the big day" },
  { label: "Festive", categorySlug: "saree", blurb: "Silks, tissues and drapes" },
  { label: "Everyday", categorySlug: "kurta-set", blurb: "Kurta sets that go anywhere" },
  { label: "Contemporary", categorySlug: "co-ord-set", blurb: "Dresses and co-ords" },
];

export interface BudgetTile {
  label: string;
  note: string;
  min?: number;
  max?: number;
}

// Home "Shop by budget" tiles, the price buttons in the shop filters and
// the first price link in the header menu (client, 30 Nov 2026). A
// no-break space ( ) before each dash, so a range that wraps always
// breaks after the dash, never before it.
export const BUDGETS: BudgetTile[] = [
  { label: "Up to ₹5,999", note: "Everyday finds", max: 5999 },
  { label: "₹6,000 – ₹19,999", note: "Festive favourites", min: 6000, max: 19999 },
  { label: "₹20,000 – ₹49,999", note: "Occasion wear", min: 20000, max: 49999 },
  { label: "₹50,000 & above", note: "Luxe & bridal", min: 50000 },
];

export function budgetHref(b: BudgetTile): string {
  const params = new URLSearchParams();
  if (b.min) params.set("min", String(b.min));
  if (b.max) params.set("max", String(b.max));
  return `/category/all?${params.toString()}`;
}

// What AllBoutiqs promises - each line matches how the platform really works
// (boutique KYC, warehouse quality check, doorstep return pickup, COD rules).
export const PROMISES = [
  {
    icon: "verified",
    title: "Verified boutiques",
    text: "Every boutique is checked and verified before it can sell on AllBoutiqs.",
  },
  {
    icon: "quality",
    title: "Quality-checked by us",
    text: "Each piece is inspected at our quality centre before it's packed and sent to you.",
  },
  {
    icon: "returns",
    title: "Easy returns",
    // Client corrections Part 2, A3.1 (18 Nov 2026): there is no exchange.
    text: "Return returnable pieces within 24 hours of delivery – picked up from your door.",
  },
  {
    icon: "secure",
    title: "Secure payments",
    // Client corrections Part 2, A3.2: EMI is offered at checkout.
    text: "UPI, cards, EMI and netbanking, with Cash on Delivery on eligible pieces.",
  },
] as const;

// Only the quality line (client corrections, 15 Nov 2026, 2.1 point 1).
export function announcementMessages(): string[] {
  return ["Every piece quality-checked before it ships"];
}

export const POPULAR_SEARCHES = ["Lehenga", "Silk saree", "Kurti set", "Co-ord", "Banarasi", "Anarkali"];
