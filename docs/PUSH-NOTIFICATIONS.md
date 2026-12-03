# Push notifications (mobile app)

Firebase Cloud Messaging, Firebase project `allboutiqs` (Spark plan, Analytics off).
Status: **Android done; iOS done in code (2 Dec 2026)**, still needs the APNs key in Firebase and a test on a real iPhone (see iOS below).

## How it works

```
any notify_* trigger / edge function
  -> INSERT public.notifications            (the bell, unchanged)
  -> trigger push_new_notification           (only if the user has a phone in push_tokens)
  -> invoke_edge_function('send-push')       (pg_net, Vault secrets, as for the emails)
  -> send-push: FCM HTTP v1                  (service account secret)
  -> phone: tray notification; tap opens the order and marks the notice read
```

Every bell notice is pushed. Nothing in the existing notification code changes.
Boutique and admin notices are not pushed (they use the website, no phone registered).

| Piece | File |
|---|---|
| Table, RPCs, trigger | `supabase/migrations/20261130160000_push_tokens.sql` |
| One FCM token per customer | `supabase/migrations/20261130170000_push_one_token_per_user.sql` |
| Sender | `supabase/functions/send-push/index.ts` (`verify_jwt = true`, service role only) |
| App: register / unregister phone, tap data | `src/lib/push.ts` |
| App: "Turn on notifications?" card, refresh on a push while open | `src/components/PushPrompt.tsx` |
| Android: the banner while the app is open | `android/.../PushMessagingService.kt` (replaces React Native Firebase's service in `AndroidManifest.xml`) |
| App: tap opens the order | `linking.getInitialURL` / `subscribe` in `src/navigation.tsx` |
| Android channel `order_updates` | `MainApplication.kt`, `firebase.json` |
| Status-bar icon | `npm run android:notification-icon` (white AB, `drawable-*/ic_notification.png`) |

App behaviour:
- After sign-in (and the Terms), and on every app start, the phone is registered with `register_push_token`. If notifications are not allowed yet, the card is shown once per phone, then the system dialog.
- **One FCM token per customer** (30 Nov 2026): registering replaces the customer's other tokens; the database allows one row per customer (`push_tokens_one_per_user`). A customer on two phones gets pushes only on the one that opened the app last. A phone moves to whoever signed in on it last.
- Sign out: `unregister_push_token`, then the phone's FCM token is deleted.
- App deleted without signing out: its token is replaced the next time the customer signs in anywhere; until then send-push removes it once FCM reports it dead.
- Delete account: `push_tokens` rows go with the user (`ON DELETE CASCADE`).
- App open: the same system banner as in the background and when closed (Android: `PushMessagingService.kt`, channel `order_updates`, white AB icon, maroon); tap opens the order. Bell and orders refresh. iOS later: `messaging_ios_foreground_presentation_options` in `firebase.json` shows it natively - show the banner from one place only, never also from JS.
- Dead tokens (app uninstalled) are removed by send-push.

## Set up a Supabase project (stage first, then live)

1. **Vault secrets** used by `invoke_edge_function` exist (SQL editor):
   ```sql
   SELECT name FROM vault.decrypted_secrets WHERE name IN ('project_url', 'service_role_key');
   ```
   Both rows must come back.
2. **Secret** `FIREBASE_SERVICE_ACCOUNT`: Firebase console > Project settings > Service accounts > Generate new private key. Dashboard > Edge Functions > Secrets: paste the whole JSON as the value. Do not commit it or paste it into chat / AI tools. If it leaks: delete that key in Google Cloud > IAM > Service accounts and generate a new one.
3. **Migrations**, in this order: `supabase/migrations/20261130160000_push_tokens.sql`, then `20261130170000_push_one_token_per_user.sql` (SQL editor, or the CLI). Stage has both (30 Nov 2026).
4. **Function**: `npx supabase functions deploy send-push --project-ref <project ref>`.
5. **Check**: sign in on the app, allow notifications, then:
   ```sql
   SELECT platform, updated_at FROM public.push_tokens ORDER BY updated_at DESC LIMIT 5;
   ```

Projects: stage `eytbtryvrerjayrrczjf` (app testing), live `whycxtnjhdbewgyugfax`.

Done on 30 Nov 2026 (live at the user's request): stage and live both have send-push and both migrations, and the Vault secrets. Both have `FIREBASE_SERVICE_ACCOUNT` (live set 30 Nov 2026; that key was pasted into a chat, so rotate it: step 2, then delete the old key in Google Cloud). The two migrations are not recorded in `supabase_migrations.schema_migrations` (they are not in the website repo). send-push and these migrations live only in this branch: a website deploy with `functions deploy --prune` would delete send-push.

## Test (stage, real Android phone)

1. `APP_ENV = 'stage'` in `src/config.ts` (local only), debug build.
2. Sign in, tap "Turn on". Metro log prints `[push] FCM token ...`.
3. Firebase console > Messaging > New campaign > Notifications > Send test message > paste the token. Checks Firebase alone.
4. Place a COD order on stage: "Order placed" push arrives.
5. Repeat with the app open, in the background and closed: the same banner each time. Tap opens the order.
6. Sign out: no more pushes for that account on this phone.
7. Same account on a second phone (or reinstall without signing out): after it opens the app, only that phone gets pushes (`SELECT count(*) FROM push_tokens WHERE user_id = '<id>'` is 1).
8. Edge function logs (Dashboard > Edge Functions > send-push) show `{ sent, removed }` and any FCM error.

## iOS

Done in code (2 Dec 2026):
- `ios/AllBoutiqs/GoogleService-Info.plist` (Firebase iOS app `com.allboutiqs.marketplace`) is in the Xcode target's resources.
- `AppDelegate.swift`: `import FirebaseCore`, `FirebaseApp.configure()`.
- `AllBoutiqs.entitlements` (`aps-environment`, set as `CODE_SIGN_ENTITLEMENTS`) and `UIBackgroundModes` > `remote-notification` in `Info.plist`: the Push Notifications and Background Modes > Remote notifications capabilities.
- Podfile: `use_frameworks! :linkage => :dynamic`. React Native Firebase 27 gets the Firebase iOS SDK (13+) through Swift Package Manager, which refuses static linkage; `pod install` adds the SPM package and the `[RNFB]` build phases. (Not `:static` / `$RNFirebaseAsStaticFramework`: that was the advice for older versions.)
- `react-native.config.js` no longer leaves Firebase out of iOS; `PUSH_PLATFORMS` in `src/lib/push.ts` has `'ios'`.
- `src/lib/push.ts` waits up to 10 s for the APNs token before the first `getToken` (on iOS, Firebase has no FCM token until Apple gives one).
- Banner while the app is open: `messaging_ios_foreground_presentation_options` in `firebase.json` (native; nothing in JS). send-push already sends `apns.payload.aps` (sound, badge).

**Firebase iOS SDK pinned to 12.10.0** (3 Dec 2026), because the build Mac has Xcode 26.0.1 and the user chose not to update it. React Native Firebase 27.1.1 asks for Firebase 13.1.1, but Firebase 12.12+ and 13 need Xcode 26.2 / Swift 6.2.3 (Xcode shows "Missing package product 'FirebaseCore'"). 12.10.0 is the newest that builds with Xcode 26.0.1 (React Native Firebase itself went back to it after 12.11 crashed at start-up).
- `ios/Podfile`: `$FirebaseSDKVersion = '12.10.0'`.
- `ios/FirebaseMessaging12Compat.h`, force-included into the RNFBMessaging pod only (Podfile `post_install`, `OTHER_CFLAGS -include`): React Native Firebase 27's messaging calls three Firebase 13 functions (installation-ID `isInstallationIdEnabled`, `registerWithCompletion:`, `unregisterWithCompletion:`) and passes on two Firebase 13 delegate callbacks. The header declares them so RNFBMessaging compiles, and adds the three functions to `FIRMessaging` at load if missing (installation ID off; register/unregister fail with an error), so the start-up constants don't crash. This app uses the FCM token, not installation IDs. Nothing in `node_modules` is changed.
- Checked on 3 Dec 2026 without an app build: every Firebase class React Native Firebase uses exists in 12.10.0 (Core public headers unchanged; only `FIRMessaging.h` gained the functions above); a file with React Native Firebase's exact calls compiles against the 12.10.0 headers with the header (ObjC, ObjC++, simulator and device, Clang modules) and fails without it; the stand-ins answer as intended at run time.
- **Once Xcode is 26.2 or later**: delete the `$FirebaseSDKVersion` line, the `post_install` block that names the header and `ios/FirebaseMessaging12Compat.h`, then `cd ios && pod install` (back to 13.1.1).

Still to do, in the Apple Developer account (Team `75573M2V32`) and Firebase:
1. developer.apple.com > Certificates, Identifiers & Profiles > Keys > "+": name it, tick Apple Push Notifications service (APNs), environment Sandbox & Production. Download the `.p8` (only once), note the Key ID.
2. Firebase console > Project settings > Cloud Messaging > Apple app configuration (`com.allboutiqs.marketplace`) > APNs Authentication Key > Upload: the `.p8`, Key ID, Team ID `75573M2V32`.
3. Xcode > AllBoutiqs target > Signing & Capabilities: check that Push Notifications and Background Modes (Remote notifications ticked) show and that signing has no error (automatic signing turns Push on for the App ID).

Test on a real iPhone (the simulator gets no APNs token): `npm start`, Xcode > Run on the phone, sign in, Turn on > Allow. Metro prints `[push] FCM token ...`; then the Android test steps above (Firebase test message, a stage COD order, app open / background / closed, tap opens the order).

An App Store / TestFlight build uses the production APNs environment by itself (Xcode signs the archive with the distribution profile); the same `.p8` key covers both.

## Go-live checklist

- [x] Live Supabase: send-push deployed, both migrations, Vault secrets (30 Nov 2026)
- [x] Live Supabase: secret `FIREBASE_SERVICE_ACCOUNT` (30 Nov 2026)
- [ ] Rotate the Firebase service-account key (the one set on 30 Nov was shared in a chat)
- [ ] `APP_ENV = 'live'`, versionCode bumped
- [ ] Play Console > Data safety: device or other IDs (push token), for app functionality
- [ ] Privacy policy mentions push notifications (website, then `npm run legal:sync`)
- [ ] iOS: APNs key in Firebase, tested on a real iPhone; App Store Connect > App Privacy: device ID (push token), app functionality
