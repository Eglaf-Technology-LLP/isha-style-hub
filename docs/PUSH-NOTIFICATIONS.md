# Push notifications (mobile app)

Firebase Cloud Messaging, Firebase project `allboutiqs` (Spark plan, Analytics off).
Status: **Android done in code; iOS pending** (needs the APNs key, see below).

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
| Table, RPCs, trigger | `supabase/migrations/20261130120000_push_tokens.sql` |
| One FCM token per customer | `supabase/migrations/20261130140000_push_one_token_per_user.sql` |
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
3. **Migrations**, in this order: `supabase/migrations/20261130120000_push_tokens.sql`, then `20261130140000_push_one_token_per_user.sql` (SQL editor, or the CLI). Stage has both (30 Nov 2026).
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

## iOS (pending)

Needs from the Apple Developer account (Team `75573M2V32`):
1. Keys > "+" > Apple Push Notifications service (APNs), Sandbox & Production. Download the `.p8` (one time only), note the Key ID.
2. Firebase > Project settings > Cloud Messaging > Apple app > upload the `.p8`, Key ID, Team ID.
3. Xcode > AllBoutiqs target > Signing & Capabilities: + Push Notifications, + Background Modes > Remote notifications.

Then in code:
- add `ios/AllBoutiqs/GoogleService-Info.plist` to the Xcode target;
- remove the `ios: null` entries in `react-native.config.js` and add `'ios'` to `PUSH_PLATFORMS` in `src/lib/push.ts`;
- Podfile: `use_frameworks! :linkage => :static` and `$RNFirebaseAsStaticFramework = true`, then `pod install`;
- `AppDelegate.swift`: `import FirebaseCore` and `FirebaseApp.configure()`.

## Go-live checklist

- [x] Live Supabase: send-push deployed, both migrations, Vault secrets (30 Nov 2026)
- [x] Live Supabase: secret `FIREBASE_SERVICE_ACCOUNT` (30 Nov 2026)
- [ ] Rotate the Firebase service-account key (the one set on 30 Nov was shared in a chat)
- [ ] `APP_ENV = 'live'`, versionCode bumped
- [ ] Play Console > Data safety: device or other IDs (push token), for app functionality
- [ ] Privacy policy mentions push notifications (website, then `npm run legal:sync`)
