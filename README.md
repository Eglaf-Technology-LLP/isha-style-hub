# AllBoutiqs app (React Native CLI)

The shopper app for Android and iOS. Plain React Native 0.88 (`@react-native-community/cli`, no Expo), React Navigation, Supabase. Same Supabase data, rules and design (maroon, ivory, antique gold; Jost and Playfair Display) as the AllBoutiqs website. The website and the Supabase backend (migrations, edge functions) live on the other branches (`main`, `Live-Vendor`); this branch holds only the app.

## Run

```sh
npm install
npm start                    # Metro, in its own terminal
npm run android              # npx react-native run-android: debug build on an emulator or USB phone
npm run ios                  # Mac only: cd ios && bundle install && bundle exec pod install first (Firebase pinned to 12.10.0 for Xcode 26.0.1: docs/PUSH-NOTIFICATIONS.md)
```

Release builds (JS is bundled by Gradle, no Metro needed):

```sh
npm run apk                  # android/app/build/outputs/apk/release/app-release.apk
npm run aab                  # android/app/build/outputs/bundle/release/app-release.aab (Play Store)
```

Needs JDK 21 (`JAVA_HOME` = Android Studio's `jbr` folder works) and the Android SDK.

Native libraries added on 9 Dec 2026: `react-native-gesture-handler` 3, `react-native-reanimated` 4 with `react-native-worklets` (photo pinch zoom, Home motion; Reanimated 4 needs the New Architecture, which is on) and `react-native-video` 6 (Home banner videos, "Watch & shop"). An app built before them can't run this JavaScript: build again (Android: `cd android && gradlew clean`, then `npm run android` / `npm run aab`; iOS: `cd ios && bundle exec pod install`, then build in Xcode) and send a new version to the stores. `react-native-worklets/plugin` stays the last Babel plugin; after changing Babel, start Metro with `npm start -- --reset-cache`.

Native libraries added on 23 Dec 2026: `react-native-fbsdk-next` 13 (Meta app events, see below), `react-native-html-to-pdf` 1.3 and `react-native-blob-util` 1.2 (Print / Save as PDF). As on 9 Dec: an app built before them can't run this JavaScript, so build again (iOS: `bundle exec pod install` first) and send a new version to the stores.

Release signing: the template signs release builds with the debug key. Before the Play Store, create an upload key once, keep it out of git, set it in `android/app/build.gradle` (`signingConfigs.release`) and never lose it.

### Windows: "Filename longer than 260 characters"

The native C++ build creates very long paths. Once per machine:

1. Windows long paths on: registry `HKLM\SYSTEM\CurrentControlSet\Control\FileSystem\LongPathsEnabled = 1` (admin).
2. A CMake whose `ninja` is 1.12 or newer (the SDK's CMake 3.22.1 ships ninja 1.10.2, which fails). Android Studio: SDK Manager > SDK Tools > Show Package Details > CMake, install the newest; check `<sdk>\cmake\<version>\bin\ninja.exe --version`; then in `android/local.properties`:
   ```
   cmake.dir=C\:/Users/<you>/AppData/Local/Android/Sdk/cmake/<version>
   ```

A short repo path (for example `C:\ab`) also helps.

## Settings

`src/config.ts`: Supabase project, website URL, WhatsApp link. `APP_ENV` picks the database: `live` (keep this in git and in Play Store builds) or `stage` (the stage website's project, for testing orders and Razorpay). These are public values, the same ones the websites ship.

Fonts are in `assets/fonts` (file name = PostScript name, so `fontFamily: 'Jost-Regular'` works on both platforms). After adding one: `npm run link-assets`.

### Meta app events (Facebook SDK)

The app's side of the website's Meta Pixel (`src/lib/metaEvents.ts`): ViewContent (product page), AddToCart (Add to bag, reorder), InitiateCheckout (checkout), Purchase ("Your order is placed", once per order, value = order total in INR), plus the SDK's own app installs and opens. Same events and amounts as the website's `src/lib/metaPixel.ts`. **Off** until the client's Facebook app is set up; while off the SDK is never loaded.

To switch it on (the client gives the App ID and Client token from developers.facebook.com > their app > Settings > Basic / Advanced; the app must be connected to the same Meta Business account and dataset as the website's pixel):
1. `android/app/src/main/res/values/strings.xml`: `facebook_app_id`, `facebook_client_token`.
2. `ios/AllBoutiqs/Info.plist`: `FacebookAppID`, `FacebookClientToken`.
3. `src/config.ts`: `metaAppEvents: true`. Only a build with `APP_ENV = 'live'` sends events, so stage tests never reach Ads Manager.
4. iOS: `bundle exec pod install`, then build. Android: build as usual.
5. Check in Meta Events Manager > the app > Test events while tapping through on a phone.

Before the store release that has this library (even switched off): Google Play Console > App content > **Advertising ID**: "Yes" (Facebook SDK 18.3.0, fixed in `android/build.gradle`, adds the `AD_ID` permission, the Privacy Sandbox `ACCESS_ADSERVICES_*` permissions and the Play install referrer), and update **Data safety** (device IDs, app interactions and purchase history shared with Meta for advertising). App Store Connect: update **App Privacy** the same way. The app doesn't show Apple's tracking (ATT) prompt, so on iOS Meta gets no advertising ID, only aggregated attribution (SKAdNetwork IDs are in Info.plist).

## Code map

| What | Where |
|---|---|
| Navigation: tabs, stack, deep links (`https://allboutiqs.com/product/<id>` opens the app) | `App.tsx`, `src/navigation.tsx` |
| Home, Categories, Boutiques, Wishlist, Profile tabs | `src/screens/*Screen.tsx` |
| Category listing with Sort and Filter, boutique shop | `src/screens/CategoryScreen.tsx`, `StoreScreen.tsx`, `src/components/Listing.tsx` |
| Product page, Search, Bag | `src/screens/ProductScreen.tsx`, `SearchScreen.tsx`, `BagScreen.tsx` |
| Catalogue from the database, a page at a time (website 21806a4): `storefront_listing` (24 per page, filters / sort / counts, "load more" on scroll; the filter screen's Apply (N) asks for counts only), `storefront_summary` (category and boutique counts and covers), `storefront_home` (New, Handpicked, Sale rows), `storefront_related` (More from the boutique, Similar), `storefront_cards` (wishlist); Home banner slides (`hero_slides`) | `src/lib/catalog.ts`, `src/lib/listing.ts`, `src/components/Listing.tsx` |
| Home banner (video slides, Ken Burns, progress bar), boutique boards, top strip; For every occasion, Watch & shop reels, Recently viewed (last 10 pieces opened on this phone) | `src/components/HeroBanner.tsx`, `HomeExtras.tsx`, `HomeSections.tsx`, `src/lib/recentlyViewed.ts` |
| AllBoutiqs' Google reviews: "Rated 4.9 on Google" strip under the Home banner, "Loved by our customers" on Home and the product page, "AllBoutiqs is rated 4.9 on Google" badge on the product page; sample reviews in a stage build (`CONFIG.reviewsDemo`) | `src/components/GoogleReviews.tsx`, `src/lib/googleReviews.ts`, `src/lib/googleReviewsDemo.ts` |
| Policy and info pages (Terms, Privacy, Shipping, Return & Refund, About us, Contact us, FAQ with its Part A / Part B questions) and company details, generated from the website (`allboutiqs.com-Main`) by `npm run legal:sync` | `src/content/legal.ts`, `src/content/company.ts`, `src/screens/LegalScreen.tsx` |
| Complaint form (`submit-complaint` function, ticket number); the website footer's details at the bottom of Profile | `src/screens/ComplaintScreen.tsx`, `src/components/CompanyFooter.tsx` |
| Admin settings the wording follows (return window, shipping charged) | `src/lib/settings.ts` |
| Bag (on the phone) and wishlist (phone + account `wishlists` table when signed in); a customised piece is its own bag line (`lineId`) | `src/lib/stores.ts` |
| Bag line: change the size, colour / customisation / SKU shown | `src/screens/BagScreen.tsx`, `src/lib/cartVariants.ts` |
| Customise this piece: the product's % of the piece's price, measurements and a note (server re-prices it) | `src/lib/customisation.ts`, `src/components/Customiser.tsx` |
| Sold-out size made to order ("When a size sells out": extra ₹ or %, extra days, no COD) or hidden; "Estimated N days" from the server's ship date | `src/lib/soldOutMadeToOrder.ts`, `src/lib/shipsBy.ts`, `src/components/MadeToOrderNote.tsx` |
| Bag and checkout re-check today's prices and stock: a line turns made to order or back, pieces no longer for sale are removed | `src/lib/syncCartPrices.ts` |
| Checkout: server-priced order, Free Delivery, COD fee 3% + GST per boutique part (`shiprocket-cod-charge`), Product value / Customisation charge / GST lines, each piece's rules and the terms note above Pay, no online payment above Rs 5,00,000, late-payment refunds | `src/lib/checkout.ts`, `src/lib/orderAmounts.ts`, `src/lib/gst.ts`, `src/screens/CheckoutScreen.tsx`, `src/components/CheckoutNotes.tsx` |
| Addresses: one form for Saved addresses and "Deliver to", address line 1 at least 10 characters, the first one starts from the profile | `src/components/Form.tsx`, `src/lib/addressLine1.ts`, `src/screens/AddressesScreen.tsx`, `src/components/DeliverTo.tsx` |
| Sign in / Create account: email code (`auth-email-otp` function), mobile code (Supabase SMS), password; customers only | `src/lib/auth.ts`, `src/screens/SignInScreen.tsx` |
| Password: optional field on Create account (saved once the code is right), Forgot password (code, then new password), Set/Change in Profile; min 8 characters, codes keep working | `src/screens/SignInScreen.tsx`, `PasswordScreen.tsx` |
| My profile: name; the email/mobile the account was registered with is locked, the other one is added or changed with a code sent to it and then signs in too (`contact_taken`) | `src/screens/MyProfileScreen.tsx`, `src/lib/auth.ts` |
| Return & Refund only (no exchange, website ed8f1dfa, 4 Dec 2026): returnable pieces in their window, a customised one damaged / wrong within 24 hours, never a piece already in an open request (b54f8eb8); 3 photos each and one optional video (MP4 / MOV, up to 50 MB). Report a problem and "Reported problems" are gone (c1088f03); the unboxing rule at checkout points to Return & Refund | `src/components/ReturnSheet.tsx`, `src/lib/returns.ts`, `src/lib/unboxing.ts`, `src/screens/OrderScreen.tsx` |
| Delete account (App Store 5.1.1(v), Google Play): Profile > Delete account; refused while an order is on its way or a return is open, staff/boutique accounts refused; orders, invoices and payments kept unlinked. `delete_my_account` is on stage since 30 Nov 2026; not on live and not in `Live-Vendor` yet | `src/screens/DeleteAccountScreen.tsx`, `src/lib/account.ts` (`deleteMyAccount`), `supabase/migrations/20261130150000_customer_delete_my_account.sql` |
| Terms consent at sign-up, or once after sign-in (`accept_terms` RPC) | `src/components/ConsentGate.tsx` |
| My orders and order detail: cancel within 24 hours of ordering (full refund to the wallet, or to the original payment less a 5% cancellation fee, GST included, with AllBoutiqs' "Cancellation fee invoice" beside the credit note; website 964895b), the tax invoice also on refunded orders (315df30), returns until `return_window_ends_at` (24 hours after delivery), refund charge 5% + GST only on a COD bank refund, "Paid by UPI / Card / ..." | `src/lib/orders.ts`, `src/lib/returns.ts`, `src/lib/paymentMode.ts`, `src/screens/OrdersScreen.tsx`, `OrderScreen.tsx`, `src/components/OrderActions.tsx`, `ReturnSheet.tsx` |
| Order tracker: "Waiting for boutique confirmation", then every step with date and time; one per boutique part on direct orders | `src/lib/orderStatus.ts`, `src/components/OrderStatusTimeline.tsx` |
| Tax invoice ("Lehnga – XS – Black" lines, the CA-approved footer) and credit notes | `src/screens/InvoiceScreen.tsx`, `src/lib/invoiceLine.ts`, `src/components/CreditNoteSheet.tsx` |
| Print / Save as PDF under the tax invoice (with AllBoutiqs' own invoice on page 2), credit notes, cancellation fee invoice and refund receipt: the website's printed layout as HTML, made into an A4 PDF on the phone; iOS opens the preview (Print, Save to Files), Android keeps it in Downloads/AllBoutiqs and opens it | `src/lib/taxDocsHtml.ts`, `src/lib/taxDocs.ts`, `src/lib/pdf.ts`, `src/components/PdfButton.tsx` |
| Meta (Facebook) app events, off until configured (see Settings) | `src/lib/metaEvents.ts` |
| Product card video: a product whose video is first plays it on its card, muted and looping, while 40% of the card is on screen (at most 2 at once); others show a Video tag | `src/components/ProductCard.tsx`, `src/lib/cardVideo.ts` |
| Dates in words, India time, by hand (Hermes' Intl varies by device): "6 Jan 2027", "17 Nov 2026, 10:13 PM IST" | `src/lib/dates.ts` |
| Supabase backend: migrations and edge functions, copied from `allboutiqs.com-Main` b38e2f2 (30 Nov 2026), plus this app's own migrations 20261130150000 (delete account), 20261130160000 and 20261130170000 (push) | `supabase/` |
| Colours, fonts | `src/theme.ts` |
| App icon, launch screen, deep link filters | `android/app/src/main/res`, `AndroidManifest.xml` |

Screens open by website path: `go('/category/all?sale=1')` from `useGo()` in `src/navigation.tsx`.

## Customers only

The app is for shoppers. A boutique (vendor) or admin account that signs in is signed out straight away with a note to use the website: admins are found with the `has_role` RPC, boutique members in `vendor_members`. There are no seller or admin screens in the app.

## Keeping up with the website

Shopper-side changes on the website are ported here by hand (the website is React for the browser, the app React Native). The live site's branch is `allboutiqs.com-Main` (it took over from `Live-Vendor` on 29 Nov 2026). Last brought up to date with `allboutiqs.com-Main` **b38e2f2 (30 Nov 2026)**: to find what's new since, run `git log b38e2f2..origin/allboutiqs.com-Main` and port what a shopper sees (seller, admin, warehouse and GST-report changes don't apply). Copy `supabase/` over at the same time, keeping this app's own migrations (20261130150000 and later) numbered after the website's.

Work that is still only on the stage branch, `Stage-allboutiqs.com-Main`, is ported too when the user asks for it. Brought up to date with it at **9b19d35 (2 Dec 2026)**: `git log origin/allboutiqs.com-Main..origin/Stage-allboutiqs.com-Main` lists what is stage-only. Ported from there: made to order only above the stock, with the bag's + stopping at the stock or stock + 10 (f3a5785, `src/lib/cartSplit.ts`), and older cancellations' refunds (bba75ba). Its migration `20261202110000_sold_out_split_stock_and_made_to_order.sql` is copied into `supabase/migrations`; the database the app talks to needs it before this build goes out (see below).

Also ported from stage on 8 Dec 2026 (the website's commits of 7-8 Dec that a shopper sees):
- Checkout: no "COD isn't available for <product>" or made-to-order line; Cash on Delivery simply isn't offered then (689763e, 35a928c). Only the PIN code or a boutique still gets a line. `src/screens/CheckoutScreen.tsx`
- Order status words: "Order placed" until the boutique confirms, then "Being prepared"; no "Confirmed by boutique" / "Waiting for boutique confirmation". "Refund within 5-7 working days after approval." under "Refund processing" (ae9d194). `src/lib/orderStatus.ts`, `src/lib/paymentMode.ts`, `src/components/OrderActions.tsx`
- GST and product value to the paisa, as on the tax invoice (6eeb383). `src/lib/orderAmounts.ts`
- Cash on Delivery tax invoice from the moment the order is placed, marked "CASH ON DELIVERY ORDER" (f885b24). `src/lib/orders.ts` (`invoiceState`), `src/screens/InvoiceScreen.tsx`
- Razorpay window: "Order #2A9947D7", capitals like everywhere else (5e2079e). `src/lib/checkout.ts`
- Size guide: the category's "How to measure" picture under the table (ce134ec; Admin > Categories uploads it, `categories.how_to_measure_image_url`, migration `20261208231000`). The category is read with `*`, so the size guide still works on a database without the column; the picture just doesn't show there. `src/lib/productExtras.ts`, `src/components/ProductExtras.tsx`
- No day counts for made to order or customisation (d8d85f72, 9 Dec): no "ships in N days", "N extra days" or "Adds N extra days" on the product page, bag, checkout or order lines. The days still move the Ships by / Delivery by dates, and the product page's delivery check now sends `customised` once a customisation is chosen. Shipping and FAQ texts in `src/content/legal.ts` match. `src/screens/ProductScreen.tsx`, `src/components/Customiser.tsx`, `src/lib/soldOutMadeToOrder.ts`, `src/lib/productExtras.ts`, `src/components/ProductExtras.tsx`
- Only "Delivery by", no "Ships by" (1ca47a9, 9 Dec): the product page's delivery check shows "Delivery by <date>" for the PIN code, or with none just asks for one; checkout's Made to Order line has no "ships by <date>". `src/components/ProductExtras.tsx`, `src/lib/productExtras.ts`, `src/components/CheckoutNotes.tsx` (`src/lib/shipsBy.ts` removed)
- Home like the website's (9 Dec, website `src/pages/Index.tsx` at 1ca47a9): after New arrivals come For every occasion, Handpicked, "Watch & shop" video reels, On sale, budgets and Recently viewed; the banner plays video slides and moves like the website's (Ken Burns, text rising in, a story-style progress bar, 6.5 s a slide). Not the website's "Sell on AllBoutiqs" band (left out on purpose). `src/components/HomeSections.tsx`, `src/components/HeroBanner.tsx`, `src/screens/HomeScreen.tsx`, `src/lib/recentlyViewed.ts`
- Photo zoom the usual phone way (client, 8 Dec): on the product page, spread two fingers on a photo to zoom in (up to 4x around the fingers), pinch to zoom out, and it settles back when they lift; a tap opens full screen, where pinch, double-tap and drag (gliding, stopping at the photo's edge) zoom and move it. Gesture handler + Reanimated, on the UI thread. `src/components/PhotoViewer.tsx` (`PagePhoto`, `PhotoViewer`), `src/screens/ProductScreen.tsx`
- Made to order as the client listed on 8 Dec (website 9e78485, replaces the "no day counts" line above for made to order): the product page has no "Made to order" label; it shows "Estimated N days" (to ship, a chosen customisation included) in the badge, the sold-out note and Availability. Bag, checkout and order lines show "estimated N extra days" again, and checkout's Made to Order line has its "ships by <date>" back. The Delivery date box still shows only "Delivery by"; the customisation's own days stay hidden. `src/screens/ProductScreen.tsx`, `src/lib/shipsBy.ts` (back), `src/components/CheckoutNotes.tsx`, `src/lib/soldOutMadeToOrder.ts`, `src/content/legal.ts`
- The chosen colour's own SKU (website 80bc038): "Product code" and the bag line use the chosen colour / size variant's SKU. `src/lib/catalog.ts` (`ProductVariant.sku`), `src/screens/ProductScreen.tsx`
- Search by SKU and boutique code (website 0697a5a): no app code needed, the search already uses `storefront_listing`; it works once migration `20261209120000_search_sku_and_boutique_code.sql` is on the database the app talks to (live). Search placeholder mentions SKU. `src/screens/SearchScreen.tsx`

No app migration comes with these. But the shared backend must have the stage release of 8 Dec before a Play Store / App Store build with them goes out: `generate-invoice` (f885b24) and `20261208150000_invoice_on_order_placed`, otherwise a COD customer's Tax invoice button opens "The invoice will be ready when this item is shipped". The bell's new wording also arrives only with `20261208130000_customer_bell_no_boutique_wording`.

Also ported from stage on 17 Dec 2026 (the website's commits of 4-17 Dec that a shopper sees; stage was at **9085898**, 17 Dec). All of it is on `allboutiqs.com-Main` (live) too, at **932560d**:
- Return & Refund only, no exchange, no Report a problem (ed8f1dfa, b54f8eb8, c1088f03, 4 Dec; the database refuses a customer's exchange with migration `20261204100000`). `src/components/ReturnSheet.tsx`, `src/lib/returns.ts`, `src/lib/unboxing.ts`
- Boutique cards: the phone banner, else a product photo (a94e33f). Home "More brands" (cbaa879), Shop by budget in maroon with gold frames and "Shop now" (4028024), footer social icons and "WhatsApp us" (8bb8c9a). Sign in always opens on One-time code (fb3bf89). Ready to Ship is a filter, in stock only (c6ae9eb, 8a15345).
- Cancel to the original payment keeps a 5% cancellation fee, GST included, with AllBoutiqs' "Cancellation fee invoice"; the wallet gets it all (964895b; `cancel-order-items` and migration `20261214140000` on the backend). A refunded order keeps its invoice link (315df30).
- 16-17 Dec: no "COD not available" box or checkout line and policy links that look like links (4448ae0); "Made to Order" for the listing type and "Make to order" for a sold-out size the boutique makes, everywhere a shopper reads it (6008382, 54d9416, 6b7fab6); every size of a Made to Order listing can be picked in the bag (2cb9f55).
- Checkout without sign-in (14122c5, c4c0486, 3c7ae39, ef87773, ce0d66e, 9085898): a signed-out shopper checks out in a Supabase anonymous session; once the order is placed, the `guest-checkout` function moves it to the account with that email (else that mobile, else a new account) and the session ends. The order-placed screen names the account. No saved addresses or wallet for a guest; Cash on Delivery unless `platform_settings.guest_cod_enabled` is off. `src/lib/guestCheckout.ts`. The app switches it on only where the server has migration `20261216100000_guest_checkout` (it reads that column; without it, sign-in first as before). Stage and live both have it (migrations `20261216100000`, `20261217130000`, `20261217140000`, the `guest-checkout` function and anonymous sign-ins), checked 17 Dec 2026.
- Not copied: the wording migration `20261217150000_make_to_order_wording` (database error messages); it changes no logic.
- Found on 18 Dec 2026 by comparing the website's code with the app's (all on the live site): "AllBoutiqs" above the tax invoice and credit note, seller's name in the same size (b4fceff); AllBoutiqs' own invoice for the COD fee / shipping under the boutique's (`platform_invoice`) and its credit note when a part is cancelled (5a4e286, `platform_credit_notes`); the wallet on by default with its line under the box; "Paid from your wallet" under the order total; the return sheet's tag rule, customised note and Free Pickup.
- 18 Dec 2026, every customer-side function of the live website checked in code and ported: quantity on the product page (stock + make to order split note); a sold-out size pickable, sizes crossed out by the chosen colour; product video in the gallery (where the boutique placed it, a Watch frame, full screen with sound) and a Video tag on cards; Pay in EMI (`razorpay-payment-methods`, on both projects); payment options in the website's order; order notes; an open payment checked every 5 s for 3 min with Pay disabled meanwhile; coupon detail, Buy now note, editable order email, free-delivery nudge; return requests with bank-details note, photos, video and refund charge; refunds with Razorpay number and receipt; invoice lines (Original for recipient, Boutique / Brand Name, state codes, PAN, Place of supply, reverse charge, Ship to) and link states; cancel sheet and reorder as on the website; review photos and all reviews; Notify me can be stopped; store badges and rating; price range, filter chips, empty states; recently viewed on the account and the product page; profile photo; wallet Shop now; empty-bag category links.

Also ported from stage on 22 Dec 2026: AllBoutiqs' Google reviews (stage **9bd22fe**; website commits 0077d86, 38be6b9, db785c9, 0999d17, e10ad3c, bf3b33b, 8fc785a, 19e3e66, c3d9187, 9bd22fe). Not on `allboutiqs.com-Main` yet.
- Home: a "Rated 4.9 on Google" strip under the banner (a tap scrolls down to the reviews) and "Loved by our customers" after The AllBoutiqs promise: eyebrow "Real reviews from Google", a "Google Reviews" badge (Google's four colours, the G, the rating with "Excellent" / "Very good", yellow stars, "Based on N reviews"; not a link), then the 12 newest reviews of any rating to swipe through: reviewer photo or initial, "3 days ago", stars, text with Read more, up to 4 photo / video squares (+N) that open full screen, "Posted on Google". `src/components/GoogleReviews.tsx`, `src/screens/HomeScreen.tsx`
- Product page: "AllBoutiqs is rated 4.9 on Google" under the choices (the website has it under Buy Now; the app's buttons are in the bottom bar); a tap scrolls down to the same "Loved by our customers" section, which sits after the Grievance Officer note. `src/screens/ProductScreen.tsx`
- No links out to Google Maps and no "Write a review" button (the stage website took them away, c3d9187).
- Data: `storefront_home` -> `google_reviews` and `storefront_summary` -> `google_rating` (migrations `20261218100000`, `20261218110000`, `20261219100000`, filled every 3 hours by the website's `google-reviews-sync` function). Checked 22 Dec 2026: both stage and live already send the keys, but both are `null` (no sync from Google yet), so a live build shows none of it until the client's Google API access is set up. No app migration; the backend files are not copied into `supabase/`.
- Design preview: with `APP_ENV = 'stage'` in `src/config.ts` the app shows the stage website's 20 sample reviews (client's names and text, 4.9 from 20, the shop's own product photos and one reel video), without a "sample" tag, as the stage site does now. A live build never shows them (`CONFIG.reviewsDemo` is `APP_ENV === 'stage'`). Delete `src/lib/googleReviewsDemo.ts` and `reviewsDemo` once real reviews come.

Also done on 23 Dec 2026 (client's points of 22 Dec):
- Card price = the price the product page opens on (website ca5d8e6 on stage, 4a00107 on `allboutiqs.com-Main`): the app's cards already did this (`displayPrice`); the Home "Watch & shop" reels now do too. Checked on live: 0 of 1,168 products show a different card price in the app and on the website.
- Card video like the website's `CardVideo`; Print / Save as PDF; Meta app events (see Code map and Settings).

## Backend (`supabase/`)

Copied from `allboutiqs.com-Main`, which runs on the live project (`allboutiqs-marketplace-live`). It is shared with the website and the seller/admin areas. Deploy backend changes from **one** branch only (today: `allboutiqs.com-Main`) and copy them here, so the two copies don't drift. Never run `supabase db push` from this branch against live without checking it matches `allboutiqs.com-Main`. This app's own pieces (delete account, push notifications) are applied by hand and not recorded in `schema_migrations`; see `docs/PUSH-NOTIFICATIONS.md`.

One migration here comes from `Stage-allboutiqs.com-Main`, not `allboutiqs.com-Main`: `20261202110000_sold_out_split_stock_and_made_to_order.sql` (2 Dec 2026). The app saves a piece that is partly in stock as two order lines, from stock and made to order. Without this migration the database refuses many of those orders ("... is back in stock, so it no longer needs to be made to order") whenever the stock covers the made-to-order pieces (for example 3 in stock and 4 wanted). The website team applies it together with their own change; check that it is on stage before testing and on live before a Play Store / App Store build with this change.

The app uses: `auth-email-otp` (email codes, adding an email), `submit-complaint`, `accept_terms`, `has_role`, `auth_account_exists`, `contact_taken`, and the `products`, `categories`, `vendors`, `hero_slides`, `platform_settings`, `wishlists`, `orders`, `order_items`, `vendor_orders`, `shipments`, `credit_notes`, `credit_note_lines` tables under their row-level security, and `shiprocket-estimate-delivery` for ship and delivery dates.

## Not built yet

- The bag's per-boutique shipping estimate (website `CartShippingEstimate`): it shows only when Admin charges customers for delivery, which is off ("Free Delivery on all orders"). Checkout already charges and shows shipping correctly if it is switched on.
- Different on purpose: the price filter has From / To amount fields instead of the website's slider (a slider needs a new native package); at most 2 card videos play at once (phones have few video decoders; the website has no limit). "Complete the look", AI size finder and virtual try-on are switched off on the website too.
