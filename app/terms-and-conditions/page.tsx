import type { Metadata } from "next";
import PolicyPage from "@/components/PolicyPage";

export const metadata: Metadata = {
  title: "Terms & Conditions — ROUO",
  description: "The terms that apply when you shop with ROUO.",
};

export default function TermsAndConditions() {
  return (
    <PolicyPage
      eyebrow="LEGAL"
      title="Terms & Conditions"
      summary="These terms govern your use of the ROUO website and any purchase you make from us. By browsing or ordering, you agree to them."
      updated="23 December 2026"
      current="/terms-and-conditions"
      sections={[
        {
          id: "acceptance",
          title: "Acceptance of these terms",
          body: (
            <>
              <p>
                These Terms &amp; Conditions (“Terms”) apply to this website and to every order placed through it by ROUO (“ROUO”, “we”, “us”).
                By accessing the site or placing an order you confirm that you have read, understood and accepted these Terms, our{" "}
                <a href="/privacy-policy">Privacy Policy</a>, <a href="/shipping-policy">Shipping Policy</a> and{" "}
                <a href="/refund-policy">Returns &amp; Refund Policy</a>. If you do not agree, please do not use the site.
              </p>
            </>
          ),
        },
        {
          id: "eligibility",
          title: "Who can shop with us",
          body: (
            <>
              <p>
                You must be at least 18 years old and legally able to enter into a contract to place an order. If you are under 18, you may use
                the store only with the involvement of a parent or lawful guardian. You agree that the contact and delivery details you give us
                are accurate, current and belong to you or are used with the owner’s permission.
              </p>
            </>
          ),
        },
        {
          id: "products-pricing",
          title: "Products, descriptions and pricing",
          body: (
            <>
              <ul>
                <li>All prices are listed in Indian Rupees (INR) and are the amounts payable for the product at the time you place your order, before any shipping charge or coupon shown at checkout.</li>
                <li>We work hard to describe every bag accurately. Photographs are genuine photographs of our products; colours can still look slightly different from screen to screen, and handmade or natural materials may vary subtly.</li>
                <li>Products are subject to availability. If an item sells out or its stock changes before your payment is confirmed, we will tell you and, where payment has already been taken, refund it in full.</li>
                <li>We may correct pricing or typographical errors and may limit quantities per customer.</li>
              </ul>
            </>
          ),
        },
        {
          id: "orders",
          title: "Placing an order",
          body: (
            <>
              <p>
                Adding items to your bag is a request to buy. A contract is formed only when we confirm your order and receive payment in full.
                After checkout you will see an order confirmation with a ROUO order number (for example RO-XXXX); keep it safe for tracking and
                returns. We may decline or cancel an order if we suspect fraud, an error in price or stock, or misuse of offers, and will refund
                any amount already paid.
              </p>
            </>
          ),
        },
        {
          id: "payment",
          title: "Payment",
          body: (
            <>
              <p>
                Orders are prepaid through our payment partner <strong>Razorpay</strong>, using the methods shown at checkout (such as UPI, cards,
                netbanking and wallets). The amount is calculated and verified on our server, including delivery charges and any valid coupon.
                Cash on Delivery is not currently offered. Please do not share your card number, PIN, OTP or UPI PIN with anyone — ROUO staff will
                never ask for them.
              </p>
            </>
          ),
        },
        {
          id: "shipping",
          title: "Shipping and delivery",
          body: (
            <>
              <p>
                Shipping is free on orders of ₹2,500 and above and ₹99 on orders below that. Dispatch and delivery timelines, tracking and
                serviceable pins are set out in our <a href="/shipping-policy">Shipping Policy</a>.
              </p>
            </>
          ),
        },
        {
          id: "returns",
          title: "Returns, exchanges and refunds",
          body: (
            <>
              <p>
                Unused items in their original condition can be returned within 7 days of delivery. Damaged, defective or incorrect items are
                replaced or refunded in full. The complete process, timelines and exceptions are in our{" "}
                <a href="/refund-policy">Returns &amp; Refund Policy</a>.
              </p>
            </>
          ),
        },
        {
          id: "coupons",
          title: "Coupon codes and offers",
          body: (
            <>
              <p>
                Coupon codes are valid only for the period, minimum order value and products shown with the code. Only one code can be used per
                order, codes cannot be exchanged for cash, and we may withdraw or cancel an offer if it is misused or if an order using it is
                cancelled or refunded.
              </p>
            </>
          ),
        },
        {
          id: "acceptable-use",
          title: "Use of the website",
          body: (
            <>
              <p>You agree not to:</p>
              <ul>
                <li>use the site for any unlawful purpose or to place fraudulent orders;</li>
                <li>copy, scrape, resell or attempt to extract our catalogue, photographs or code without our written permission;</li>
                <li>upload photos or messages that are illegal, obscene, hateful or infringe someone else’s rights;</li>
                <li>interfere with the site, introduce malicious code, or attempt to access another person’s account or our administrative areas.</li>
              </ul>
              <p>
                Our visual search and ROUO Assistant are provided to help you shop. You are responsible for the photos you choose to upload and
                confirm that you have the right to use them.
              </p>
            </>
          ),
        },
        {
          id: "intellectual-property",
          title: "Intellectual property",
          body: (
            <>
              <p>
                The ROUO name, logo, product photographs, designs, product descriptions, text and the layout of this website are owned by ROUO
                and protected by applicable law. You may not reproduce or use them commercially without our written consent. When you upload a
                photo to visual search or the assistant, you keep ownership of it and you give us permission to process it solely to answer that
                request.
              </p>
            </>
          ),
        },
        {
          id: "liability",
          title: "Limitation of liability",
          body: (
            <>
              <p>
                We provide the website on an “as available” basis and work to keep it accurate and available, but we do not promise uninterrupted
                or error-free operation. To the maximum extent permitted by law, ROUO is not liable for indirect or consequential losses, and our
                total liability for any order is limited to the amount you paid for that order. Nothing in these Terms limits rights you have
                under consumer protection law that cannot be excluded.
              </p>
            </>
          ),
        },
        {
          id: "governing-law",
          title: "Governing law and disputes",
          body: (
            <>
              <p>
                These Terms are governed by the laws of India. Please contact us first so we can try to resolve any issue quickly. If a dispute
                cannot be settled amicably, the courts in India having jurisdiction over our registered place of business will have jurisdiction.
              </p>
            </>
          ),
        },
        {
          id: "changes-to-terms",
          title: "Changes to these terms",
          body: (
            <>
              <p>
                We may update these Terms from time to time. The version published on this page at the time you place an order applies to that
                order. The “Last updated” date above shows when they last changed.
              </p>
            </>
          ),
        },
        {
          id: "contact",
          title: "Contact us",
          body: (
            <>
              <p>
                For any question about these Terms or an order, reach us through the <a href="/contact">Contact page</a> or the email address shown
                at the bottom of this page. We usually reply within one business day.
              </p>
            </>
          ),
        },
      ]}
    />
  );
}
