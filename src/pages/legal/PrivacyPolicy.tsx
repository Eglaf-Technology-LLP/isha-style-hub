import { Link } from "react-router-dom";
import { GrievanceContact, LegalPage, type LegalSection } from "@/components/legal/LegalPage";
import { COMPANY, telHref } from "@/lib/company";
import { LEGAL_PATHS, PRIVACY_POLICY_VERSION } from "@/lib/legal";

const link = "text-primary underline-offset-4 hover:underline";

// The client's Privacy Policy for customers and boutiques, Version 2.3
// (December 2026), word for word. The section numbers are the Point numbers
// the text refers to, so keep the order. Product pages link to
// #grievance-officer. The mobile app's copy is generated from this file
// (scripts/legal_from_website.py on the app branch): keep to p, ul, strong,
// Link, a and GrievanceContact.
const sections: LegalSection[] = [
  {
    id: "about",
    title: "About this Privacy Policy",
    body: (
      <>
        <p>
          This Privacy Policy explains how AllBoutiqs collects, uses, shares, protects and keeps personal data, and how you
          can use your rights. It covers everyone who uses AllBoutiqs: customers, boutiques and designer brands (sellers),
          and visitors to our website and app.
        </p>
        <p>
          <strong>AllBoutiqs Private Limited</strong>
        </p>
        <p>
          AllBoutiqs is operated by {COMPANY.legalName}, a company incorporated in India. For the purposes of the Digital
          Personal Data Protection Act, 2023, AllBoutiqs is the Data Fiduciary for the personal data described here.
        </p>
        <p>Registered office: {COMPANY.officeAddress}</p>
        <p>CIN: {COMPANY.cin}</p>
        <p>GSTIN: {COMPANY.gstin}</p>
        <p>
          This Policy follows the Digital Personal Data Protection Act, 2023 and the Digital Personal Data Protection Rules,
          2025, the Information Technology Act, 2000 and its rules, and the Consumer Protection (E-Commerce) Rules, 2020, as
          amended. It can be read on its own: you do not need any other document to understand what data we collect and why.
          This Policy is published in English; on request, we will provide it in any language listed in the Eighth Schedule
          to the Constitution of India.
        </p>
      </>
    ),
  },
  {
    id: "arrangement",
    title: "How this Policy is arranged",
    body: (
      <>
        <ul>
          <li>
            <strong>Part A – Customers:</strong> for anyone who browses, creates an account, orders, returns or contacts us.
          </li>
          <li>
            <strong>Part B – Boutiques and designer brands:</strong> for anyone who registers, is selected and sells on
            AllBoutiqs.
          </li>
          <li>
            <strong>Common sections</strong> (cookies, security, retention, your rights, complaints and changes) apply to
            everyone.
          </li>
        </ul>
        <p>If you are both a customer and a boutique, both parts apply to you.</p>
      </>
    ),
  },
  {
    id: "in-short",
    title: "In short",
    body: (
      <ul>
        <li>We collect only the data we need to run the marketplace, complete orders and payments, and meet the law.</li>
        <li>We never sell your personal data.</li>
        <li>Boutiques do not get customers’ phone numbers or email addresses.</li>
        <li>Customer data and boutique data are used only for the purposes written here.</li>
        <li>
          You can ask to see, correct or delete your data, withdraw consent, or complain – details in Points 22 to 26.
        </li>
      </ul>
    ),
  },
  // ---------------------------------------------------------------- PART A
  {
    id: "what-we-collect",
    part: "Part A – Customers",
    title: "What we collect from customers",
    body: (
      <ul>
        <li>Name, mobile number and email address.</li>
        <li>Billing and delivery address with PIN code.</li>
        <li>Account and login details, including one-time passwords (OTP) sent to your email or phone.</li>
        <li>Orders, order history, returns, refunds and cancellations.</li>
        <li>Wishlist, cart and product enquiries.</li>
        <li>
          Body measurements you give for Custom Fit or Standard Size orders, and your saved measurement profile.
        </li>
        <li>
          Payment details needed to process a payment (we do not store full card, UPI or banking credentials), and bank or
          UPI details you give for a COD refund.
        </li>
        <li>Messages, calls and emails with our support team.</li>
        <li>Reviews, ratings, photos and videos you submit.</li>
        <li>Device, browser, IP address, cookies and website usage data.</li>
        <li>Information needed to prevent fraud and resolve disputes.</li>
      </ul>
    ),
  },
  {
    id: "how-we-use-it",
    title: "Why we use customer data",
    body: (
      <ul>
        <li>To create and manage your account and verify your login.</li>
        <li>To process orders, payments, returns, refunds and cancellations.</li>
        <li>To pack, quality-check and deliver your order through our logistics partners.</li>
        <li>To make custom-fit garments using the measurements you confirm.</li>
        <li>To give customer support and handle complaints.</li>
        <li>To send order and service updates (these are not promotions).</li>
        <li>To send offers and promotions with your consent (Point 9).</li>
        <li>To prevent fraud, misuse of returns or COD, and unauthorised access.</li>
        <li>To improve the website, app and your shopping experience.</li>
        <li>To meet tax, accounting and legal requirements, including GST invoices.</li>
      </ul>
    ),
  },
  {
    id: "what-boutiques-see",
    title: "What boutiques see about your order",
    body: (
      <>
        <p>
          Boutiques see only what they need to make and pack your order: order ID, product, size, measurements for custom
          orders, price, order status, and your city and state.
        </p>
        <p>
          Your name and address appear on the boutique’s copy of the GST tax invoice only where the law requires it. Your
          phone number and email address are never shared with the boutique. All communication between you and the boutique
          goes through AllBoutiqs.
        </p>
        <p>
          Boutiques may use order information only to complete your order and meet legal or tax obligations. They may not
          contact you, add you to their own marketing, or share your details.
        </p>
      </>
    ),
  },
  {
    id: "who-we-share-with",
    title: "Who else receives customer data",
    body: (
      <>
        <p>We share only what each party needs:</p>
        <ul>
          <li>
            <strong>Payment partners</strong> (such as Razorpay) – to process payments and refunds.
          </li>
          <li>
            <strong>Courier and logistics partners</strong> (such as Shiprocket) – your name, delivery address and phone
            number, to deliver your order and pick up returns.
          </li>
          <li>
            <strong>Technology, hosting, analytics and customer-support providers</strong> who work for us under
            confidentiality.
          </li>
          <li>
            <strong>Advertising and measurement platforms</strong> (such as Meta and Google) – website usage and campaign
            data, as explained in Point 18.
          </li>
          <li>
            <strong>Our professional advisers</strong> (such as our chartered accountant and lawyers).
          </li>
          <li>
            <strong>Banks, payment partners and cyber-crime or law-enforcement authorities</strong> – order and payment
            details, where needed for payment disputes, chargebacks and fraud checks.
          </li>
          <li>
            <strong>The government e-way bill portal</strong> (ewaybillgst.gov.in) – your name and delivery address, to
            create e-way bills for orders above ₹50,000.
          </li>
          <li>
            <strong>Government authorities, courts or law-enforcement agencies</strong>, only where the law requires.
          </li>
        </ul>
        <p>We never sell customer data.</p>
      </>
    ),
  },
  {
    id: "payments",
    title: "Payments",
    body: (
      <p>
        Payments are processed by authorised payment partners under their own security standards. AllBoutiqs does not store
        complete card, UPI or net-banking credentials. For Cash on Delivery refunds, we ask for the bank or UPI details
        needed to send the refund.
      </p>
    ),
  },
  {
    id: "promotions",
    title: "Promotions and your consent",
    body: (
      <>
        <p>
          Promotional messages (offers by WhatsApp, SMS or email) are sent with your consent, given by ticking the separate,
          optional offers box. This box is not required to shop.
        </p>
        <p>
          You can stop promotions at any time by using the unsubscribe link, replying STOP, or writing to us. Order,
          delivery, refund and security messages continue even after you stop promotions, because they are needed to serve
          you.
        </p>
        <p>Simply browsing products does not make you a lead for promotions.</p>
      </>
    ),
  },
  {
    id: "reviews-measurements",
    title: "Reviews, photos and measurements",
    body: (
      <>
        <p>
          Reviews, ratings, photos and videos you submit may be shown on AllBoutiqs and used to promote the marketplace, as
          explained when you submit them. Please do not include another person’s personal data without their permission.
        </p>
        <p>
          Measurements you give are used only to make your order and are kept in your profile so you can reuse them. You can
          update or delete them from your account.
        </p>
      </>
    ),
  },
  // ---------------------------------------------------------------- PART B
  {
    id: "boutique-data",
    part: "Part B – Boutiques and designer brands",
    title: "What we collect from boutiques",
    body: (
      <ul>
        <li>
          <strong>Registration details:</strong> boutique or brand name, owner or authorised person’s name, mobile number,
          WhatsApp number, email, city, PIN code, year established, Instagram, website and description.
        </li>
        <li>
          <strong>Business and tax details:</strong> GSTIN and GST certificate, PAN, MSME/Udyam number (if any), business
          type and entity documents (for example partnership deed or certificate of incorporation).
        </li>
        <li>
          <strong>Identity proof</strong> of the owner or authorised person, such as Aadhaar and PAN.
        </li>
        <li>
          <strong>Bank details:</strong> account holder name, account number, IFSC and cancelled cheque or bank proof.
        </li>
        <li>Customer-care contact and Grievance Officer details.</li>
        <li>Product listings, photos, videos, prices, stock, size charts and dispatch times.</li>
        <li>Orders, invoices, settlements, payouts and tax records (GST TCS and Income-tax TDS).</li>
        <li>Messages, calls and emails with our team, and dashboard login and activity records.</li>
      </ul>
    ),
  },
  {
    id: "boutique-use",
    title: "Why we use boutique data",
    body: (
      <ul>
        <li>To review registrations and select boutiques.</li>
        <li>To verify identity, business and tax details before onboarding.</li>
        <li>To create and secure the seller dashboard.</li>
        <li>To list and promote products, with credit to the boutique.</li>
        <li>To generate GST tax invoices in the boutique’s name, on its behalf.</li>
        <li>To process weekly settlements and payouts to the registered bank account.</li>
        <li>To deposit GST TCS and Income-tax TDS and issue tax certificates.</li>
        <li>To arrange pickups, quality checks, deliveries and returns.</li>
        <li>To handle customer complaints, returns and disputes.</li>
        <li>To meet legal, tax and audit requirements.</li>
      </ul>
    ),
  },
  {
    id: "boutique-public",
    title: "What is shown publicly about a boutique",
    body: (
      <>
        <p>
          The law requires marketplaces to show certain seller details to customers. On the product and boutique pages we
          show: business name, business address, GSTIN, MSME/Udyam number (if any), website and email (if any), customer-care
          contact, Grievance Officer name, designation and contact, country of origin, return, refund, warranty and delivery
          information, and ratings.
        </p>
        <p>Aadhaar, PAN, bank details and identity documents are never shown publicly.</p>
      </>
    ),
  },
  {
    id: "boutique-sharing",
    title: "Who receives boutique data",
    body: (
      <>
        <ul>
          <li>
            <strong>Customers</strong> – only the public seller details listed in Point 13.
          </li>
          <li>
            <strong>Payment partners</strong> (such as Razorpay) – for settlements and payouts.
          </li>
          <li>
            <strong>Courier and logistics partners</strong> (such as Shiprocket) – pickup address and contact, for
            collecting parcels.
          </li>
          <li>
            <strong>Tax authorities</strong> – GST TCS and Income-tax TDS filings in your name.
          </li>
          <li>
            <strong>The government e-way bill portal</strong> (ewaybillgst.gov.in) – your business name, GSTIN and pickup
            address, to create e-way bills on your behalf.
          </li>
          <li>
            <strong>Our professional advisers and technology providers</strong>, under confidentiality.
          </li>
          <li>
            <strong>Government authorities, courts or law-enforcement agencies</strong>, only where the law requires.
          </li>
        </ul>
        <p>We never sell boutique data.</p>
      </>
    ),
  },
  {
    id: "boutique-retention",
    title: "How long we keep boutique data",
    body: (
      <ul>
        <li>
          <strong>Invoices, settlement and tax records:</strong> at least 72 months from the due date of the annual GST
          return for that year, or longer if any appeal or proceeding is pending (CGST Act, Section 36), and as required
          under income-tax law.
        </li>
        <li>
          <strong>Account, identity and bank details:</strong> while you sell on AllBoutiqs and after that only as long as
          the law requires or a dispute remains open.
        </li>
        <li>
          <strong>Registrations not selected:</strong> kept only while they are reasonably needed for later selection
          rounds, then deleted on request or when no longer needed.
        </li>
      </ul>
    ),
  },
  // ------------------------------------------------------- COMMON SECTIONS
  {
    id: "legal-basis",
    part: "Common sections – For everyone",
    title: "Legal basis",
    body: (
      <p>
        We process personal data with your consent, or for legitimate uses allowed by the Digital Personal Data Protection
        Act, 2023, such as when you voluntarily give data for a specific purpose (for example placing an order or
        registering as a boutique), or to meet a legal obligation, a court order, or tax and accounting requirements.
      </p>
    ),
  },
  {
    id: "consent",
    title: "Your consent",
    body: (
      <>
        <p>
          When you create an account or register, one tick accepts the Terms and confirms you have read this Policy:
        </p>
        <ul>
          <li>
            Customers tick one box to agree to the Privacy Policy and the Terms &amp; Conditions; boutiques tick “I agree to
            the Terms &amp; Working Process and have read the Privacy Policy”. The box is never pre-ticked and links to the
            documents named in it. At checkout there is no box: the page shows links to the Terms &amp; Conditions, the
            Return &amp; Refund Policy and this Policy, and placing the order means you agree to them.
          </li>
          <li>
            Agreeing is acceptance of the contract (the Terms). Reading this Policy is an acknowledgement only – it is not
            consent to any extra purpose. We record the version, date and time of your acceptance.
          </li>
          <li>
            Promotions (customers): a separate and optional tick for our offers and news. You can shop without it.
          </li>
        </ul>
        <p>
          Data you give us to place an order, register as a boutique, receive a payout or get support is used only for that
          purpose, as the Digital Personal Data Protection Act, 2023 allows (Point 16). Where we need your consent for any
          other purpose, we will ask for it separately, for that specific purpose only, before using your data.
        </p>
        <p>
          You can withdraw any consent at any time, as easily as you gave it, by writing to{" "}
          <a href={`mailto:${COMPANY.grievanceOfficer.email}`} className={link}>
            {COMPANY.grievanceOfficer.email}
          </a>{" "}
          (for promotions, also by using the unsubscribe link or replying STOP). After withdrawal we stop processing for
          that purpose, except where the law requires us to keep data. Withdrawal does not affect anything done before it,
          and some services (such as completing an open order or payout) may then not be possible.
        </p>
      </>
    ),
  },
  {
    id: "cookies",
    title: "Cookies and analytics",
    body: (
      <>
        <p>We use cookies, pixels and similar tools of two kinds:</p>
        <ul>
          <li>
            <strong>Essential cookies:</strong> needed for login, cart, checkout, security and fraud prevention. The website
            cannot work without them.
          </li>
          <li>
            <strong>Analytics and advertising tools:</strong> such as the Meta Pixel and Google tags, used to measure and
            improve our website and our ads.
          </li>
        </ul>
        <p>You can block or delete cookies in your browser settings; some features may then not work.</p>
      </>
    ),
  },
  {
    id: "security",
    title: "Security and data breaches",
    body: (
      <>
        <p>
          We use reasonable technical and organisational safeguards, including access controls, encryption where appropriate,
          and monitoring of access to personal data. We keep security logs for at least one year to detect and investigate
          unauthorised access.
        </p>
        <p>
          If a personal data breach happens, we will inform the affected people and the Data Protection Board of India as the
          law requires, explaining what happened, the likely impact and what we are doing about it.
        </p>
        <p>
          No system on the internet is completely secure, but we work to protect your data at all times.
        </p>
      </>
    ),
  },
  {
    id: "how-long",
    title: "How long we keep data",
    body: (
      <p>
        We keep personal data only as long as it is needed for the purpose for which it was collected, or as long as the law
        requires (for example tax, accounting and consumer-protection records). After that it is deleted or made anonymous.
        Boutique records follow Point 15.
      </p>
    ),
  },
  {
    id: "outside-india",
    title: "Processing outside India",
    body: (
      <p>
        Some of our technology and service providers may store or process data outside India. Where this happens, we follow
        the restrictions set by the Government of India under the Digital Personal Data Protection Act, 2023.
      </p>
    ),
  },
  {
    id: "your-rights",
    title: "Your rights",
    body: (
      <>
        <ul>
          <li>
            <strong>Access:</strong> ask what personal data we hold about you and how we use it.
          </li>
          <li>
            <strong>Correction and updating:</strong> ask us to correct inaccurate or incomplete data.
          </li>
          <li>
            <strong>Erasure:</strong> ask us to delete data that is no longer needed, unless the law requires us to keep it.
          </li>
          <li>
            <strong>Withdraw consent:</strong> at any time, as explained in Point 17.
          </li>
          <li>
            <strong>Grievance:</strong> raise a ticket, email or call us with any question or complaint about how your data
            is handled.
          </li>
          <li>
            <strong>Nominate:</strong> choose a person to use these rights for you in case of death or incapacity.
          </li>
        </ul>
        <p>
          To use any right, write to{" "}
          <a href={`mailto:${COMPANY.grievanceOfficer.email}`} className={link}>
            {COMPANY.grievanceOfficer.email}
          </a>{" "}
          from your registered email or contact us through the details in Point 26. We may ask you to verify your identity.
        </p>
      </>
    ),
  },
  {
    id: "children",
    title: "Children",
    body: (
      <p>
        AllBoutiqs is meant for people aged 18 and above. We do not knowingly collect personal data of children. If a child’s
        data must be processed, we will first obtain verifiable consent from a parent or lawful guardian as the law requires.
        If we learn that a child’s data was collected without such consent, we will delete it.
      </p>
    ),
  },
  {
    id: "legal-disclosure",
    title: "Legal disclosure",
    body: (
      <p>
        We may disclose personal data where reasonably necessary to comply with the law, a court order or a government
        request, to prevent fraud or misuse, to enforce our Terms, or to protect the rights and safety of customers,
        boutiques and AllBoutiqs.
      </p>
    ),
  },
  {
    id: "third-party-links",
    title: "Third-party links",
    body: (
      <p>
        Our website may link to other websites or services, such as a boutique’s Instagram page. Their privacy practices are
        their own; please read their policies.
      </p>
    ),
  },
  {
    id: "grievance-officer",
    title: "Grievance Officer and complaints",
    body: (
      <>
        <GrievanceContact />
        <p>
          WhatsApp:{" "}
          <a href={COMPANY.whatsappUrl} target="_blank" rel="noopener noreferrer" className={link}>
            {COMPANY.whatsapp}
          </a>{" "}
          (WhatsApp only)
        </p>
        <p>
          Every complaint gets a ticket number. We aim to acknowledge every complaint within 24 hours and to resolve it
          within 7 days, as required by Rule 3(2)(a)(i) of the Information Technology (Intermediary Guidelines and Digital
          Media Ethics Code) Rules, 2021, as amended by G.S.R. 120(E) dated 10 February 2026. Certain content-removal
          complaints have shorter legal deadlines, and we follow those.
        </p>
        <p>
          If you are not satisfied with our reply on a personal-data complaint, you may complain to the Data Protection Board
          of India.
        </p>
      </>
    ),
  },
  {
    id: "changes",
    title: "Changes to this Policy",
    body: (
      <p>
        We may update this Policy when the law, our services or our practices change. The latest version is always on
        allboutiqs.com. Where the law requires, we will notify you or ask for fresh consent.
      </p>
    ),
  },
  {
    id: "related-documents",
    title: "Related documents",
    body: (
      <>
        <p>
          Read this Policy together with the{" "}
          <Link to={LEGAL_PATHS.terms} className={link}>
            Customer Terms &amp; Conditions
          </Link>{" "}
          and the{" "}
          <Link to={LEGAL_PATHS.returns} className={link}>
            Return &amp; Refund Policy
          </Link>{" "}
          for customers, and the{" "}
          <Link to={LEGAL_PATHS.sellerTerms} className={link}>
            Terms &amp; Working Process
          </Link>{" "}
          for boutiques. This Privacy Policy is a separate document and is not part of either Terms.
        </p>
        <p>
          <strong>Need assistance?</strong>
        </p>
        <p>
          Email{" "}
          <a href={`mailto:${COMPANY.supportEmail}`} className={link}>
            {COMPANY.supportEmail}
          </a>{" "}
          · Privacy and grievances:{" "}
          <a href={`mailto:${COMPANY.grievanceOfficer.email}`} className={link}>
            {COMPANY.grievanceOfficer.email}
          </a>
        </p>
        <p>
          WhatsApp{" "}
          <a href={COMPANY.whatsappUrl} target="_blank" rel="noopener noreferrer" className={link}>
            {COMPANY.whatsapp}
          </a>{" "}
          (WhatsApp only)
        </p>
        <p>
          Call{" "}
          <a href={telHref(COMPANY.supportPhone)} className={link}>
            {COMPANY.supportPhone}
          </a>{" "}
          | 12:00 PM – 8:00 PM
        </p>
        <p>Team AllBoutiqs · India’s Premium Boutique Marketplace</p>
      </>
    ),
  },
];

export default function PrivacyPolicy() {
  return (
    <LegalPage
      eyebrow="For customers and boutiques & designer brands"
      title="Privacy Policy"
      version={PRIVACY_POLICY_VERSION}
      intro={
        <p className="text-sm text-muted-foreground">
          Issued by {COMPANY.legalName} · CIN {COMPANY.cin} · GSTIN {COMPANY.gstin} · Effective from the official AllBoutiqs
          launch date · Registered office: {COMPANY.officeAddress}
        </p>
      }
      sections={sections}
    />
  );
}
