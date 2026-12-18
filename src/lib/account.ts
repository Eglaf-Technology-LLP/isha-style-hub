import type { User } from '@supabase/supabase-js';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ADDRESS_LINE1_LOCKED, addressLine1Ok } from './addressLine1';
import { nationalPhone, useSession } from './auth';
import { friendly } from './errors';
import { supabase } from './supabase';

// My account: profile, saved addresses and wallet - the same tables and
// rules as the website's Account page (Live-Vendor src/components/account).

// ---------- profile ----------

export interface Profile {
  full_name: string;
  phone: string;
  avatar_url: string | null;
}

export function useProfile() {
  const userId = useSession(st => st.user?.id ?? null);
  return useQuery({
    queryKey: ['profile', userId],
    enabled: !!userId,
    queryFn: async (): Promise<Profile> => {
      const { data } = await supabase
        .from('profiles')
        .select('full_name, phone, avatar_url')
        .eq('user_id', userId!)
        .maybeSingle();
      return {
        full_name: data?.full_name ?? '',
        phone: data?.phone ?? '',
        avatar_url: data?.avatar_url ?? null,
      };
    },
  });
}

// The name. The mobile number isn't typed in here: it's the account's
// verified one (registration, or the SMS check in My profile), kept in the
// profile too - as on the website.
export async function saveProfile(p: {
  full_name: string;
  // Left as it is when not given.
  avatar_url?: string | null;
}): Promise<string | null> {
  const user = useSession.getState().user;
  if (!user) return 'Please sign in again.';
  const { error } = await supabase.from('profiles').upsert(
    {
      user_id: user.id,
      full_name: p.full_name.trim() || null,
      ...(user.phone ? { phone: `+${user.phone.replace(/\D/g, '')}` } : {}),
      ...(p.avatar_url !== undefined ? { avatar_url: p.avatar_url } : {}),
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'user_id' },
  );
  return error
    ? friendly(error, "Couldn't save your profile. Please try again.")
    : null;
}

// ---------- saved addresses ----------

export interface Address {
  id: string;
  label: string;
  full_name: string;
  phone: string;
  address_line_1: string;
  address_line_2: string | null;
  city: string;
  state: string;
  pincode: string;
  is_default: boolean;
}

export type AddressForm = Omit<Address, 'id'>;

export const emptyAddress = (): AddressForm => ({
  label: '',
  full_name: '',
  phone: '',
  address_line_1: '',
  address_line_2: '',
  city: '',
  state: '',
  pincode: '',
  is_default: false,
});

// Name and mobile number to start a first address with (client, 16 Nov
// 2026): the profile's name, and the account's verified mobile number (an
// account registered with a mobile number), else one saved in the profile.
export function addressDefaults(
  user: User | null,
  profile: Profile | null | undefined,
): { name: string; phone: string } {
  return {
    name: profile?.full_name?.trim() ?? '',
    phone: nationalPhone(user?.phone || profile?.phone?.trim() || ''),
  };
}

export function useAddresses() {
  const userId = useSession(st => st.user?.id ?? null);
  return useQuery({
    queryKey: ['addresses', userId],
    enabled: !!userId,
    queryFn: async (): Promise<Address[]> => {
      const { data, error } = await supabase
        .from('saved_addresses')
        .select('*')
        .eq('user_id', userId!)
        .order('is_default', { ascending: false })
        .order('created_at', { ascending: false });
      if (error) throw error;
      return (data ?? []) as Address[];
    },
  });
}

