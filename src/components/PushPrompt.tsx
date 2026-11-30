import { useQueryClient } from '@tanstack/react-query';
import { Bell } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Modal, StyleSheet, Text, View } from 'react-native';
import { useSession } from '@/lib/auth';
import {
  askPushPermission,
  markPushAsked,
  onPushTokenChange,
  onPushWhileOpen,
  pushAllowed,
  pushAsked,
  pushSupported,
  registerPushToken,
} from '@/lib/push';
import { colors, fonts } from '@/theme';
import { Button, Eyebrow, Serif, Touch } from './ui';

// Push notifications for the signed-in customer (lib/push.ts):
// - once signed in (and past the Terms), this phone is registered for the
//   account's notices if notifications are allowed;
// - if not, a "Turn on notifications?" card is shown once per phone, before
//   the system's own dialog (which Android 13+ shows only twice, iOS once);
// - a push that arrives while the app is open shows the same system banner
//   as in the background (Android: PushMessagingService.kt), and the bell
//   and orders refresh. Each app start re-registers this phone, which
//   becomes the account's only phone (one FCM token per customer, migration
//   20261130140000).
export function PushPrompt() {
  const ready = useSession(st => st.status === 'signed-in' && !st.needsConsent);
  const userId = useSession(st => st.user?.id ?? null);
  const qc = useQueryClient();
  const [ask, setAsk] = useState(false);

  useEffect(() => {
    if (!ready || !pushSupported) return;
    let live = true;
    (async () => {
      if (await pushAllowed()) registerPushToken();
      else if (!(await pushAsked()) && live) setAsk(true);
    })();
    return () => {
      live = false;
    };
  }, [ready, userId]);

  useEffect(() => {
    if (!ready) return;
    return onPushTokenChange(t => registerPushToken(t));
  }, [ready]);

  useEffect(
    () =>
      onPushWhileOpen(() => {
        qc.invalidateQueries({ queryKey: ['notifications'] });
        qc.invalidateQueries({ queryKey: ['orders'] });
      }),
    [qc],
  );

  const answer = async (turnOn: boolean) => {
    setAsk(false);
    await markPushAsked();
    if (turnOn && (await askPushPermission())) registerPushToken();
  };

  return (
    <Modal
      visible={ask}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={() => answer(false)}
    >
      <View style={styles.scrim}>
        <View style={styles.card}>
          <Bell size={26} color={colors.primary} strokeWidth={1.6} />
          <Eyebrow style={styles.eyebrow}>Order updates</Eyebrow>
          <Serif style={styles.title}>Turn on notifications?</Serif>
          <Text style={styles.body}>
            We'll let you know when your order is confirmed, shipped and
            delivered, and when a refund is done.
          </Text>
          <Button label="Turn on" onPress={() => answer(true)} />
          <Touch style={styles.later} onPress={() => answer(false)}>
            <Text style={styles.laterText}>Not now</Text>
          </Touch>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  scrim: {
    flex: 1,
    backgroundColor: 'rgba(27,22,19,0.55)',
    justifyContent: 'center',
    padding: 20,
  },
  card: { backgroundColor: colors.ivory, padding: 22 },
  eyebrow: { marginTop: 14 },
  title: { fontSize: 26, marginTop: 4, marginBottom: 10 },
  body: {
    fontFamily: fonts.sans,
    fontSize: 14,
    lineHeight: 21,
    color: colors.mutedForeground,
    marginBottom: 20,
  },
  later: { alignSelf: 'center', marginTop: 14 },
  laterText: {
    fontFamily: fonts.sansMedium,
    fontSize: 13,
    color: colors.mutedForeground,
  },
});
