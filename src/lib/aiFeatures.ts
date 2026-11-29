// AI shopping helpers on the product page, hidden for now (2026-10-16) -
// the components (SizeRecommender, VirtualTryOn) and their edge functions
// are kept. Set to true to show them again.
export const AI_SIZE_FINDER_ENABLED = false; // "Find my size with AI"
export const VIRTUAL_TRY_ON_ENABLED = false; // "Virtual Try-On"
// "Complete the look" (AI stylist picks under the product). Its edge
// function needs GEMINI_API_KEY, which live doesn't have, so every product
// page got a 500 in the console (29 Nov 2026). Off until the key is set.
export const COMPLETE_THE_LOOK_ENABLED = false;
