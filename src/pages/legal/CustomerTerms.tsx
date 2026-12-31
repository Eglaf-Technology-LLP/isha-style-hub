import { Link } from "react-router-dom";
import { GrievanceContact, LegalPage, type LegalSection } from "@/components/legal/LegalPage";
import { COMPANY, telHref } from "@/lib/company";
import { CUSTOMER_TERMS_VERSION, LEGAL_PATHS } from "@/lib/legal";

const link = "text-primary underline-offset-4 hover:underline";

// The client's Customer Terms & Conditions, Version 2.3 (December 2026), word
// for word. The section numbers are the Point numbers the text (and the
// Return & Refund Policy) refers to, so keep the order. The mobile app's copy
// is generated from this file (scripts/legal_from_website.py on the app
// branch): keep to p, ul, strong, Link, a and GrievanceContact.
const sections: LegalSection[] = [
  // ---------------------------------------------------------------- PART A
  {
    id: "about",
    part: "Part A – About AllBoutiqs",
    title: "Who we are",
    body: (
      <>
        <p>
          AllBoutiqs is an online marketplace for selected boutiques and designer brands, run by {COMPANY.legalName}{" "}
          (CIN {COMPANY.cin} · GSTIN {COMPANY.gstin}), registered office {COMPANY.officeAddress}.
        </p>
        <p>
          Every product is sold by the boutique (seller) shown on the product page. AllBoutiqs does not make or own the
          products. We run the website, take your payment, check every order at our office before it is sent to you,
          arrange delivery, returns and refunds, and handle your complaints.
        </p>
      </>
    ),
  },
  {
    id: "these-terms",
    title: "These Terms",
    body: (
      <p>
        These Terms &amp; Conditions, our{" "}
        <Link to={LEGAL_PATHS.returns} className={link}>
          Return &amp; Refund Policy
        </Link>{" "}
        and our{" "}
        <Link to={LEGAL_PATHS.privacy} className={link}>
          Privacy Policy
        </Link>{" "}
        apply when you use allboutiqs.com or the app, create an account or place an order. When you create an account,
        you tick one box to agree to the Privacy Policy and these Terms. The box is never pre-ticked, and a second box
        for offers is optional. When you place an order, you agree to these Terms, our Return &amp; Refund Policy and
        our Privacy Policy, as shown at checkout.
      </p>
    ),
  },
  {
    id: "who-can-buy",
    title: "Who can buy",
    body: (
      <p>
        You must be 18 or older and able to make a legal contract in India. A parent or guardian may buy for a minor. At
        present we deliver only within India.
      </p>
    ),
  },
  {
    id: "account",
    title: "Your account",
    body: (
      <>
        <p>
          You can log in with your email or mobile number using a password or a one-time password (OTP). Keep your
          details correct and your login safe. You are responsible for orders placed from your account. Tell us at once
          if you think someone else has used it.
        </p>
        <p>
          You can also order without logging in. When you place the order, your AllBoutiqs account is created
          automatically with the email address or mobile number you fill in with your delivery address, especially your
          email address, so please enter it correctly. To track your order, log in with the same email address or mobile
          number and a one-time password (OTP), then open{" "}
          <Link to="/orders" className={link}>
            My Orders
          </Link>
          .
        </p>
      </>
    ),
  },
  // ---------------------------------------------------------------- PART B
  {
    id: "products",
    part: "Part B – Products and prices",
    title: "Product and seller details",
    body: (
      <p>
        Each product page shows the product details, price, sizes or length, colours, buying choices, “Return Available”
        or “Return Not Available”, Cash on Delivery status and delivery dates. It also shows the seller’s name, address,
        GSTIN, customer-care contact and grievance officer, the country of origin and, where the law requires,
        manufacturer or packer details.
      </p>
    ),
  },
  {
    id: "colours-handwork",
    title: "Colours, handwork and photos",
    body: (
      <p>
        Colours can look slightly different on different screens. Handmade and hand-embroidered pieces can have small
        irregularities – this is part of handwork, not a defect. A difference of up to ±1 inch from the stated garment
        measurement, and up to ±2% of the stated length for sarees and fabric, is normal unless the product page promises
        an exact size. Where photos are AI-enhanced or show an AI-generated model, the product page says so.
      </p>
    ),
  },
  {
    id: "prices",
    title: "Prices",
    body: (
      <p>
        All prices are in Indian Rupees and are the final price including all taxes (GST). Any delivery charge is shown
        on the product page and at checkout; the full amount you pay is always shown before you pay. If a price is
        clearly wrong because of a technical or typing error, we may cancel the order and refund you in full. From 1
        January 2027, when a product is on discount, its earlier price shown is the lowest price in the previous 30 days.
      </p>
    ),
  },
  {
    id: "offers",
    title: "Offers and coupons",
    body: (
      <p>
        Offers and coupon codes have their own conditions (validity, minimum order, eligible products), shown with the
        offer. Unless stated, offers cannot be combined. We may withdraw an offer that is misused.
      </p>
    ),
  },
  // ---------------------------------------------------------------- PART C
  {
    id: "buying-choices",
    part: "Part C – Sizes, customisation and measurements",
    title: "Buying choices",
    body: (
      <p>
        A product may offer one or more choices: <strong>Ready to Ship</strong> (made and in stock),{" "}
        <strong>Standard Size</strong> (sizes XS to 6XL, made after you order) and <strong>Custom Fit</strong> (made to
        your own measurements). Check the boutique’s Size guide before you order. Options such as sleeves, lining or
        length are shown with their price and extra days before you pay. The basic design of a product cannot be changed.
      </p>
    ),
  },
  {
    id: "measurements",
    title: "Custom Fit measurements",
    body: (
      <p>
        Give your measurements in the AllBoutiqs measurement form when you place your order, using the video and body
        diagram for help. You confirm them before stitching starts; they are then locked, and any change makes a new
        version that you confirm again.
      </p>
    ),
  },
  {
    id: "custom-fit",
    title: "Making your Custom Fit piece",
    body: (
      <p>
        You are responsible for the measurements you give. Every custom garment keeps a 1-inch seam margin. The
        boutique’s making time starts on the day your measurements are confirmed. The boutique never contacts you
        directly; our team may call you to help. Custom Fit orders must be paid online.
      </p>
    ),
  },
  // ---------------------------------------------------------------- PART D
  {
    id: "orders",
    part: "Part D – Orders, payment and delivery",
    title: "Placing an order",
    body: (
      <p>
        Your order is a request to buy. You receive an order confirmation by email or message. If your cart has products
        from more than one boutique, each boutique’s products become a separate order and may arrive in separate parcels.
        We may contact you to confirm an order where needed.
      </p>
    ),
  },
  {
    id: "payment",
    title: "Payment",
    body: (
      <p>
        You can pay by UPI, debit or credit card, net banking, wallets, EMI or Cash on Delivery, as shown at checkout.
        Online payments are processed by our licensed payment partner; AllBoutiqs does not store your full card details.
      </p>
    ),
  },
  {
    id: "cod",
    title: "Cash on Delivery",
    body: (
      <>
        <p>
          Cash on Delivery is available only where the product page shows it and for eligible PIN codes and order values.
          It is not available for Custom Fit orders. We may stop Cash on Delivery for an account after repeated refused
          or failed deliveries.
        </p>
        <p>
          <strong>COD fee:</strong> Cash on Delivery orders have a COD fee of 3% of the order value + 18% GST, shown at
          checkout before you place the order. No COD fee is charged if a COD order is cancelled. Once a COD order is
          delivered, the COD fee is not refunded, even if the order is returned later. This does not apply if the product
          is damaged, defective or wrong; in that case the COD fee is also refunded.
        </p>
        <p>
          <strong>COD refunds:</strong> A COD refund is never paid in cash. If the product is marked “Return Available”
          and you request the return within the 24-hour return window, you can take the full product price in your
          AllBoutiqs Wallet, or a transfer to your bank account or UPI ID minus 5% + 18% GST. If the product is damaged,
          defective, wrong or different from the listing, report it in My Orders within 24 hours of delivery with clear
          photos (compulsory): you get a full refund with no deduction, even if it is “Return Not Available”. Every
          returned product is first checked at the AllBoutiqs warehouse, and the refund is made after this check.
        </p>
      </>
    ),
  },
  {
    id: "emi",
    title: "EMI",
    body: (
      <p>
        EMI depends on your bank and card. Any interest or fee is charged by your bank as shown at checkout. No-Cost EMI
        is offered only on products where it is shown.
      </p>
    ),
  },
  {
    id: "tax-invoice",
    title: "Tax invoice",
    body: (
      <p>
        The tax invoice is issued in the boutique’s name as seller, marked “Sold through AllBoutiqs Marketplace”. You get
        a PDF copy in your account and a printed copy inside the parcel.
      </p>
    ),
  },
  {
    id: "delivery",
    title: "Delivery",
    body: (
      <p>
        Each product page shows a “Delivery by” date for your PIN code. A piece made for you also shows the estimated
        days until it ships. The date includes the boutique’s making or packing time, up to 3 working days for our quality
        check, and courier time. It is an estimate. Weather, holidays or courier issues can sometimes cause a delay, and
        in such cases we may update you. Please give a correct address and phone number and be available to receive the
        parcel.
      </p>
    ),
  },
  {
    id: "receiving",
    title: "Receiving your parcel",
    body: (
      <p>
        Check that the outer packaging is sealed before you accept the parcel. Do not accept a parcel that is open or
        clearly damaged, and tell us at once. For high-value orders we suggest recording a short unboxing video; it helps
        us settle any claim quickly.
      </p>
    ),
  },
  // ---------------------------------------------------------------- PART E
  {
    id: "cancellations",
    part: "Part E – Cancellations and payments",
    title: "Cancellations & Refunds",
    body: (
      <>
        <p>
          <strong>24-hour cancellation window:</strong> You can cancel your order within 24 hours of placing it, wherever
          cancellation is available for that product. The 24 hours run continuously and include Sundays and holidays.
          After 24 hours, the order cannot be cancelled.
        </p>
        <p>Example: if you order on Sunday at 10:00 AM, you can cancel until Monday at 10:00 AM.</p>
        <ul>
          <li>
            <strong>If you cancel a prepaid order</strong> (within the 24-hour window), choose how you would like your
            refund: a 100% refund to your AllBoutiqs Wallet, with no deduction; or a refund to your original payment
            method, with a 5% cancellation fee (GST included).
          </li>
          <li>
            <strong>If your order is cancelled by the boutique or by AllBoutiqs</strong> – for example if the product is
            unavailable, the boutique cannot complete it, the price was clearly wrong, payment failed, or fraud or misuse
            is suspected – you receive a 100% refund with no deduction, to your original payment method or your AllBoutiqs
            Wallet, whichever you prefer.
          </li>
          <li>
            <strong>Cancelled COD orders</strong> – no payment was taken, so there is nothing to refund and no charge.
          </li>
          <li>
            <strong>Returns</strong> – refunded as per our{" "}
            <Link to={LEGAL_PATHS.returns} className={link}>
              Return &amp; Refund Policy
            </Link>
            .
          </li>
        </ul>
        <p>Cancellation refunds are processed within 7 working days.</p>
      </>
    ),
  },
  {
    id: "payment-disputes",
    title: "Payment disputes, chargebacks & bank holds",
    body: (
      <>
        <p>
          If your payment is later reversed, disputed, held or frozen by your bank, a payment partner or a cyber-crime
          authority, even months after your order:
        </p>
        <ul>
          <li>the order amount remains payable by you;</li>
          <li>
            we may cancel undelivered orders, hold refunds and wallet balance, and suspend your account until it is
            resolved;
          </li>
          <li>you must clear the amount or get the hold removed within 7 days of our notice;</li>
          <li>
            we may recover the amount and costs by legal means and share order details with the bank, payment partner or
            authority.
          </li>
        </ul>
      </>
    ),
  },
  // ---------------------------------------------------------------- PART F
  {
    id: "returns",
    part: "Part F – Returns and the AllBoutiqs Wallet",
    title: "Returns and refunds",
    body: (
      <p>
        Returns, damaged, defective, wrong or different products, customised products, return pickup, inspection and return
        refunds are covered by our{" "}
        <Link to={LEGAL_PATHS.returns} className={link}>
          Return &amp; Refund Policy
        </Link>
        , which forms part of these Terms. A link to it is shown on every product page.
      </p>
    ),
  },
  {
    id: "wallet",
    title: "AllBoutiqs Wallet",
    body: (
      <p>
        Your AllBoutiqs Wallet balance is shown in your account and can be used any time to shop on AllBoutiqs. It cannot
        be withdrawn as cash or transferred, and no interest is paid on the balance.
      </p>
    ),
  },
  // ---------------------------------------------------------------- PART G
  {
    id: "reviews",
    part: "Part G – Using the website",
    title: "Reviews",
    body: (
      <p>
        Only customers who bought the product can review it. Reviews must be honest and about your own experience. Paid,
        fake or abusive reviews are not allowed. We may remove reviews that break these Terms or the law; we do not remove
        a review only because it is negative.
      </p>
    ),
  },
  {
    id: "not-allowed",
    title: "Not allowed",
    body: (
      <p>
        Do not use false details, place fake orders, misuse returns, coupons or Cash on Delivery, copy content using bots
        or scrapers, try to hack the website, or upload anything unlawful. We may block an account or cancel orders where
        we find misuse, and we may also take legal action where appropriate.
      </p>
    ),
  },
  {
    id: "content-brands",
    title: "Our content and brands",
    body: (
      <p>
        The AllBoutiqs name, logo and website content belong to AllBoutiqs; product photos and designs belong to the
        boutiques. Do not copy them for commercial use. If you believe a listing infringes your rights, write to{" "}
        <a href={`mailto:${COMPANY.grievanceOfficer.email}`} className={link}>
          {COMPANY.grievanceOfficer.email}
        </a>{" "}
        with details; we will review it.
      </p>
    ),
  },
  {
    id: "ranking",
    title: "How products are ordered",
    body: (
      <p>
        Products are ranked by relevance to your search, availability, delivery time, ratings and newness. Any sponsored
        or promoted product is marked “Sponsored”.
      </p>
    ),
  },
  {
    id: "messages",
    title: "Messages",
    body: (
      <p>
        Order, delivery, return and refund updates are always sent by email, SMS or WhatsApp. Tick the offers box to also
        get our offers and new arrivals. If you ever receive a message you do not want, reply STOP or write to us, and we
        will stop it.
      </p>
    ),
  },
  // ---------------------------------------------------------------- PART H
  {
    id: "responsibility",
    part: "Part H – Legal",
    title: "Our responsibility",
    body: (
      <p>
        The boutique is responsible for the product it sells, including its quality. AllBoutiqs is responsible for the
        services we provide: payment, delivery, returns, refunds and complaint handling. Our check before dispatch is an
        extra step to help you; it does not make AllBoutiqs responsible for the product. We are not responsible for
        indirect loss. Nothing in these Terms removes your rights under the Consumer Protection Act, 2019 or any right the
        law does not allow us to exclude.
      </p>
    ),
  },
  {
    id: "errors",
    title: "Errors",
    body: (
      <p>
        Our platform is run by people and technology, so errors in price, stock, description or delivery date can happen.
        If we find an error, we may cancel the order with a full refund, or correct it with your consent. Please contact
        our customer support for any error.
      </p>
    ),
  },
  {
    id: "outside-control",
    title: "Events outside our control",
    body: (
      <p>
        We are not responsible for delays caused by events outside our reasonable control, such as natural disasters,
        strikes, pandemics, government orders or courier or network failures. We will tell you and, if an order cannot be
        completed, refund you in full.
      </p>
    ),
  },
  {
    id: "changes",
    title: "Changes to these Terms",
    body: (
      <p>
        We may update these Terms. The latest version is always on allboutiqs.com, and we tell you about important
        changes. Your order is governed by the version in force when you placed it, unless the law requires otherwise.
      </p>
    ),
  },
  {
    id: "changes-law",
    title: "Law and disputes",
    body: (
      <p>
        These Terms are governed by the laws of India. Subject to your right to approach a Consumer Commission under the
        Consumer Protection Act, 2019, courts at {COMPANY.jurisdiction} have jurisdiction. You can also contact the
        National Consumer Helpline on 1915.
      </p>
    ),
  },
  {
    id: "contact",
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
          Version 2.3 · December 2026 · replaces Customer Terms &amp; Conditions Version 2.2 (November 2026). Read with
          the AllBoutiqs Return &amp; Refund Policy and Privacy Policy.
        </p>
      </>
    ),
  },
];

export default function CustomerTerms() {
  return (
    <LegalPage
      eyebrow="For customers of AllBoutiqs"
      title="Terms & Conditions"
      version={CUSTOMER_TERMS_VERSION}
      intro={
        <>
          <p>
            Please read these Terms before you buy. In short: every product is sold by a boutique; we check it before it
            reaches you; you can cancel within 24 hours; returns follow our Return &amp; Refund Policy.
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
