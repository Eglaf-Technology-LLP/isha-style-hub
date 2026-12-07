import { useEffect, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { StateSelect } from "@/components/StateSelect";
import { pickupAddressErrors, reportPickupAddressErrors, type PickupAddressField } from "@/lib/pickupAddress";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Switch } from "@/components/ui/switch";
import { SingleImageDropzone } from "@/components/ImageDropzone";
import { StoreBannerFields } from "@/components/vendor/StoreBannerFields";
import { Loader2, ShieldCheck, Truck, Landmark, ExternalLink, FileCheck2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import type { Vendor } from "@/hooks/useVendor";
import { VerifiedBoutiqueBadge } from "@/components/VerifiedBoutiqueBadge";
import { FoundingBoutiqueBadge } from "@/components/FoundingBoutiqueBadge";
import { PanCardButton, VendorKycSection } from "./VendorKycSection";
import { formatDate } from "@/lib/dates";
import { businessTypeLabel, isValidGstin } from "@/lib/vendorKyc";
import { titleCase } from "@/lib/text";
import { VENDOR_DETAILS_COD_RETURNS_ENABLED, VENDOR_DETAILS_PAYOUT_STATUS_ENABLED } from "@/lib/hiddenFeatures";
import { useShown } from "@/hooks/useSuperAdmin";
import { changedIdentity, findTakenIdentity, firstOnPage, takenByAnotherMessage } from "@/lib/vendorIdentity";

interface PayoutAccount {
  account_holder_name: string;
  bank_account_number: string;
  bank_ifsc: string;
  bank_name: string | null;
  business_type: string;
  razorpay_account_id: string | null;
}

interface Props {
  vendor: Vendor;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
}

function Field({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <p className="text-xs text-muted-foreground">{label}</p>
      <div className="text-sm font-medium">{value ?? "—"}</div>
    </div>
  );
}

// Everything about one vendor application/store, in one place - the
// summary table only ever showed name/status/commission/shipping, and the
// old edit dialog only touched 5 of the ~25 real columns on `vendors`.
// This shows every field (including ones nothing on the admin side ever
// surfaced before: GST/PAN, full address, logo/banner, payout bank
// details, application/approval timestamps, owner account) and lets the
// admin edit the business-facing fields directly, mirroring exactly what
// VendorSettingsDialog.tsx lets the vendor edit about themselves.
export function VendorDetailsDialog({ vendor, open, onOpenChange, onSaved }: Props) {
  const [form, setForm] = useState({
    name: "",
    description: "",
    contact_email: "",
    contact_phone: "",
    gst_number: "",
    pan_number: "",
    address_line1: "",
    address_line2: "",
    city: "",
    state: "",
    pincode: "",
    commission_rate: "",
    return_window_days: "7",
  });
  const [codEnabled, setCodEnabled] = useState(true);
  const [returnsEnabled, setReturnsEnabled] = useState(true);
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [bannerUrl, setBannerUrl] = useState<string | null>(null);
  const [mobileBannerUrl, setMobileBannerUrl] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [payoutAccount, setPayoutAccount] = useState<PayoutAccount | null>(null);
  const [loadingExtra, setLoadingExtra] = useState(false);
  // Hidden for admins since 30 Nov 2026; a super admin still sees it.
  const showPayoutStatus = useShown(VENDOR_DETAILS_PAYOUT_STATUS_ENABLED);
  // COD / Returns switches: hidden for admins since 7 Dec 2026; a super admin
  // still sees them.
  const showCodReturns = useShown(VENDOR_DETAILS_COD_RETURNS_ENABLED);

  useEffect(() => {
    if (!open) return;
    setForm({
      name: vendor.name || "",
      description: vendor.description || "",
      contact_email: vendor.contact_email || "",
      contact_phone: vendor.contact_phone || "",
      gst_number: vendor.gst_number || "",
      pan_number: vendor.pan_number || "",
      address_line1: vendor.address?.address_line1 || "",
      address_line2: vendor.address?.address_line2 || "",
      city: vendor.address?.city || "",
      state: vendor.address?.state || "",
      pincode: vendor.address?.pincode || "",
      commission_rate: vendor.commission_rate != null ? String(vendor.commission_rate) : "",
      return_window_days: String(vendor.return_window_days ?? 7),
    });
    setCodEnabled(vendor.cod_enabled);
    setReturnsEnabled(vendor.returns_enabled);
    setLogoUrl(vendor.logo_url);
    setBannerUrl(vendor.banner_url);
    setMobileBannerUrl(vendor.mobile_banner_url ?? null);
    setFieldErrors({});

    setLoadingExtra(true);
    supabase
      .from("vendor_payout_accounts")
      .select("account_holder_name, bank_account_number, bank_ifsc, bank_name, business_type, razorpay_account_id")
      .eq("vendor_id", vendor.id)
      .maybeSingle()
      .then((payoutRes) => {
        setPayoutAccount((payoutRes.data as PayoutAccount) ?? null);
        setLoadingExtra(false);
      });
  }, [open, vendor]);

  // Contact email / phone, GST and PAN problems, under the field - including
  // "already used by another boutique" (src/lib/vendorIdentity.ts).
  type IdentityKey = "contact_email" | "contact_phone" | "gst_number" | "pan_number";
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<IdentityKey, string>>>({});
  const fieldError = (k: IdentityKey) =>
    fieldErrors[k] ? <p className="text-xs text-destructive">{fieldErrors[k]}</p> : null;
  const set = (k: keyof typeof form, v: string) => {
    setForm((f) => ({ ...f, [k]: v }));
    setFieldErrors((e) => (e[k as IdentityKey] ? { ...e, [k]: undefined } : e));
  };
  const [addressErrors, setAddressErrors] = useState<Partial<Record<PickupAddressField, string>>>({});
  const ADDRESS_IDS: Record<PickupAddressField, string> = { address_line1: "vd-addr1", address_line2: "vd-addr2", city: "vd-city", state: "vd-state", pincode: "vd-pincode" };
  const addressError = (field: PickupAddressField) =>
    addressErrors[field] ? <p className="text-xs text-destructive">{addressErrors[field]}</p> : null;

  const handleSave = async () => {
    if (!form.name.trim()) return toast.error("Boutique / Brand Name is required");
    // A pickup address Shiprocket will accept (Extra list F).
    const problems = pickupAddressErrors(form, { allowBlank: true });
    // The GSTIN goes on invoices and e-way bills - a typo there is rejected by
    // the e-way bill portal, so it's checked before saving.
    const gstin = form.gst_number.trim().toUpperCase();
    const gstinChanged = gstin !== (vendor.gst_number || "").trim().toUpperCase();
    const errors: Partial<Record<IdentityKey, string>> = {};
    if (gstin && gstinChanged && !isValidGstin(gstin)) {
      errors.gst_number = "This GST number isn't valid - check it against the boutique's GST certificate";
    }

    // Another boutique's email / phone / GST? (A PAN may be shared.)
    setSaving(true);
    const { taken, error: checkError } = await findTakenIdentity(
      changedIdentity(
        {
          business_email: form.contact_email,
          primary_mobile: form.contact_phone,
          ...(errors.gst_number ? {} : { gstin: form.gst_number }),
        },
        { business_email: vendor.contact_email, primary_mobile: vendor.contact_phone, gstin: vendor.gst_number },
      ),
      vendor.id,
    );
    setSaving(false);
    if (taken.includes("business_email")) errors.contact_email = takenByAnotherMessage("business_email");
    if (taken.includes("primary_mobile")) errors.contact_phone = takenByAnotherMessage("primary_mobile");
    if (taken.includes("gstin")) errors.gst_number = takenByAnotherMessage("gstin");
    setFieldErrors(errors);
    setAddressErrors(problems);
    if (checkError) return toast.error(`Couldn't check the details: ${checkError}`);
    const keys = Object.keys(errors) as IdentityKey[];
    if (keys.length) {
      toast.error(keys.length === 1 ? "Please fix the highlighted field" : `Please fix ${keys.length} highlighted fields`);
      const ids: Record<IdentityKey, string> = { contact_email: "vd-email", contact_phone: "vd-phone", gst_number: "vd-gst", pan_number: "vd-pan" };
      firstOnPage(keys.map((k) => ids[k]))?.focus();
      if (Object.keys(problems).length) toast.error("Also check the pickup address");
      return;
    }
    if (reportPickupAddressErrors(problems, ADDRESS_IDS, toast.error)) return;
    setSaving(true);
    try {
      const newAddress = {
        address_line1: form.address_line1.trim(),
        address_line2: form.address_line2.trim(),
        city: form.city.trim(),
        state: form.state.trim(),
        pincode: form.pincode.trim(),
        country: "India",
      };
      const addressChanged =
        newAddress.address_line1 !== (vendor.address?.address_line1 || "") ||
        newAddress.address_line2 !== (vendor.address?.address_line2 || "") ||
        newAddress.city !== (vendor.address?.city || "") ||
        newAddress.state !== (vendor.address?.state || "") ||
        newAddress.pincode !== (vendor.address?.pincode || "");

      const { error } = await supabase
        .from("vendors")
        .update({
          name: titleCase(form.name),
          description: form.description.trim() || null,
          contact_email: form.contact_email.trim() || null,
          contact_phone: form.contact_phone.trim() || null,
          gst_number: form.gst_number.trim() || null,
          pan_number: form.pan_number.trim() || null,
          address: newAddress,
          ...(addressChanged && vendor.shiprocket_pickup_location
            ? { shiprocket_pickup_location: null, shiprocket_pickup_registered_at: null }
            : {}),
          // Blank = use the platform's marketplace commission.
          commission_rate: form.commission_rate.trim() === "" ? null : Number(form.commission_rate),
          return_window_days: Number(form.return_window_days) || 7,
          // No return note (client, 15 Nov 2026): returns are set per
          // product. return_policy isn't sent, so an old note stays as it is.
          // Sent only when the switches are on screen, so a hidden switch
          // never changes the saved value.
          ...(showCodReturns ? { cod_enabled: codEnabled, returns_enabled: returnsEnabled } : {}),
          logo_url: logoUrl,
          banner_url: bannerUrl,
          // Sent only when changed, so Save keeps working on a database
          // without the column yet (migration 20261130120000).
          ...(mobileBannerUrl !== (vendor.mobile_banner_url ?? null) ? { mobile_banner_url: mobileBannerUrl } : {}),
        })
        .eq("id", vendor.id);
      if (error) throw error;

      // A new GSTIN also replaces the registration (KYC) one, which invoices
      // and e-way bills use, and the PAN inside it.
      if (gstin && gstinChanged) {
        const { error: gstErr } = await supabase.rpc("admin_set_vendor_gstin", { _vendor_id: vendor.id, _gstin: gstin });
        if (gstErr) throw gstErr;
        toast.info("GSTIN updated for invoices and e-way bills (PAN set from it). Invoices already issued keep the old one.");
      }

      if (addressChanged && vendor.shiprocket_pickup_location) {
        toast.info("Pickup address changed - it will be re-registered with the courier on their next shipment.");
      }
      toast.success("Vendor updated");
      onSaved();
      onOpenChange(false);
    } catch (e: any) {
      toast.error(e.message || "Failed to update vendor");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>{vendor.name}</DialogTitle>
          <DialogDescription className="flex items-center gap-2 flex-wrap">
            <span>/store/{vendor.slug}</span>
            <Badge variant="outline" className="capitalize">
              {vendor.status}
            </Badge>
            {vendor.is_trusted && (
              <Badge variant="secondary" className="gap-1">
                <ShieldCheck className="h-3 w-3" /> Trusted
              </Badge>
            )}
            {vendor.is_verified && <VerifiedBoutiqueBadge size="sm" />}
            {vendor.is_founding && <FoundingBoutiqueBadge size="sm" />}
          </DialogDescription>
        </DialogHeader>

        <ScrollArea className="max-h-[70vh] pr-3">
          <div className="space-y-6">
            {/* Application & Account - read only */}
            <section>
              <h4 className="font-medium mb-3">Application &amp; Account</h4>
              <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
                <Field label="Boutique Code" value={<span className="font-mono">{vendor.boutique_code}</span>} />
                <Field label="Applied On" value={formatDate(new Date(vendor.created_at))} />
                <Field
                  label="Approved On"
                  value={vendor.approved_at ? formatDate(new Date(vendor.approved_at)) : "Not yet approved"}
                />
                <Field label="Rating" value={vendor.rating != null ? `${vendor.rating.toFixed(1)} / 5` : "No ratings yet"} />
                {showPayoutStatus && (
                  <Field
                    label="Payout Account"
                    value={
                      <span className="capitalize">
                        {vendor.payout_account_status.replace(/_/g, " ")}
                      </span>
                    }
                  />
                )}
                <Field
                  label="Shiprocket Pickup"
                  value={
                    vendor.shiprocket_pickup_location ? (
                      <span className="inline-flex items-center gap-1">
                        <Truck className="h-3.5 w-3.5" /> Registered
                      </span>
                    ) : (
                      "Not registered"
                    )
                  }
                />
                {/* The bank account number, in place of the login's name, which
                    showed "Not linked" for every boutique (client, 30 Nov 2026). */}
                <Field
                  label="Account Number"
                  value={
                    loadingExtra ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : payoutAccount?.bank_account_number ? (
                      <span className="font-mono">{payoutAccount.bank_account_number}</span>
                    ) : (
                      "Not submitted yet"
                    )
                  }
                />
              </div>
            </section>

            <Separator />

            {/* Branding - editable */}
            <section>
              <h4 className="font-medium mb-3">Branding</h4>
              <div className="grid sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>Logo</Label>
                  <SingleImageDropzone folder="vendor-uploads" value={logoUrl} onChange={setLogoUrl} />
                </div>
              </div>
              <div className="mt-4">
                <StoreBannerFields
                  bannerUrl={bannerUrl}
                  mobileBannerUrl={mobileBannerUrl}
                  onBannerChange={setBannerUrl}
                  onMobileBannerChange={setMobileBannerUrl}
                />
              </div>
            </section>

            <Separator />

            {/* Business Details - editable */}
            <section className="space-y-4">
              <h4 className="font-medium">Business Details</h4>
              <div className="space-y-2">
                <Label htmlFor="vd-name">Boutique / Brand Name</Label>
                <Input id="vd-name" value={form.name} onChange={(e) => set("name", e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="vd-description">Description</Label>
                <Textarea
                  id="vd-description"
                  rows={3}
                  value={form.description}
                  onChange={(e) => set("description", e.target.value)}
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="vd-email">Contact email</Label>
                  <Input
                    id="vd-email"
                    type="email"
                    value={form.contact_email}
                    aria-invalid={!!fieldErrors.contact_email}
                    onChange={(e) => set("contact_email", e.target.value)}
                  />
                  {fieldError("contact_email")}
                </div>
                <div className="space-y-2">
                  <Label htmlFor="vd-phone">Contact phone</Label>
                  <Input id="vd-phone" value={form.contact_phone} aria-invalid={!!fieldErrors.contact_phone} onChange={(e) => set("contact_phone", e.target.value)} />
                  {fieldError("contact_phone")}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="vd-gst">GST number</Label>
                  <Input id="vd-gst" value={form.gst_number} aria-invalid={!!fieldErrors.gst_number} onChange={(e) => set("gst_number", e.target.value)} />
                  {fieldError("gst_number")}
                </div>
                <div className="space-y-2">
                  <Label htmlFor="vd-pan">PAN number</Label>
                  <Input id="vd-pan" value={form.pan_number} aria-invalid={!!fieldErrors.pan_number} onChange={(e) => set("pan_number", e.target.value)} />
                  {fieldError("pan_number")}
                  <PanCardButton vendorId={vendor.id} />
                </div>
              </div>
            </section>

            <Separator />

            {/* Address - editable */}
            <section className="space-y-4">
              <h4 className="font-medium">Pickup Address</h4>
              <div className="space-y-2">
                <Label htmlFor="vd-addr1">Address line 1</Label>
                <Input id="vd-addr1" value={form.address_line1} onChange={(e) => set("address_line1", e.target.value)} aria-invalid={!!addressErrors.address_line1} />
                {addressError("address_line1")}
              </div>
              <div className="space-y-2">
                <Label htmlFor="vd-addr2">Address line 2</Label>
                <Input id="vd-addr2" value={form.address_line2} onChange={(e) => set("address_line2", e.target.value)} aria-invalid={!!addressErrors.address_line2} />
                {addressError("address_line2")}
              </div>
              <div className="grid grid-cols-3 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="vd-city">City</Label>
                  <Input id="vd-city" value={form.city} onChange={(e) => set("city", e.target.value)} aria-invalid={!!addressErrors.city} />
                  {addressError("city")}
                </div>
                <div className="space-y-2">
                  <Label htmlFor="vd-state">State</Label>
                  <StateSelect id="vd-state" value={form.state} onChange={(v) => set("state", v)} invalid={!!addressErrors.state} />
                  {addressError("state")}
                </div>
                <div className="space-y-2">
                  <Label htmlFor="vd-pincode">Pincode</Label>
                  <Input id="vd-pincode" inputMode="numeric" maxLength={6} value={form.pincode} onChange={(e) => set("pincode", e.target.value)} aria-invalid={!!addressErrors.pincode} />
                  {addressError("pincode")}
                </div>
              </div>
            </section>

            <Separator />

            {/* Fees & Policies - editable */}
            <section className="space-y-4">
              <h4 className="font-medium">Fees &amp; Policies</h4>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="vd-commission">Commission override (%)</Label>
                  <Input
                    id="vd-commission"
                    type="number"
                    min={0}
                    max={100}
                    placeholder="Platform rate"
                    value={form.commission_rate}
                    onChange={(e) => set("commission_rate", e.target.value)}
                  />
                </div>
                {/* The return window is one for every boutique: Returns > Return settings. */}
              </div>
              {showCodReturns && (
                <>
                  <div className="flex items-center justify-between rounded-lg border p-3">
                    <div>
                      <Label htmlFor="vd-cod">Cash on Delivery</Label>
                      <p className="text-xs text-muted-foreground">
                        Off hides COD as a payment option for this vendor's products at checkout.
                      </p>
                    </div>
                    <Switch id="vd-cod" checked={codEnabled} onCheckedChange={setCodEnabled} />
                  </div>
                  <div className="flex items-center justify-between rounded-lg border p-3">
                    <div>
                      <Label htmlFor="vd-returns">Returns</Label>
                      <p className="text-xs text-muted-foreground">
                        Off hides the return option for this vendor's products, even if a product itself allows returns.
                      </p>
                    </div>
                    <Switch id="vd-returns" checked={returnsEnabled} onCheckedChange={setReturnsEnabled} />
                  </div>
                </>
              )}
            </section>

            <Separator />

            {/* Seller registration: constitution, people, document checklist */}
            <section>
              <h4 className="font-medium mb-3 flex items-center gap-2">
                <FileCheck2 className="h-4 w-4" /> Registration &amp; KYC
              </h4>
              <VendorKycSection vendorId={vendor.id} brandName={vendor.name} />
            </section>

            <Separator />

            {/* Payout Account - read only, admin needs this to actually pay the vendor */}
            <section>
              <h4 className="font-medium mb-3 flex items-center gap-2">
                <Landmark className="h-4 w-4" /> Payout Bank Details
              </h4>
              {loadingExtra ? (
                <div className="flex justify-center py-4">
                  <Loader2 className="h-5 w-5 animate-spin text-primary" />
                </div>
              ) : payoutAccount ? (
                <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
                  <Field label="Account Holder" value={payoutAccount.account_holder_name} />
                  <Field label="Account Number" value={<span className="font-mono">{payoutAccount.bank_account_number}</span>} />
                  <Field label="IFSC" value={<span className="font-mono">{payoutAccount.bank_ifsc}</span>} />
                  <Field label="Bank" value={payoutAccount.bank_name} />
                  <Field label="Business Type" value={businessTypeLabel(payoutAccount.business_type)} />
                  {payoutAccount.razorpay_account_id && (
                    <Field label="Razorpay Account" value={payoutAccount.razorpay_account_id} />
                  )}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">No payout account submitted yet.</p>
              )}
            </section>

            <Button className="w-full" onClick={handleSave} disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Save changes
            </Button>
          </div>
        </ScrollArea>
      </DialogContent>
    </Dialog>
  );
}