export function useAddressActions() {
  const qc = useQueryClient();
  const refresh = () => qc.invalidateQueries({ queryKey: ['addresses'] });
  const userId = () => useSession.getState().user?.id;

  // One default address: setting one clears the others first (as on the website).
  // Returns an error message, or null. `onSaved` gets the address id (the
  // new one after an add) so the bag can pick it straight away.
  const save = async (
    form: AddressForm,
    id?: string,
    onSaved?: (savedId: string) => void,
  ): Promise<string | null> => {
    const uid = userId();
    if (!uid) return 'Please sign in again.';
    if (form.is_default) {
      let q = supabase
        .from('saved_addresses')
        .update({ is_default: false })
        .eq('user_id', uid);
      if (id) q = q.neq('id', id);
      await q;
    }
    const row = {
      ...form,
      address_line_2: form.address_line_2?.trim() || null,
    };
    const { data, error } = id
      ? await supabase
          .from('saved_addresses')
          .update(row)
          .eq('id', id)
          .eq('user_id', uid)
          .select('id')
          .maybeSingle()
      : await supabase
          .from('saved_addresses')
          .insert({ ...row, user_id: uid })
          .select('id')
          .single();
    if (error)
      // The database's own refusal is written for shoppers.
      return error.message?.includes(ADDRESS_LINE1_LOCKED)
        ? ADDRESS_LINE1_LOCKED
        : friendly(error, "Couldn't save the address. Please try again.");
    if (data?.id) onSaved?.(data.id as string);
    refresh();
    // A new address's name fills a profile that has none yet. Never the
    // mobile number - that is verified by SMS in the profile, since it
    // signs in (website 0551490). Best effort.
    if (!id && form.full_name.trim())
      supabase
        .from('profiles')
        .update({ full_name: form.full_name.trim() })
        .eq('user_id', uid)
        .or('full_name.is.null,full_name.eq.')
        .then(() => qc.invalidateQueries({ queryKey: ['profile'] }));
    return null;
  };

  const remove = async (id: string): Promise<string | null> => {
    const uid = userId();
    if (!uid) return null;
    const { error } = await supabase
      .from('saved_addresses')
      .delete()
      .eq('id', id)
      .eq('user_id', uid);
    if (error)
      return friendly(error, "Couldn't delete the address. Please try again.");
    refresh();
    return null;
  };

  const makeDefault = (a: Address) => save({ ...a, is_default: true }, a.id);

  return { save, remove, makeDefault };
}

export function validateAddress(f: AddressForm): string | null {
  if (
    !f.full_name.trim() ||
    !f.phone.trim() ||
    !f.address_line_1.trim() ||
    !f.city.trim() ||
    !f.state ||
    !f.pincode
  )
    return 'Please fill in all required fields.';
  if (!addressLine1Ok(f.address_line_1)) return ADDRESS_LINE1_LOCKED;
  if (!/^(\+?91)?[6-9]\d{9}$/.test(f.phone.replace(/[\s-]/g, '')))
    return 'Enter a 10-digit mobile number.';
  if (!/^[1-9]\d{5}$/.test(f.pincode)) return 'Enter a 6-digit pincode.';
  return null;
}

// ---------- states (the exact names invoices use for GST) ----------

export const INDIAN_STATES = [
  'Andaman and Nicobar Islands',
  'Andhra Pradesh',
  'Arunachal Pradesh',
  'Assam',
  'Bihar',
  'Chandigarh',
  'Chhattisgarh',
  'Dadra and Nagar Haveli and Daman and Diu',
  'Delhi',
  'Goa',
  'Gujarat',
  'Haryana',
  'Himachal Pradesh',
  'Jammu and Kashmir',
  'Jharkhand',
  'Karnataka',
  'Kerala',
  'Ladakh',
  'Lakshadweep',
  'Madhya Pradesh',
  'Maharashtra',
  'Manipur',
  'Meghalaya',
  'Mizoram',
  'Nagaland',
  'Odisha',
  'Puducherry',
  'Punjab',
  'Rajasthan',
  'Sikkim',
  'Tamil Nadu',
  'Telangana',
  'Tripura',
  'Uttar Pradesh',
  'Uttarakhand',
  'West Bengal',
];

