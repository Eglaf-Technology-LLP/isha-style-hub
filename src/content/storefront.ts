import heroFashion from '../../assets/hero-fashion.jpg';

// Static storefront content (the website's src/content/storefront.ts).
//
// The home page banner slides are edited by admins (Admin > Home Banner,
// table hero_slides). HERO_SLIDES below is only the fallback shown if that
// table can't be read; a slide without a photo shows the maroon design.

export interface HeroSlide {
  id: string;
  eyebrow?: string;
  title?: string;
  // Second line, set in italic.
  titleAccent?: string;
  subtitle?: string;
  // A link without a label makes the whole slide tappable, with no button.
  cta?: { label?: string; href: string };
  secondaryCta?: { label: string; href: string };
  // A URL (or website path), or a photo bundled with the app.
  image?: string | number;
  // Used instead of `image` on phones, for a portrait crop.
  mobileImage?: string;
  // A background video (muted, looping), shown over the photo once it plays.
  video?: string;
  // Where the text sits over the picture.
  align?: 'left' | 'center';
  // Darkening over the picture so white text reads; off for banners whose
  // text is already in the picture. Default on.
  overlay?: boolean;
}

// The website's own copy of the first slide's photo (the hero_slides seed
// points at it); the app shows its bundled copy instead of downloading it.
export const BUNDLED_HERO_IMAGES: Record<string, number> = {
  '/hero/hero-fashion.jpg': heroFashion,
};

export const HERO_SLIDES: HeroSlide[] = [
  {
    id: 'wedding',
    eyebrow: 'The Wedding Edit',
    title: 'Heirlooms in the making,',
    titleAccent: 'for your big day',
    subtitle:
      "Bridal lehengas and festive sarees, hand-picked from India's finest boutiques.",
    cta: { label: 'Shop the edit', href: '/category/lehenga' },
    secondaryCta: { label: 'Explore sarees', href: '/category/sarees' },
    image: heroFashion,
    align: 'left',
  },
  {
    id: 'boutiques',
    eyebrow: 'One address',
    title: "India's boutiques,",
    titleAccent: 'under one roof',
    subtitle:
      "Ethnic, western and party wear from India's best boutiques and designer brands.",
    cta: { label: 'Meet the boutiques', href: '/boutiques' },
    secondaryCta: { label: 'New in', href: '/category/all?sort=newest' },
    align: 'center',
  },
  {
    id: 'made-to-order',
    eyebrow: 'Made for you',
    title: 'Crafted to order,',
    titleAccent: 'finished by hand',
    subtitle:
      'Pieces made the moment you order them - and checked at our quality centre before they reach you.',
    cta: {
      label: 'Shop made to order',
      href: '/category/all?availability=made-to-order',
    },
    align: 'center',
  },
];

// Home "For every occasion" tiles (the website's OCCASIONS): each opens its
// category; a tile shows only when its category has a piece for sale.
export interface OccasionTile {
  label: string;
  categorySlug: string;
  blurb: string;
}

export const OCCASIONS: OccasionTile[] = [
  {
    label: 'Bridal',
    categorySlug: 'bridal-lehenga',
    blurb: 'Lehengas for the big day',
  },
  {
    label: 'Festive',
    categorySlug: 'saree',
    blurb: 'Silks, tissues and drapes',
  },
  {
    label: 'Everyday',
    categorySlug: 'kurta-set',
    blurb: 'Kurta sets that go anywhere',
  },
  {
    label: 'Contemporary',
    categorySlug: 'co-ord-set',
    blurb: 'Dresses and co-ords',
  },
];

// Home "The AllBoutiqs promise" band (the website's PROMISES): each line
// matches how the platform really works (boutique KYC, warehouse quality
// check, doorstep return pickup, COD rules). Keep the copy the same as the
// website's.
export interface StorePromise {
  icon: 'verified' | 'quality' | 'returns' | 'secure';
  title: string;
  text: string;
}

export const PROMISES: StorePromise[] = [
  {
    icon: 'verified',
    title: 'Verified boutiques',
    text: 'Every boutique is checked and verified before it can sell on AllBoutiqs.',
  },
  {
    icon: 'quality',
    title: 'Quality-checked by us',
    text: "Each piece is inspected at our quality centre before it's packed and sent to you.",
  },
  {
    icon: 'returns',
    title: 'Easy returns',
    // Client corrections Part 2, A3.1 (18 Nov 2026): there is no exchange.
    text: 'Return returnable pieces within 24 hours of delivery – picked up from your door.',
  },
  {
    icon: 'secure',
    title: 'Secure payments',
    // Client corrections Part 2, A3.2: EMI is offered at checkout.
    text: 'UPI, cards, EMI and netbanking, with Cash on Delivery on eligible pieces.',
  },
];
