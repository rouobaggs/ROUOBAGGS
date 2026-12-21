"use client";

import { useState } from "react";
import { Header, Footer } from "@/components/Storefront";
import { useShopStore } from "@/lib/shop-store";
import { money } from "@/lib/catalog";

type PaymentResult = { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string };
type RazorpayOptions = { key: string; amount: number; currency: string; name: string; description: string; order_id: string; prefill: { name: string; email: string; contact: string }; theme: { color: string }; handler: (result: PaymentResult) => void; modal: { ondismiss: () => void } };
type RazorpayInstance = { open: () => void; on: (event: string, callback: (response: { error?: { description?: string } }) => void) => void };
declare global { interface Window { Razorpay?: new (options: RazorpayOptions) => RazorpayInstance } }

type AppliedCoupon = { code: string; discount: number; description: string };

export default function Checkout() {
  const { products, cart, removeFromCart } = useShopStore();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [code, setCode] = useState("");
  const [applied, setApplied] = useState<AppliedCoupon | null>(null);
  const [couponError, setCouponError] = useState("");
  const [applying, setApplying] = useState(false);

  const subtotal = cart.reduce((sum, item) => sum + (products.find(p => p.id === item.productId)?.price || 0) * item.quantity, 0);
  const shipping = subtotal >= 2500 ? 0 : subtotal ? 99 : 0;
  const discount = applied ? Math.min(applied.discount, subtotal) : 0;
  const total = Math.max(0, subtotal + shipping - discount);

  async function loadRazorpay() {
    if (window.Razorpay) return true;
    return new Promise<boolean>(resolve => {
      const script = document.createElement("script");
      script.src = "https://checkout.razorpay.com/v1/checkout.js";
      script.onload = () => resolve(Boolean(window.Razorpay));
      script.onerror = () => resolve(false);
      document.body.appendChild(script);
    });
  }

  async function applyCoupon() {
    const entered = code.trim();
    if (!entered) { setCouponError("Enter a coupon code."); return; }
    setApplying(true);
    setCouponError("");
    try {
      const response = await fetch("/api/coupons/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: entered, subtotal }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "That coupon could not be applied.");
      setApplied({ code: result.code, discount: result.discount, description: result.description || "" });
      setCode(result.code);
    } catch (error) {
      setApplied(null);
      setCouponError(error instanceof Error ? error.message : "That coupon could not be applied.");
    } finally {
      setApplying(false);
    }
  }

  function removeCoupon() {
    setApplied(null);
    setCode("");
    setCouponError("");
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!cart.length) { setMessage("Your bag is empty."); return; }
    setBusy(true); setMessage("");
    const form = new FormData(event.currentTarget);
    const customer = { name: `${form.get("firstName")} ${form.get("lastName")}`.trim(), email: String(form.get("email")), phone: String(form.get("phone")), address: String(form.get("address")), city: String(form.get("city")), state: String(form.get("state")), pin: String(form.get("pin")) };
    try {
      const response = await fetch("/api/payment/order", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ customer, items: cart, code: applied?.code }) });
      const order = await response.json();
      if (!response.ok) throw new Error(order.error || "Could not start payment.");
      if (!await loadRazorpay() || !window.Razorpay) throw new Error("Secure payment checkout could not load. Please try again.");
      const gateway = new window.Razorpay({ key: order.keyId, amount: order.amount, currency: order.currency, name: "ROUO", description: "Handbag order", order_id: order.orderId, prefill: { name: customer.name, email: customer.email, contact: customer.phone }, theme: { color: "#b97767" }, modal: { ondismiss: () => { setBusy(false); setMessage("Payment was not completed. Your bag is saved."); } }, handler: async (result: PaymentResult) => {
        try {
          const verified = await fetch("/api/payment/verify", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(result) });
          const confirmation = await verified.json();
          if (!verified.ok) throw new Error(confirmation.error || "Payment verification failed.");
          cart.forEach(item => removeFromCart(item.productId, item.colour));
          removeCoupon();
          setMessage(`Order ${confirmation.orderNumber} is confirmed. A payment confirmation will be sent to your email.`);
        } catch (error) { setMessage(error instanceof Error ? error.message : "Payment received; confirmation is pending."); }
        finally { setBusy(false); }
      } });
      gateway.on("payment.failed", response => { setBusy(false); setMessage(response.error?.description || "Payment failed. Your bag is saved so you can try again."); });
      gateway.open();
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not start payment."); setBusy(false); }
  }

  return <><Header/><main className="catalogue"><div className="catalogue-heading"><p className="eyebrow">SECURE CHECKOUT</p><h1>Delivery details</h1></div>{cart.length===0&&message.startsWith("Order ")?<div className="empty-state"><h2>Thank you for your order</h2><p>{message}</p></div>:<form className="checkout-layout" onSubmit={submit}><div className="checkout-fields"><h2>Where should we send it?</h2><div className="checkout-inputs">{[["firstName","First name"],["lastName","Last name"],["email","Email address"],["phone","Phone number"],["address","Street address"],["city","City"],["state","State"],["pin","PIN code"]].map(([name,label])=><input key={name} name={name} required type={name==="email"?"email":"text"} inputMode={name==="pin"||name==="phone"?"numeric":undefined} minLength={name==="pin"?6:undefined} maxLength={name==="pin"?6:undefined} placeholder={label} aria-label={label}/>)}</div><h2>Payment</h2><p>UPI · Debit and credit cards · Net banking</p><p className="checkout-note">Your payment details are handled securely by Razorpay.</p><button className="button dark-button" type="submit" disabled={busy||!cart.length}>{busy?"Connecting to payment…":"Continue to secure payment"}</button>{message&&<p role="status" className="form-message">{message}</p>}</div><aside className="order-summary"><h2>Order summary</h2>{cart.map(item=>{const p=products.find(product=>product.id===item.productId);return p?<p key={item.productId+item.colour}><span>{p.name} × {item.quantity}</span><strong>{money(p.price*item.quantity)}</strong></p>:null})}<p><span>Subtotal</span><strong>{money(subtotal)}</strong></p><p><span>Shipping</span><strong>{shipping?money(shipping):"Complimentary"}</strong></p><div className="coupon-field">{applied?<div className="coupon-applied"><span>{applied.code} applied — you save {money(discount)}</span><button type="button" onClick={removeCoupon}>Remove</button></div>:<><div className="coupon-row"><input value={code} onChange={event=>{setCode(event.target.value.toUpperCase());setCouponError("");}} placeholder="Offer code" aria-label="Coupon code" autoComplete="off" maxLength={24}/><button type="button" className="button" onClick={applyCoupon} disabled={applying||!code.trim()}>{applying?"Checking…":"Apply"}</button></div>{couponError?<span className="form-message" role="alert">{couponError}</span>:<span className="coupon-hint">Have an offer code? Apply it here.</span>}</>}</div>{discount?<p><span>Discount</span><strong>−{money(discount)}</strong></p>:null}<div className="summary-total"><span>Total</span><strong>{money(total)}</strong></div>{applied?<p className="coupon-hint">The discount is confirmed on the payment step.</p>:null}</aside></form>}</main><Footer/></>;
}
