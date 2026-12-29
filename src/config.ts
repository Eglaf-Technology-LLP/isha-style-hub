import { COMPANY } from '@/content/company';

// Public settings, the same values the website ships in its JS bundle (data
// access is guarded by Supabase row-level security, not by hiding these).

// Which database the app talks to. Keep 'live' in git and in every Play Store
// build; set 'stage' only on your machine to test (orders, Razorpay) there.
const APP_ENV: 'live' | 'stage' = 'live';


const SUPABASE = {
  // allboutiqs-marketplace-live (Live-Vendor / allboutiqs.com-Main netlify.toml)
  live: {
    url: 'https://whycxtnjhdbewgyugfax.supabase.co',
    key: 'sb_publishable_lXOgH0JPjvNKns9AkzuW8A_ad7UCdw6',
  },
  // Stage website's project (Stage-allboutiqs.com-Main netlify.toml, 24 Nov 2026)
  stage: {
    url: 'https://eytbtryvrerjayrrczjf.supabase.co',
    key: 'sb_publishable_RewgMacXsXjHLZwqXvio6A__fBsWqhM',
  },
} as const;

export const CONFIG = {
  appEnv: APP_ENV,
  supabaseUrl: SUPABASE[APP_ENV].url,
  supabaseKey: SUPABASE[APP_ENV].key,
  siteUrl: 'https://allboutiqs.com',
  // Shop photos and videos on Cloudflare R2 (live website's
  // VITE_MEDIA_BASE_URL). A photo there has smaller copies made at upload
  // (src/lib/photo.ts). Stage has no R2: its photos are on Supabase Storage
  // and stay as they are.
  mediaBaseUrl: 'https://media.allboutiqs.com',
  // Customer care, as shown on the website (its src/lib/company.ts, copied
  // to src/content/company.ts by npm run legal:sync).
  whatsappUrl: COMPANY.whatsappUrl,
  supportEmail: COMPANY.supportEmail,
  supportPhone: COMPANY.supportPhone,
  whatsapp: COMPANY.whatsapp,
  // Google reviews design preview (src/lib/googleReviewsDemo.ts): 20 sample
  // reviews and a sample 4.9 rating, as the stage website shows them. Only
  // in a stage build: a live (Play Store / App Store) build shows real
  // Google reviews only, and nothing until the first sync.
  // reviewsDemo: (APP_ENV as string) === 'stage',
    reviewsDemo: true,
  // Meta (Facebook) app events for Ads Manager (src/lib/metaEvents.ts), the
  // app's side of the website's Meta Pixel. Off until the client's Facebook
  // app ID and client token are in android/app/src/main/res/values/
  // strings.xml and ios/AllBoutiqs/Info.plist (README, "Meta app events");
  // then true. Only a live build sends events.
  metaAppEvents: false as boolean,
} as const;
