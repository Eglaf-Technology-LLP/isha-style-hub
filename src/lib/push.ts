import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  AuthorizationStatus,
  deleteToken,
  getAPNSToken,
  getInitialNotification,
  getMessaging,
  getToken,
  hasPermission,
  isDeviceRegisteredForRemoteMessages,
  onMessage,
  onNotificationOpenedApp,
  onTokenRefresh,
  registerDeviceForRemoteMessages,
  requestPermission,
  setBackgroundMessageHandler,
  type RemoteMessage,
} from '@react-native-firebase/messaging';
import { PermissionsAndroid, Platform } from 'react-native';
import { supabase } from './supabase';

// Push notifications (Firebase Cloud Messaging, Firebase project
// "allboutiqs"). Every notice in the customer's bell (notifications table) is
// also sent to the phones in push_tokens by the send-push edge function
// (migration 20261130160000_push_tokens). This file registers this phone
// for the signed-in customer and reads the notice a push was opened from.
// The prompt and the listeners are in components/PushPrompt.tsx; opening a
// push goes through `linking` in navigation.tsx.

// iOS: APNs through Firebase (AppDelegate FirebaseApp.configure, Push
// Notifications capability, the APNs key uploaded in Firebase).
const PUSH_PLATFORMS: readonly string[] = ['android', 'ios'];
export const pushSupported = PUSH_PLATFORMS.includes(Platform.OS);

const messaging = () => getMessaging();

// ---------- permission ----------

// Below Android 13 notifications need no permission.
const needsAndroidPermission = () =>
  Platform.OS === 'android' && Number(Platform.Version) >= 33;

export async function pushAllowed(): Promise<boolean> {
  if (!pushSupported) return false;
  if (Platform.OS === 'android') {
    return needsAndroidPermission()
      ? PermissionsAndroid.check(
          PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS,
        )
      : true;
  }
  const s = await hasPermission(messaging());
  return (
    s === AuthorizationStatus.AUTHORIZED ||
    s === AuthorizationStatus.PROVISIONAL
  );
}

// The system's own permission dialog.
export async function askPushPermission(): Promise<boolean> {
  if (!pushSupported) return false;
  if (Platform.OS === 'android') {
    if (!needsAndroidPermission()) return true;
    const r = await PermissionsAndroid.request(
      PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS,
    );
    return r === PermissionsAndroid.RESULTS.GRANTED;
  }
  const s = await requestPermission(messaging());
  return (
    s === AuthorizationStatus.AUTHORIZED ||
    s === AuthorizationStatus.PROVISIONAL
  );
}

// Our "Turn on notifications?" card is shown once per phone.
const ASKED_KEY = 'push.asked';
export const pushAsked = async () =>
  (await AsyncStorage.getItem(ASKED_KEY).catch(() => null)) === '1';
export const markPushAsked = () =>
  AsyncStorage.setItem(ASKED_KEY, '1').catch(() => undefined);

// ---------- this phone <-> the signed-in account ----------

let registered: string | null = null;

// iOS: Firebase gives an FCM token only once Apple has given the phone its
// APNs token, which comes a moment after the app starts (React Native
// Firebase registers with Apple at launch). Wait up to 10 seconds for it,
// so the first getToken doesn't fail; a token that comes later still
// arrives through onPushTokenChange.
async function apnsReady() {
  if (Platform.OS !== 'ios') return;
  const m = messaging();
  if (!isDeviceRegisteredForRemoteMessages(m)) {
    await registerDeviceForRemoteMessages(m).catch(() => undefined);
  }
  for (let i = 0; i < 20; i++) {
    if (await getAPNSToken(m).catch(() => null)) return;
    await new Promise<void>(resolve => setTimeout(() => resolve(), 500));
  }
}

// This phone gets the signed-in customer's notices from now on (the
// database moves a phone over to whoever signed in on it last). One FCM
// token per customer (migration 20261130170000): registering replaces the
// account's other phones, so a token left by an app deleted without signing
// out goes as soon as the customer signs in again anywhere.
export async function registerPushToken(token?: string) {
  if (!pushSupported) return;
  try {
    if (!token) await apnsReady();
    const t = token ?? (await getToken(messaging()));
    const { error } = await supabase.rpc('register_push_token', {
      _token: t,
      _platform: Platform.OS,
    });
    if (error) throw error;
    registered = t;
    // For Firebase Console > Messaging > "Send test message".
    if (__DEV__) console.log('[push] FCM token', t);
  } catch (e) {
    if (__DEV__) console.warn('[push] register failed', e);
  }
}

// Signing out: this phone stops getting the account's notices. Needs the
// session, so it runs before supabase.auth.signOut (lib/auth.ts), and never
// holds sign-out up for more than 3 seconds. The phone's token is replaced
// too, so a row left behind offline only points at a dead token (send-push
// removes those).
export async function unregisterPushToken() {
  const t = registered;
  if (!pushSupported || !t) return;
  registered = null;
  await Promise.race([
    supabase.rpc('unregister_push_token', { _token: t }),
    new Promise<void>(resolve => setTimeout(() => resolve(), 3000)),
  ]).catch(() => undefined);
  deleteToken(messaging()).catch(() => undefined);
}

export function onPushTokenChange(cb: (token: string) => void) {
  if (!pushSupported) return () => {};
  return onTokenRefresh(messaging(), cb);
}

// ---------- incoming pushes ----------

// index.js, before the app registers. A push that arrives while the app is
// closed or in the background is shown by the phone itself (Android, iOS).
export function setPushBackgroundHandler() {
  if (!pushSupported) return;
  setBackgroundMessageHandler(messaging(), async () => undefined);
}

// A push while the app is open. Its banner is shown natively, the same as
// in the background: Android by PushMessagingService.kt; iOS by
// firebase.json messaging_ios_foreground_presentation_options.
// Show it from one place only - adding a JS banner here too would show it
// twice. This callback only refreshes what's on screen.
export function onPushWhileOpen(cb: (title: string | null) => void) {
  if (!pushSupported) return () => {};
  return onMessage(messaging(), m => cb(m.notification?.title ?? null));
}

// What send-push puts in a push: the bell notice and its link.
export interface PushData {
  notificationId: string | null;
  link: string | null;
}

function pushData(m: RemoteMessage | null): PushData | null {
  if (!m) return null;
  const str = (v: unknown) => (typeof v === 'string' && v ? v : null);
  return {
    notificationId: str(m.data?.notification_id),
    link: str(m.data?.link_url),
  };
}

// The push the app was started from (it was closed).
export async function initialPush(): Promise<PushData | null> {
  if (!pushSupported) return null;
  return pushData(await getInitialNotification(messaging()).catch(() => null));
}

// A push tapped while the app was in the background.
export function onPushOpened(cb: (d: PushData) => void) {
  if (!pushSupported) return () => {};
  return onNotificationOpenedApp(messaging(), m => {
    const d = pushData(m);
    if (d) cb(d);
  });
}

// Opening a push reads its notice, as tapping it in the bell does.
export function markPushRead(notificationId: string) {
  supabase
    .from('notifications')
    .update({ read_at: new Date().toISOString() })
    .eq('id', notificationId)
    .is('read_at', null)
    .then(
      () => undefined,
      () => undefined,
    );
}