const key = (s: string) =>
  s
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z]/g, '');
const ALIASES: Record<string, string> = {
  orissa: 'Odisha',
  pondicherry: 'Puducherry',
  newdelhi: 'Delhi',
  nctofdelhi: 'Delhi',
  uttaranchal: 'Uttarakhand',
  andamanandnicobar: 'Andaman and Nicobar Islands',
  dadraandnagarhaveli: 'Dadra and Nagar Haveli and Daman and Diu',
  damananddiu: 'Dadra and Nagar Haveli and Daman and Diu',
  jk: 'Jammu and Kashmir',
  jandk: 'Jammu and Kashmir',
};
export function normalizeState(raw: string | null | undefined): string {
  if (!raw) return '';
  const k = key(raw);
  return INDIAN_STATES.find(s => key(s) === k) ?? ALIASES[k] ?? '';
}

// City and state from a PIN code (India Post's public directory), as on the website.
const pinCache = new Map<
  string,
  Promise<{ city: string; state: string } | null>
>();
export function lookupPincode(
  pin: string,
): Promise<{ city: string; state: string } | null> {
  if (!/^[1-9]\d{5}$/.test(pin)) return Promise.resolve(null);
  if (!pinCache.has(pin)) {
    pinCache.set(
      pin,
      fetch(`https://api.postalpincode.in/pincode/${pin}`)
        .then(r => (r.ok ? r.json() : null))
        .then(data => {
          const office =
            data?.[0]?.Status === 'Success' ? data[0].PostOffice?.[0] : null;
          if (!office?.District || !office?.State) return null;
          return {
            city: String(office.District),
            state: normalizeState(String(office.State)) || String(office.State),
          };
        })
        .catch(() => null),
    );
  }
  return pinCache.get(pin)!;
}

// ---------- wallet ----------

export const WALLET_KIND_LABEL: Record<string, string> = {
  return_refund: 'Refund for a return',
  cancellation_refund: 'Refund for a cancelled order',
  order_payment: 'Paid for an order',
  order_payment_released: 'Payment not completed - returned',
  adjustment: 'Adjustment by AllBoutiqs',
};

export interface WalletEntry {
  id: string;
  amount: number;
  kind: string;
  order_id: string | null;
  note: string | null;
  created_at: string;
}

export function useWallet() {
  const userId = useSession(st => st.user?.id ?? null);
  return useQuery({
    queryKey: ['wallet', userId],
    enabled: !!userId,
    queryFn: async () => {
      const [bal, tx] = await Promise.all([
        supabase.rpc('my_wallet_balance'),
        supabase
          .from('wallet_transactions')
          .select('id, amount, kind, order_id, note, created_at')
          .eq('user_id', userId!)
          .order('created_at', { ascending: false })
          .limit(200),
      ]);
      return {
        balance: Number(bal.data ?? 0),
        entries: (tx.data ?? []) as WalletEntry[],
      };
    },
  });
}

// ---------- delete account ----------
// The customer deletes their own account (App Store 5.1.1(v), Google Play).
// The database function delete_my_account (migration 20261130150000) checks,
// clears personal data and removes the sign-in in one transaction; orders,
// invoices and payments are kept unlinked, as tax law requires.
const DELETE_REFUSED: Record<string, string> = {
  business_account:
    'Boutique and team accounts are closed by AllBoutiqs. Please contact us.',
  active_orders:
    "You have an order that's still on its way. You can delete your account once it's delivered or cancelled.",
  active_returns:
    'You have a return in progress. You can delete your account once it is completed.',
};

export async function deleteMyAccount(): Promise<{ error: string | null }> {
  const { error } = await supabase.rpc('delete_my_account');
  if (error) {
    const known = Object.keys(DELETE_REFUSED).find(k =>
      error.message?.includes(k),
    );
    if (known) return { error: DELETE_REFUSED[known] };
    // The database doesn't have the function yet (PGRST202).
    if (error.code === 'PGRST202')
      return {
        error:
          "Account deletion isn't available right now. Please try again later or contact us.",
      };
    return {
      error: friendly(error, "Couldn't delete your account. Please try again."),
    };
  }
  // The user no longer exists, so only this phone's session is cleared; the
  // SIGNED_OUT event takes the app to Home (SignOutToHome).
  await supabase.auth.signOut({ scope: 'local' });
  return { error: null };
}
