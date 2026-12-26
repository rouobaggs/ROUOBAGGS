import type { Metadata } from "next";
import PolicyPage from "@/components/PolicyPage";

export const metadata: Metadata = {
  title: "Returns & Refund Policy — ROUO",
  description: "How returns, exchanges and refunds work at ROUO.",
};

export default function RefundPolicy() {
  return (
    <PolicyPage
      eyebrow="CUSTOMER CARE"
      title="Returns & Refund Policy"
      summary="We want you to love the bag you order. If something is not right, here is exactly how returns, exchanges and refunds work."
      updated="23 December 2026"
      current="/refund-policy"
      sections={[
        {
          id: "the-short-version",
          title: "The short version",
          body: (
            <>
              <ul>
                <li><strong>7 days</strong> to request a return after delivery, for unused items in their original condition.</li>
                <li><strong>Damaged, defective or wrong item?</strong> Tell us within 48 hours of delivery and we will replace it or refund you in full, including any shipping paid.</li>
                <li><strong>Refunds</strong> go back to the payment method you used and usually reach you within 5–7 business days of our approval.</li>
              </ul>
            </>
          ),
        },
        {
          id: "returns",
          title: "Return eligibility",
          body: (
            <>
              <p>To be accepted, a return must meet all of the following:</p>
              <ul>
                <li>You ask for the return within <strong>7 days</strong> of the delivery date.</li>
                <li>The bag is unused, unwashed and unworn, with no marks, odours, scratches or damage caused after delivery.</li>
                <li>All original packaging, dust bag, straps, tags, cards and accessories are included and in the condition you received them.</li>
                <li>You can share the ROUO order number (it starts with RO-) and, where relevant, photos of the item and its packaging.</li>
              </ul>
              <p>The following cannot be returned:</p>
              <ul>
                <li>items that have been used or damaged after delivery, including by the courier during a return trip if not packed securely;</li>
                <li>items marked as final sale or non-returnable on the product page at the time of purchase;</li>
                <li>free gifts, promotional items or accessories bought as part of a bundle unless the bundle is returned in full.</li>
              </ul>
            </>
          ),
        },
        {
          id: "damaged-or-wrong",
          title: "Damaged, defective or incorrect items",
          body: (
            <>
              <p>
                Please open your parcel carefully. If the bag arrives damaged or you received the wrong design or colour, contact us within{" "}
                <strong>48 hours of delivery</strong> with your order number and clear photos of the item, the outer packaging and the shipping
                label. Once we have checked the photos, we will arrange a free return pickup and send a replacement where stock allows, or give
                you a full refund — including any delivery charge you paid. If you prefer, we can also offer a coupon of the same value for future
                use.
              </p>
              <p>
                If the parcel looks damaged or tampered with when it arrives, you may refuse delivery and let us know — we will sort it out at no
                cost to you.
              </p>
            </>
          ),
        },
        {
          id: "how-to-return",
          title: "How to start a return",
          body: (
            <>
              <ol>
                <li>
                  Email us or use our <a href="/contact">Contact page</a> with the subject “Return request”, your order number and the reason you
                  would like to return the item.
                </li>
                <li>Our team replies within one business day with a return authorisation and pickup details.</li>
                <li>
                  Pack the bag securely with all tags and accessories and keep it ready for our courier partner. Please hand over the parcel only
                  to the authorised courier our team confirms to you.
                </li>
                <li>
                  Once the item reaches us, we inspect it within 2 business days and email you the outcome. We recommend keeping the pickup
                  receipt until your refund is complete.
                </li>
              </ol>
              <p>
                For change-of-mind returns, we will tell you before pickup whether a return pickup fee applies and how much it is. For damaged,
                defective or wrong items, pickup is always free.
              </p>
            </>
          ),
        },
        {
          id: "refund-timeline",
          title: "Refund method and timeline",
          body: (
            <>
              <p>
                Once your return is approved, your refund is sent back through Razorpay to the original payment method (UPI, card, netbanking or
                wallet) or the bank account used. We issue the refund within 2 business days of approval; the bank or payment provider then
                normally takes <strong>5–7 business days</strong> to credit it. If you paid by a method that cannot receive a refund (for example
                an expired card or closed account), we will contact you to arrange a bank transfer or a coupon.
              </p>
              <p>
                Delivery charges are refunded only when the whole order is cancelled before dispatch or when the item is damaged, defective or
                wrong. If you return part of an order after a free-shipping threshold was met, the free-shipping status is re-checked on the
                remaining items.
              </p>
            </>
          ),
        },
        {
          id: "exchanges",
          title: "Exchanges",
          body: (
            <>
              <p>
                If you would like a different colour or design, tell us when you request a return. We will help you place a new order and, where
                stock is available, keep the piece you want aside until your return is received. Exchanges are subject to stock availability and
                the same 7-day eligibility rules.
              </p>
            </>
          ),
        },
        {
          id: "cancellations",
          title: "Cancelling an order",
          body: (
            <>
              <p>
                You can cancel free of charge any time before your order is dispatched by contacting us with your order number. If you have
                already paid, we will refund the full amount, including delivery charges. Once an order has been handed to the courier, it cannot
                be cancelled — you can return it after delivery under this policy instead. ROUO may also cancel an order if an item becomes
                unavailable or if we suspect misuse, in which case any payment is refunded in full.
              </p>
            </>
          ),
        },
        {
          id: "failed-payments",
          title: "Failed or deducted payments",
          body: (
            <>
              <p>
                If money is deducted but the order is not confirmed, the amount is normally reversed automatically by your bank or UPI app within
                5–7 business days. If it does not appear, contact us with your order number (if you have one), the transaction reference and the
                date — we will check the payment status with Razorpay and help you get your money back.
              </p>
            </>
          ),
        },
        {
          id: "contact-returns",
          title: "Need help?",
          body: (
            <>
              <p>
                Our customer care team is here to help with returns, refunds or exchanges. Reach us through the <a href="/contact">Contact page</a>{" "}
                or the email address shown at the bottom of this page. Please quote your order number so we can help you faster.
              </p>
            </>
          ),
        },
      ]}
    />
  );
}
