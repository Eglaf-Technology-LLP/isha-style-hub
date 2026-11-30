import {
  ChevronRight,
  CircleHelp,
  FileText,
  Headphones,
  Heart,
  Info,
  LogOut,
  MessageCircle,
  Package,
  RotateCcw,
  Shield,
  KeyRound,
  MapPin,
  Trash2,
  Truck,
  UserRound,
  Wallet,
} from 'lucide-react-native';
import {
  Alert,
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { AppHeader } from '@/components/AppHeader';
import { CompanyFooter } from '@/components/CompanyFooter';
import { Button, Eyebrow, Sans, Serif, Touch } from '@/components/ui';
import { CONFIG } from '@/config';
import { hasOwnPassword, signOut, userContact, useSession } from '@/lib/auth';
import { useGo } from '@/navigation';
import { colors, fonts } from '@/theme';
import { version } from '../../package.json';

// Customer account. Boutique and admin areas are website-only.
export default function ProfileScreen() {
  const go = useGo();
  const { status, user } = useSession();
  const signedIn = status === 'signed-in';

  const rows: { icon: typeof Package; label: string; onPress: () => void }[] = [
    { icon: Package, label: 'My orders', onPress: () => go('/orders') },
    { icon: Heart, label: 'My wishlist', onPress: () => go('/wishlist') },
    ...(signedIn
      ? [
          {
            icon: UserRound,
            label: 'My profile',
            onPress: () => go('/account/profile'),
          },
          {
            icon: MapPin,
            label: 'Saved addresses',
            onPress: () => go('/account/addresses'),
          },
          {
            icon: Wallet,
            label: 'Wallet',
            onPress: () => go('/account/wallet'),
          },
          {
            icon: KeyRound,
            label: hasOwnPassword(user) ? 'Change password' : 'Set a password',
            onPress: () => go('/password'),
          },
        ]
      : []),
    {
      icon: MessageCircle,
      label: 'Help on WhatsApp',
      onPress: () => Linking.openURL(CONFIG.whatsappUrl),
    },
    // The website footer's Company and Help pages.
    { icon: Headphones, label: 'Contact us', onPress: () => go('/contact-us') },
    { icon: CircleHelp, label: 'FAQ', onPress: () => go('/faq') },
    {
      icon: Truck,
      label: 'Shipping policy',
      onPress: () => go('/shipping-policy'),
    },
    {
      icon: RotateCcw,
      label: 'Return & Refund policy',
      onPress: () => go('/return-refund-policy'),
    },
    {
      icon: FileText,
      label: 'Terms & Conditions',
      onPress: () => go('/terms'),
    },
    {
      icon: Shield,
      label: 'Privacy policy',
      onPress: () => go('/privacy-policy'),
    },
    { icon: Info, label: 'About us', onPress: () => go('/about-us') },
  ];

  const confirmSignOut = () =>
    Alert.alert('Sign out?', 'Your bag stays on this phone.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign out', style: 'destructive', onPress: () => signOut() },
    ]);

  return (
    <View style={styles.flex}>
      <AppHeader title="Profile" />
      <ScrollView contentContainerStyle={styles.body}>
        <View style={styles.hero}>
          {signedIn ? (
            <>
              <Eyebrow>Signed in as</Eyebrow>
              <Serif style={styles.heroTitle} numberOfLines={1}>
                {userContact(user)}
              </Serif>
            </>
          ) : (
            <>
              <Eyebrow>Welcome to</Eyebrow>
              <Serif style={styles.heroTitle}>AllBoutiqs</Serif>
              <Sans style={styles.heroText}>
                Sign in to track orders and keep your wishlist on every device.
              </Sans>
              <View style={styles.heroButtons}>
                <Button
                  label="Sign in"
                  onPress={() => go('/signin')}
                  style={styles.heroBtn}
                />
                <Button
                  label="Sign up"
                  variant="light"
                  onPress={() => go('/signin?mode=signup')}
                  style={styles.heroBtn}
                />
              </View>
            </>
          )}
        </View>

        <View style={styles.list}>
          {rows.map(({ icon: Icon, label, onPress }) => (
            <Touch key={label} style={styles.row} onPress={onPress}>
              <Icon
                size={18}
                color={colors.mutedForeground}
                strokeWidth={1.6}
              />
              <Text style={styles.label}>{label}</Text>
              <ChevronRight size={16} color={colors.mutedForeground} />
            </Touch>
          ))}
          {signedIn ? (
            <>
              <Touch style={styles.row} onPress={confirmSignOut}>
                <LogOut
                  size={18}
                  color={colors.destructive}
                  strokeWidth={1.6}
                />
                <Text style={[styles.label, styles.danger]}>Sign out</Text>
              </Touch>
              {/* App Store 5.1.1(v) / Google Play: deletion inside the app. */}
              <Touch style={styles.row} onPress={() => go('/account/delete')}>
                <Trash2
                  size={18}
                  color={colors.destructive}
                  strokeWidth={1.6}
                />
                <Text style={[styles.label, styles.danger]}>
                  Delete account
                </Text>
                <ChevronRight size={16} color={colors.mutedForeground} />
              </Touch>
            </>
          ) : null}
        </View>
        <CompanyFooter />
        <Sans style={styles.version}>Version {version}</Sans>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  body: { paddingBottom: 32 },
  hero: {
    backgroundColor: colors.maroonDeep,
    paddingHorizontal: 20,
    paddingVertical: 28,
  },
  heroTitle: { fontSize: 28, color: colors.ivory, marginTop: 6 },
  heroText: { color: 'rgba(252,251,248,0.75)', marginTop: 8, lineHeight: 21 },
  heroButtons: { flexDirection: 'row', gap: 10, marginTop: 18 },
  heroBtn: { flex: 1 },
  list: {
    marginTop: 16,
    backgroundColor: colors.ivory,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 18,
    height: 54,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  label: {
    flex: 1,
    fontFamily: fonts.sans,
    fontSize: 15,
    color: colors.foreground,
  },
  danger: { color: colors.destructive },
  version: {
    textAlign: 'center',
    marginTop: 20,
    fontSize: 12,
    color: colors.mutedForeground,
  },
});
