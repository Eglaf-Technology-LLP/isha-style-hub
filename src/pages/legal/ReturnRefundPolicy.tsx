import { Link } from "react-router-dom";
import { GrievanceContact, LegalPage, type LegalSection } from "@/components/legal/LegalPage";
import { COMPANY, telHref } from "@/lib/company";
import { LEGAL_PATHS, RETURN_POLICY_VERSION } from "@/lib/legal";

const link = "text-primary underline-offset-4 hover:underline";

// The client's Return & Refund Policy, Version 2.2 (December 2026), word for
// word - so the 24-hour window and the 5% + 18% GST are written out here, not
// read from Admin settings: change the text if those settings change. The
// section numbers are the Point numbers the text refers to. Checkout links to
// #cancel. The mobile app's copy is generated from this file
// (scripts/legal_from_website.py on the app branch).
const sections: LegalSection[] = [
  // ---------------------------------------------------------------- PART A
  {
    id: "window",
    part: "Part A – Returns",
    title: "Return Available or Return Not Available",
    body: (
      <>
        <p>Each product shows “Return Available” or “Return Not Available”.</p>
        <p>
          For “Return Available” products, request a return within 24 hours of delivery (as confirmed by the courier). The
          product must be unworn, unused, unwashed, unaltered and undamaged, with all tags, packaging and the AllBoutiqs
          tamper-evident tag intact. A removed or broken tamper tag makes a change-of-mind return ineligible. We do not
          offer exchanges – you can return an eligible product and place a new order.
        </p>
      </>
    ),
  },
  {
    id: "damaged",
    title: "Damaged, defective, wrong or different product",
    body: (
      <p>
        If the product is damaged, defective, wrong, or does not match the listing photos, description, size chart or the
        measurements you confirmed (beyond the tolerance in Point 6 of our{" "}
        <Link to={LEGAL_PATHS.terms} className={link}>
          Terms &amp; Conditions
        </Link>
        ), tell us in{" "}
        <Link to="/orders" className={link}>
          My Orders
        </Link>{" "}
        within 24 hours of delivery. Clear photos of the problem are compulsory; a video also helps. You get a full refund
        even if the product is “Return Not Available”, and the return pickup is free.
      </p>
    ),
  },
  {
    id: "customised",
    title: "Customised products",
    body: (
      <p>
        Custom Fit products, Standard Size products made after your order, and products with options cannot be returned for
        change of mind or size. They can be returned only under Point 2. If a custom product does not fit because the
        measurements you gave were wrong, it cannot be returned.
      </p>
    ),
  },
  {
    id: "consumer-rights",
    title: "Your consumer rights",
    body: (
      <p>
        Nothing in this Policy removes your rights under the Consumer Protection Act, 2019 or the Consumer Protection
        (E-Commerce) Rules, 2020.
      </p>
    ),
  },
  // ---------------------------------------------------------------- PART B
  {
    id: "how",
    part: "Part B – Pickup, inspection and refunds",
    title: "Pickup and inspection",
    body: (
      <p>
        Request the return in{" "}
        <Link to="/orders" className={link}>
          My Orders
        </Link>{" "}
        and add 3 clear photos of every item: the front, the back and the tag. We arrange the return pickup. Every returned
        product first comes to the AllBoutiqs warehouse, where our team checks it. The refund is approved only after this
        check. A request is approved only if the product meets this Policy.
      </p>
    ),
  },
  {
    id: "refunds",
    title: "Return refunds",
    body: (
      <>
        <p>
          Approved return refunds are processed within 7 working days after inspection – to your original payment method, or
          to your AllBoutiqs Wallet if you choose. Your bank may take a few extra days to show the credit.
        </p>
        <p>
          <strong>Cash on Delivery orders:</strong> A COD refund is never paid in cash. If the product is marked “Return
          Available” and you request the return within the 24-hour return window, you can take the full product price in
          your AllBoutiqs Wallet, or a transfer to your bank account or UPI ID minus 5% + 18% GST. If the product is
          damaged, defective, wrong or different from the listing, report it in My Orders within 24 hours of delivery with
          clear photos (compulsory): you get a full refund with no deduction, even if it is “Return Not Available”. Once a
          COD order is delivered, the COD fee is not refunded, even if the order is returned later. This does not apply if
          the product is damaged, defective or wrong; in that case the COD fee is also refunded.
        </p>
      </>
    ),
  },
  {
    id: "cancel",
    title: "Cancellation refunds",
    body: (
      <>
        <p>
          You can cancel an order within 24 hours of placing it, wherever cancellation is available for that product (Point
          19 of our{" "}
          <Link to={LEGAL_PATHS.terms} className={link}>
            Terms &amp; Conditions
          </Link>
          ). The 24 hours run continuously, including Sundays and holidays; after that, the order cannot be cancelled.
        </p>
        <ul>
          <li>
            <strong>You cancel a prepaid order:</strong> 100% refund to your AllBoutiqs Wallet, or refund to your original
            payment method minus a 5% cancellation fee (GST included).
          </li>
          <li>
            <strong>You cancel a COD order:</strong> no payment was taken, so there is nothing to refund and no charge.
          </li>
          <li>
            <strong>The boutique or AllBoutiqs cancels:</strong> 100% refund with no deduction, to your original payment
            method or Wallet, as you prefer.
          </li>
        </ul>
        <p>Cancellation refunds are processed within 7 working days.</p>
      </>
    ),
  },
  {
    id: "wallet",
    title: "AllBoutiqs Wallet",
    body: (
      <p>
        Your AllBoutiqs Wallet balance can be used any time to shop on AllBoutiqs. It cannot be withdrawn as cash or
        transferred, and no interest is paid on the balance.
      </p>
    ),
  },
  // ---------------------------------------------------------------- PART C
  {
    id: "contact",
    part: "Part C – Help",
    title: "Help and grievances",
    body: (
      <>
        <p>
          Customer support:{" "}
          <a href={`mailto:${COMPANY.supportEmail}`} className={link}>
            {COMPANY.supportEmail}
          </a>{" "}
          · WhatsApp{" "}
          <a href={COMPANY.whatsappUrl} target="_blank" rel="noopener noreferrer" className={link}>
            {COMPANY.whatsapp}
          </a>{" "}
          (WhatsApp only) · Call{" "}
          <a href={telHref(COMPANY.supportPhone)} className={link}>
            {COMPANY.supportPhone}
          </a>{" "}
          (12:00 PM – 8:00 PM).
        </p>
        <GrievanceContact />
        <p>We aim to acknowledge every complaint within 24 hours and to resolve it within 7 days.</p>
        <p>
          Version 2.2 · December 2026 · replaces Return &amp; Refund Policy Version 2.1 (November 2026). Read with the
          Customer Terms &amp; Conditions (Version 2.3) and Privacy Policy (Version 2.3).
        </p>
      </>
    ),
  },
];

export default function ReturnRefundPolicy() {
  return (
    <LegalPage
      eyebrow="For customers of AllBoutiqs"
      title="Return & Refund Policy"
      version={RETURN_POLICY_VERSION}
      intro={
        <>
          <p>
            This Policy explains how returns and refunds work on AllBoutiqs. It forms part of our Customer Terms &amp;
            Conditions.
          </p>
          <p className="text-sm text-muted-foreground">
            Issued by {COMPANY.legalName} · CIN {COMPANY.cin} · GSTIN {COMPANY.gstin} · Effective from the official
            AllBoutiqs launch date · Registered office: {COMPANY.officeAddress}
          </p>
        </>
      }
      sections={sections}
    />
  );
}
