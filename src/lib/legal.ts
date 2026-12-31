// AllBoutiqs' policy pages. LEGAL_UPDATED is the date shown on the Privacy
// Policy, the customer Terms & Conditions and the Return & Refund Policy
// (part of those terms), and the version a customer accepts
// (profiles.terms_version) - change it whenever their text changes.
export const LEGAL_UPDATED = "2026-12-31";

// The client's version numbers of those three documents (December 2026).
export const CUSTOMER_TERMS_VERSION = "2.3";
export const RETURN_POLICY_VERSION = "2.2";
export const PRIVACY_POLICY_VERSION = "2.3";

// The Terms & Working Process for boutiques (client's Version 2.6, December
// 2026). SELLER_TERMS_UPDATED is the version a seller accepts
// (profiles.seller_terms_version, vendor_kyc.terms_version) - change both
// whenever its text changes.
export const SELLER_TERMS_VERSION = "2.6";
export const SELLER_TERMS_UPDATED = "2026-12-31";

// The FAQ for customers and boutiques (client's Version 1.3, December 2026).
export const FAQ_VERSION = "1.3";

// Every page here is open to everyone - staff in staff-only mode, and
// visitors who haven't accepted the terms yet (ConsentGate).
export const LEGAL_PATHS = {
  privacy: "/privacy-policy",
  terms: "/terms",
  sellerTerms: "/seller-terms",
  // Footer pages (client corrections, 15 Nov 2026). The Shipping Policy isn't
  // part of what a customer or seller accepts, so it carries its own date.
  shipping: "/shipping-policy",
  returns: "/return-refund-policy",
  about: "/about-us",
  contact: "/contact-us",
  faq: "/faq",
} as const;

// Date shown on the Shipping Policy.
export const STORE_POLICIES_UPDATED = "2026-11-16";
