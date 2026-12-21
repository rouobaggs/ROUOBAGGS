"use client";

import Link from "next/link";
import { Header,Footer } from "@/components/Storefront";
import { useShopStore } from "@/lib/shop-store";
import { money } from "@/lib/catalog";

export default function Cart(){
 const {products,cart,updateCartQuantity,removeFromCart}=useShopStore();
 const rows=cart.map(item=>({item,product:products.find(p=>p.id===item.productId)})).filter(row=>row.product);
 const subtotal=rows.reduce((sum,row)=>sum+(row.product?.price||0)*row.item.quantity,0);
 const shipping=subtotal===0||subtotal>=2500?0:99;
 return <><Header/><main className="catalogue" style={{minHeight:"60vh"}}><div className="catalogue-heading"><p className="eyebrow">YOUR SELECTION</p><h1>Shopping Bag</h1></div>{rows.length===0?<div className="empty-state"><h2>Your bag is empty</h2><p>Discover a piece that feels uniquely yours.</p><Link href="/shop" className="button">Continue shopping</Link></div>:<div className="cart-layout"><div className="cart-items">{rows.map(({item,product})=>product&&<article className="cart-row" key={`${item.productId}-${item.colour}`}><img src={product.image} alt={product.name}/><div className="cart-row-info"><p className="product-category">{product.category}</p><h2>{product.name}</h2>{item.colour&&<p>Colour: {item.colour}</p>}<strong>{money(product.price)}</strong><button className="remove-link" onClick={()=>removeFromCart(item.productId,item.colour)}>Remove</button></div><div className="quantity"><button onClick={()=>updateCartQuantity(item.productId,item.colour,item.quantity-1)}>−</button><span>{item.quantity}</span><button onClick={()=>updateCartQuantity(item.productId,item.colour,item.quantity+1)}>+</button></div></article>)}</div><aside className="order-summary"><h2>Order summary</h2><p><span>Subtotal</span><strong>{money(subtotal)}</strong></p><p><span>Shipping</span><strong>{shipping===0?"Complimentary":money(shipping)}</strong></p><div className="summary-total"><span>Total</span><strong>{money(subtotal+shipping)}</strong></div><Link href="/checkout" className="button checkout-button">Proceed to checkout</Link></aside></div>}</main><Footer/></>;
}
