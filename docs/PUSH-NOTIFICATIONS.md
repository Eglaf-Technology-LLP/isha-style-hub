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
| Sender | `supabase/functions/send-push/index.ts` (`verify_jwt = true`, service role only) |
| App: register / unregister phone, tap data | `src/lib/push.ts` |
| App: "Turn on notifications?" card, foreground toast | `src/components/PushPrompt.tsx` |
| App: tap opens the order | `linking.getInitialURL` / `subscribe` in `src/navigation.tsx` |
| Android channel `order_updates` | `MainApplication.kt`, `firebase.json` |
| Status-bar icon | `npm run android:notification-icon` (white AB, `drawable-*/ic_notification.png`) |

App behaviour:
- After sign-in (and the Terms), the phone is registered with `register_push_token`. If notifications are not allowed yet, the card is shown once per phone, then the system dialog.
- Sign out: `unregister_push_token`, then the phone's FCM token is deleted.
- Delete account: `push_tokens` rows go with the user (`ON DELETE CASCADE`).
- App open: a toast with the title; bell and orders refresh.
- Dead tokens (app uninstalled) are removed by send-push.

## Set up a Supabase project (stage first, then live)

1. **Vault secrets** used by `invoke_edge_function` exist (SQL editor):
   ```sql
   SELECT name FROM vault.decrypted_secrets WHERE name IN ('project_url', 'service_role_key');
   ```
   Both rows must come back.
2. **Secret** `FIREBASE_SERVICE_ACCOUNT`: Firebase console > Project settings > Service accounts > Generate new private key. Dashboard > Edge Functions > Secrets: paste the whole JSON as the value. Do not commit it or paste it into chat / AI tools. If it leaks: delete that key in Google Cloud > IAM > Service accounts and generate a new one.
3. **Migration**: run `supabase/migrations/20261130120000_push_tokens.sql` (SQL editor, or the CLI).
4. **Function**: `npx supabase functions deploy send-push --project-ref <project ref>`.
5. **Check**: sign in on the app, allow notifications, then:
   ```sql
   SELECT platform, updated_at FROM public.push_tokens ORDER BY updated_at DESC LIMIT 5;
   ```

Projects: stage `eytbtryvrerjayrrczjf` (app testing), live `whycxtnjhdbewgyugfax` (Live-Vendor owners deploy; the mobile app branch does not).

## Test (stage, real Android phone)

1. `APP_ENV = 'stage'` in `src/config.ts` (local only), debug build.
2. Sign in, tap "Turn on". Metro log prints `[push] FCM token ...`.
3. Firebase console > Messaging > New campaign > Notifications > Send test message > paste the token. Checks Firebase alone.
4. Place a COD order on stage: "Order placed" push arrives.
5. Repeat with the app open (toast), in the background and closed (tray). Tap opens the order.
6. Sign out: no more pushes for that account on this phone.
7. Edge function logs (Dashboard > Edge Functions > send-push) show `{ sent, removed }` and any FCM error.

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

- [ ] Live Supabase: steps 1 to 5 above (Live-Vendor owners)
- [ ] `APP_ENV = 'live'`, versionCode bumped
- [ ] Play Console > Data safety: device or other IDs (push token), for app functionality
- [ ] Privacy policy mentions push notifications (website, then `npm run legal:sync`)
