import { ArrowRight, Mail, MapPin, Phone } from 'lucide-react-native';
import { useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { COMPANY, telHref } from '@/content/company';
import { supabase } from '@/lib/supabase';
import { toast } from '@/lib/toast';
import {
  FacebookIcon,
  InstagramIcon,
  PinterestIcon,
  WhatsAppIcon,
} from './BrandIcons';
import { useGo } from '@/navigation';
import { colors, fonts } from '@/theme';
import { Button, Eyebrow, Serif, Touch } from './ui';

// The ways to pay, as the website footer's bottom row lists them - EMI
// wherever payments are listed (website bc2026e, client corrections Part 2,
// A4.1).
const PAYMENT_METHODS = [
  'UPI',
  'Visa',
  'Mastercard',
  'RuPay',
  'Net banking',
  'EMI',
  'Cash on Delivery',
];

// AllBoutiqs' own pages, as small icons (website 8bb8c9a, client 15 Dec
// 2026). WhatsApp is a button of its own under Customer care.
const SOCIAL_LINKS = [
  {
    label: 'Instagram',
    href: COMPANY.social.instagram,
    Icon: InstagramIcon,
  },
  { label: 'Facebook', href: COMPANY.social.facebook, Icon: FacebookIcon },
  { label: 'Pinterest', href: COMPANY.social.pinterest, Icon: PinterestIcon },
];

// The website footer's company details (src/components/Footer.tsx), at the
// bottom of the Profile tab: complaints, customer care (call, email, office,
// then a "WhatsApp us" button), the tagline with the social icons, Grievance
// Officer and ISO line, and its bottom row (ways to pay, company name).
// The website footer's newsletter (useNewsletter): the email goes into
// newsletter_subscribers; one already there is "already subscribed".
function Newsletter() {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const subscribe = async () => {
    const value = email.trim();
    if (!value) return;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value))
      return toast('Please enter a valid email address.', { important: true });
    setBusy(true);
    const { error } = await supabase
      .from('newsletter_subscribers')
      .insert({ email: value });
    setBusy(false);
    if (error?.code === '23505') return toast('You are already subscribed!');
    if (error) return toast('Failed to subscribe', { important: true });
    setEmail('');
    toast('Successfully subscribed to newsletter!');
  };
  return (
    <>
      <Eyebrow style={[styles.eyebrow, styles.gold]}>
        The AllBoutiqs letter
      </Eyebrow>
      <Serif style={styles.letterTitle}>
        New boutiques, new edits,{' '}
        <Text style={styles.letterAccent}>first.</Text>
      </Serif>
      <View style={styles.letterForm}>
        <TextInput
          value={email}
          onChangeText={setEmail}
          placeholder="Your email address"
          placeholderTextColor="rgba(252,251,248,0.4)"
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="email"
          accessibilityLabel="Email address"
          onSubmitEditing={subscribe}
          style={styles.letterInput}
        />
        <Touch
          onPress={subscribe}
          disabled={busy}
          style={styles.letterButton}
          accessibilityRole="button"
        >
          {busy ? (
            <ActivityIndicator size="small" color={colors.ivory} />
          ) : (
            <>
              <Text style={styles.letterButtonText}>Subscribe</Text>
              <ArrowRight size={14} color={colors.ivory} />
            </>
          )}
        </Touch>
      </View>
      <View style={styles.rule} />
    </>
  );
}

