import { useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { AppHeader } from '@/components/AppHeader';
import { Button, Eyebrow, Sans, Serif, Touch } from '@/components/ui';
import { deleteMyAccount, useWallet } from '@/lib/account';
import { userContact, useSession } from '@/lib/auth';
import { formatINR } from '@/lib/format';
import { toast } from '@/lib/toast';
import { useGo } from '@/navigation';
import { colors, fonts } from '@/theme';

const DELETED = [
  'Your sign-in: email, mobile number and password',
  'Your profile and saved addresses',
  'Your wishlist, reviews and notifications',
  'Loyalty points and membership',
];

const KEPT = [
  'Orders, invoices, payments and refunds, as tax and consumer law require. They are no longer linked to an account.',
];

// The customer deletes their own account (App Store 5.1.1(v), Google Play).
// Opened from Profile. The work is done by delete_my_account in the
// database (src/lib/account.ts deleteMyAccount).
export default function DeleteAccountScreen() {
  const go = useGo();
  const user = useSession(st => st.user);
  const wallet = useWallet();
  const balance = wallet.data?.balance ?? 0;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async () => {
    setBusy(true);
    setError(null);
    const r = await deleteMyAccount();
    setBusy(false);
    if (r.error) return setError(r.error);
    toast('Your account has been deleted', { important: true });
  };

  const confirm = () =>
    Alert.alert(
      'Delete your account?',
      balance > 0
        ? `This can't be undone. Your wallet balance of ${formatINR(
            balance,
          )} will be lost.`
        : "This can't be undone.",
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: run },
      ],
    );

  return (
    <View style={styles.flex}>
      <AppHeader back title="Delete account" />
      <ScrollView contentContainerStyle={styles.body}>
        <Eyebrow>Your account</Eyebrow>
        <Serif style={styles.title}>Delete your account</Serif>
        <Sans style={styles.hint}>
          This permanently deletes the AllBoutiqs account for{' '}
          <Text style={styles.strong}>{userContact(user)}</Text>. You can't undo
          this.
        </Sans>

        <Text style={styles.label}>What is deleted</Text>
        {DELETED.map(line => (
          <Sans key={line} style={styles.item}>
            {'•'} {line}
          </Sans>
        ))}

        <Text style={[styles.label, styles.gap]}>What we keep</Text>
        {KEPT.map(line => (
          <Sans key={line} style={styles.item}>
            {'•'} {line}
          </Sans>
        ))}

        {balance > 0 ? (
          <View style={styles.warn}>
            <Sans style={styles.warnText}>
              You have <Text style={styles.strong}>{formatINR(balance)}</Text>{' '}
              in your AllBoutiqs Wallet. It will be lost when the account is
              deleted.
            </Sans>
          </View>
        ) : null}

        <Sans style={[styles.hint, styles.gap]}>
          You can delete your account once no order is on its way and no return
          is open.
        </Sans>

        {error ? <Text style={styles.error}>{error}</Text> : null}
        <Button
          label={busy ? 'Deleting...' : 'Delete my account'}
          onPress={confirm}
          disabled={busy}
          style={busy ? undefined : styles.danger}
        />
        <Touch style={styles.help} onPress={() => go('/contact-us')}>
          <Text style={styles.helpText}>Questions? Contact us</Text>
        </Touch>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: colors.background },
  body: { padding: 20, paddingBottom: 40 },
  title: { fontSize: 28, marginTop: 6, marginBottom: 10 },
  hint: { color: colors.mutedForeground, lineHeight: 21, marginBottom: 20 },
  strong: { fontFamily: fonts.sansSemi, color: colors.foreground },
  label: {
    fontFamily: fonts.sansMedium,
    fontSize: 12,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    color: colors.foreground,
    marginBottom: 8,
  },
  gap: { marginTop: 18 },
  item: { color: colors.foreground, lineHeight: 22, marginBottom: 4 },
  warn: {
    marginTop: 20,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.destructive,
    backgroundColor: colors.ivory,
  },
  warnText: { color: colors.foreground, lineHeight: 21 },
  error: {
    fontFamily: fonts.sansMedium,
    color: colors.destructive,
    marginBottom: 12,
    lineHeight: 20,
  },
  danger: { backgroundColor: colors.destructive },
  help: { alignItems: 'center', paddingVertical: 16 },
  helpText: {
    fontFamily: fonts.sansMedium,
    color: colors.primary,
    fontSize: 14,
  },
});
