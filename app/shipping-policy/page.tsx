import type { Metadata } from "next";
import PolicyPage from "@/components/PolicyPage";

export const metadata: Metadata = {
  title: "Shipping Policy — ROUO",
  description: "Delivery charges, dispatch times, tracking and serviceable pincodes for ROUO orders.",
};

export default function ShippingPolicy() {
  return (
    <PolicyPage
      eyebrow="CUSTOMER CARE"
      title="Shipping Policy"
      summary="Everything you need to know about delivery charges, dispatch times, tracking your parcel and what happens if something goes wrong in transit."
      updated="23 December 2026"
      current="/shipping-policy"
      sections={[
        {
          id: "where-we-ship",
          title: "Where we ship",
          body: (
            <>
              <p>
                We currently deliver to pincodes across India. If your pincode is not serviceable by our courier partners, we will tell you as
                soon as possible and refund any payment in full. We do not currently offer international shipping.
              </p>
            </>
          ),
        },
        {
          id: "charges",
          title: "Delivery charges",
          body: (
            <>
              <div className="policy-table-wrap">
                <table className="policy-table">
                  <tbody>
                    <tr>
                      <th>Order value</th>
                      <td>Delivery charge</td>
                    </tr>
                    <tr>
                      <th>₹2,500 and above</th>
                      <td><strong>Free</strong> standard delivery</td>
                    </tr>
                    <tr>
                      <th>Below ₹2,500</th>
                      <td><strong>₹99</strong> per order</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <p>
                The exact charge is always shown at checkout before you pay. Delivery charges are calculated after any coupon discount has been
                applied. All orders are prepaid; Cash on Delivery is not currently available.
              </p>
            </>
          ),
        },
        {
          id: "dispatch",
          title: "Dispatch and delivery times",
          body: (
            <>
              <ul>
                <li><strong>Processing:</strong> paid orders are usually packed and handed to our courier partner within 1–2 business days (Monday to Saturday, excluding public holidays).</li>
                <li><strong>Delivery:</strong> most metro and tier-1 cities receive their order in 2–4 business days after dispatch; other serviceable pincodes typically take 3–7 business days.</li>
                <li><strong>Remote or special-area pincodes</strong> can take a little longer, and festive or sale periods may add 1–2 days.</li>
              </ul>
              <p>
                Once you are on the checkout page, you can enter your pincode to see an estimated delivery time before you pay. Estimates are
                for guidance and are not guaranteed dates.
              </p>
            </>
          ),
        },
        {
          id: "tracking",
          title: "Tracking your order",
          body: (
            <>
              <p>
                After payment is confirmed you will receive an order number (for example RO-XXXX). Once your parcel is handed to the courier, you
                can follow its progress on our <a href="/tracking">Track your order</a> page using your order number. Courier tracking can take a
                few hours after dispatch to show the first update.
              </p>
            </>
          ),
        },
        {
          id: "delivery-address",
          title: "Address and delivery attempts",
          body: (
            <>
              <ul>
                <li>Please check your address, pincode and phone number carefully before paying. We can only change an address before dispatch, and we may not be able to reach the courier in time.</li>
                <li>Our courier partner will attempt delivery, normally up to two or three times on different days. Please keep your phone reachable for delivery updates.</li>
                <li>If all delivery attempts fail or you refuse the parcel, the order is returned to us. We will contact you once it arrives; any refund will be processed after deducting the actual forward and return shipping costs.</li>
              </ul>
            </>
          ),
        },
        {
          id: "delays",
          title: "Delays beyond our control",
          body: (
            <>
              <p>
                Weather events, floods, strikes, courier disruptions, public holidays and local restrictions can delay delivery. When this
                happens we will keep you informed by email and, where possible, offer an alternative. If your order has not arrived within{" "}
                <strong>10 business days</strong> of dispatch, contact us and we will investigate with the courier or send a replacement or refund.
              </p>
            </>
          ),
        },
        {
          id: "damaged-or-lost",
          title: "Damaged, tampered or lost parcels",
          body: (
            <>
              <p>
                Please open your parcel carefully when it arrives. If it is damaged or tampered with, you may refuse delivery, or accept it and
                contact us within <strong>48 hours</strong> with photos of the item and packaging so we can arrange a free replacement or refund.
                Full details are in our <a href="/refund-policy">Returns &amp; Refund Policy</a>. If a parcel is confirmed lost in transit, we will
                send a replacement where stock allows or refund you in full.
              </p>
            </>
          ),
        },
        {
          id: "shipping-questions",
          title: "Questions about delivery?",
          body: (
            <>
              <p>
                Reach our customer care team through the <a href="/contact">Contact page</a> or the email address shown at the bottom of this page,
                quoting your order number. We reply within one business day.
              </p>
            </>
          ),
        },
      ]}
    />
  );
}