export function CompanyFooter() {
  const go = useGo();
  const g = COMPANY.grievanceOfficer;
  const care = [
    {
      icon: Phone,
      // With the hours the line is answered, as the website's footer.
      text: `Call ${COMPANY.supportPhone} (${COMPANY.callHours})`,
      href: telHref(COMPANY.supportPhone),
    },
    {
      icon: Mail,
      text: COMPANY.supportEmail,
      href: `mailto:${COMPANY.supportEmail}`,
    },
  ];

  return (
    <View style={styles.wrap}>
      <Newsletter />
      <Eyebrow style={styles.eyebrow}>Complaints</Eyebrow>
      <Text style={styles.text}>
        Something not right with an order, a boutique or the site? Tell us.
        You'll get a ticket number by email, and we'll get back to you within 48
        hours.
      </Text>
      <Button
        label="Raise a complaint"
        variant="light"
        onPress={() => go('/complaint')}
        style={styles.button}
      />

      <View style={styles.rule} />
      <Eyebrow style={styles.eyebrow}>Customer care</Eyebrow>
      {care.map(({ icon: Icon, text, href }) => (
        <Touch
          key={href}
          style={styles.row}
          onPress={() => Linking.openURL(href)}
          accessibilityRole="link"
        >
          <Icon size={16} color={colors.gold} strokeWidth={1.7} />
          <Text style={styles.rowText}>{text}</Text>
        </Touch>
      ))}
      <View style={styles.row}>
        <MapPin size={16} color={colors.gold} strokeWidth={1.7} />
        <Text style={styles.rowText}>{COMPANY.officeAddress}</Text>
      </View>
      {/* WhatsApp as a button of its own (website 8bb8c9a). */}
      <Touch
        style={styles.whatsApp}
        onPress={() => Linking.openURL(COMPANY.whatsappUrl)}
        accessibilityRole="link"
        accessibilityLabel={`WhatsApp us on ${COMPANY.whatsapp}`}
      >
        <WhatsAppIcon size={16} color={colors.gold} />
        <Text style={styles.whatsAppText}>WhatsApp us</Text>
      </Touch>
      <Text style={styles.whatsAppNumber}>
        {COMPANY.whatsapp} (WhatsApp only)
      </Text>

      <View style={styles.rule} />
      <Text style={styles.text}>
        India's Premium Boutique Marketplace – women's designer fashion from
        boutiques and designer brands.
      </Text>
      <View style={styles.social}>
        {SOCIAL_LINKS.map(({ label, href, Icon }) => (
          <Touch
            key={label}
            style={styles.socialIcon}
            onPress={() => Linking.openURL(href)}
            accessibilityRole="link"
            accessibilityLabel={`AllBoutiqs on ${label}`}
          >
            <Icon size={16} color="rgba(252,251,248,0.75)" />
          </Touch>
        ))}
      </View>
      <Text style={styles.small}>
        Grievance Officer: {g.name} ·{' '}
        <Text
          style={styles.smallLink}
          onPress={() => Linking.openURL(`mailto:${g.email}`)}
        >
          {g.email}
        </Text>{' '}
        ·{' '}
        <Text
          style={styles.smallLink}
          onPress={() => Linking.openURL(telHref(g.phone))}
        >
          {g.phone}
        </Text>
      </Text>
      <Text style={styles.small}>{COMPANY.isoCertificate}</Text>
      <View style={styles.payments}>
        {PAYMENT_METHODS.map(m => (
          <Text key={m} style={styles.payment}>
            {m}
          </Text>
        ))}
      </View>
      <Text style={[styles.small, styles.legal]}>
        © {new Date().getFullYear()} {COMPANY.legalName} · GSTIN {COMPANY.gstin}{' '}
        · CIN {COMPANY.cin}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    marginTop: 24,
    backgroundColor: colors.ink,
    paddingHorizontal: 20,
    paddingVertical: 26,
  },
  eyebrow: { marginBottom: 10 },
  gold: { color: colors.gold },
  letterTitle: { fontSize: 26, lineHeight: 32, color: colors.ivory },
  letterAccent: { fontStyle: 'italic', color: colors.gold },
  letterForm: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 18,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(252,251,248,0.4)',
  },
  letterInput: {
    flex: 1,
    paddingVertical: 10,
    fontFamily: fonts.sans,
    fontSize: 15,
    color: colors.ivory,
  },
  letterButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 10,
    paddingLeft: 14,
  },
  letterButtonText: {
    fontFamily: fonts.sansMedium,
    fontSize: 11,
    letterSpacing: 2.2,
    textTransform: 'uppercase',
    color: colors.ivory,
  },
  text: {
    fontFamily: fonts.sans,
    fontSize: 14,
    lineHeight: 21,
    color: 'rgba(252,251,248,0.7)',
  },
  button: { alignSelf: 'flex-start', marginTop: 16, borderColor: colors.gold },
  rule: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: 'rgba(252,251,248,0.15)',
    marginVertical: 22,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    paddingVertical: 7,
  },
  rowText: {
    flex: 1,
    fontFamily: fonts.sans,
    fontSize: 14,
    lineHeight: 20,
    color: 'rgba(252,251,248,0.8)',
  },
  whatsApp: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 10,
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderWidth: 1,
    borderColor: colors.gold,
  },
  whatsAppText: {
    fontFamily: fonts.sansMedium,
    fontSize: 11,
    letterSpacing: 2.2,
    textTransform: 'uppercase',
    color: colors.ivory,
  },
  whatsAppNumber: {
    fontFamily: fonts.sans,
    fontSize: 12,
    marginTop: 8,
    color: 'rgba(252,251,248,0.55)',
  },
  social: { flexDirection: 'row', gap: 10, marginTop: 16 },
  socialIcon: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(252,251,248,0.25)',
  },
  small: {
    fontFamily: fonts.sans,
    fontSize: 12,
    lineHeight: 19,
    color: 'rgba(252,251,248,0.6)',
    marginTop: 10,
  },
  smallLink: { color: 'rgba(252,251,248,0.85)' },
  payments: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 18 },
  payment: {
    borderWidth: 1,
    borderColor: 'rgba(252,251,248,0.2)',
    paddingHorizontal: 9,
    paddingVertical: 4,
    fontFamily: fonts.sansMedium,
    fontSize: 10,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    color: 'rgba(252,251,248,0.7)',
  },
  legal: { marginTop: 16, color: 'rgba(252,251,248,0.5)' },
});
