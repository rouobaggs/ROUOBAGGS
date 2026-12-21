"use client";

import Link from "next/link";
import { use, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Header,Footer,ProductCard,colorHex } from "@/components/Storefront";
import { money,discount } from "@/lib/catalog";
import { useShopStore } from "@/lib/shop-store";

export const dynamic = "force-dynamic";

export default function ProductPage({params}:{params:Promise<{slug:string}>}){
 const router = useRouter();
 const {products,catalogLoaded,addToCart,wishlist,toggleWishlist}=useShopStore();
 const [quantity,setQuantity]=useState(1);
 const [colour,setColour]=useState("");
 const [activeImg,setActiveImg]=useState(0);
 const [zoomed,setZoomed]=useState(false);
 const [zoomPos,setZoomPos]=useState({x:50,y:50});
 const {slug}=use(params);
 const p=products.find(x=>x.slug===slug);
 const selectedColourEarly = colour || p?.colors[0] || "";
 const variant = p?.variants?.find(v=>v.colour.toLowerCase()===selectedColourEarly.toLowerCase());
 const images = useMemo(()=> p ? [...new Set([variant?.image, ...(p.images||[]), p.image].filter(Boolean))] as string[] : [],[p,variant]);
 const similar = useMemo(()=> p ? products.filter(x=>x.id!==p.id && (x.category===p.category || x.collection===p.collection || x.colors.some(c=>p.colors.includes(c)))).slice(0,4) : [],[products,p]);
 if(!p) {
   if(!catalogLoaded) return <><Header/><main className="catalogue"><div className="empty-state" aria-live="polite"><p className="eyebrow">ROUO</p><h1>Loading this design…</h1></div></main><Footer/></>;
   return <><Header/><main className="catalogue"><div className="empty-state"><h1>We could not find that design</h1><Link href="/shop" className="button">Browse the collection</Link></div></main><Footer/></>;
 }
 const selectedColour=selectedColourEarly;
 const saved=wishlist.includes(p.id);
 const availableStock = variant ? variant.stock : p.stock;
 const out=availableStock<=0;
 const mainImg = images[Math.min(activeImg, images.length-1)] || p.image;
 const buyNow=()=>{ addToCart(p.id,selectedColour,quantity); router.push("/checkout"); };
 return <><Header/><main className="catalogue"><div className="catalogue-layout product-detail-layout">
 <div>
   <div style={{overflow:"hidden"}} onMouseMove={e=>{const r=e.currentTarget.getBoundingClientRect();setZoomPos({x:((e.clientX-r.left)/r.width)*100,y:((e.clientY-r.top)/r.height)*100});}} onMouseEnter={()=>setZoomed(true)} onMouseLeave={()=>setZoomed(false)}>
     <img src={mainImg} alt={p.name} className="detail-image" style={{transformOrigin:`${zoomPos.x}% ${zoomPos.y}%`,transform:zoomed?"scale(1.9)":"scale(1)"}}/>
   </div>
   {images.length>1&&<div className="detail-thumbs">{images.map((src,i)=><button key={i} type="button" className={i===activeImg?"active":""} onClick={()=>setActiveImg(i)} aria-label={`View image ${i+1}`}><img src={src} alt=""/></button>)}</div>}
   <p className="checkout-note">Hover to zoom. Colour variants use the same photography.</p>
 </div>
 <div className="detail-info">
   <p className="eyebrow">{p.collections?.join(" · ")||p.collection} COLLECTION</p>
   <h1>{p.name}</h1>
   {typeof p.rating==="number"&&<p className="rating">★ {p.rating} · {p.ratingCount ?? 0} reviews</p>}
   <div className="price"><strong>{money(p.price)}</strong>{p.mrp>p.price&&<s>{money(p.mrp)}</s>}{discount(p)>0&&<span>{discount(p)}% OFF</span>}</div>
   <p className="detail-description">{p.description || `A refined everyday companion crafted in ${p.material.toLowerCase()}, with thoughtful proportions and an elegant finish.`}</p>
   <h3>Colour</h3><div className="detail-colours">{p.colors.map(c=>{const v=p.variants?.find(x=>x.colour.toLowerCase()===c.toLowerCase());return <button type="button" key={c} className={selectedColour===c?"active":""} onClick={()=>{setColour(c);setActiveImg(0);}}><span className="detail-colour-dot" style={{background:colorHex(c)}}/>{c}{v&&v.stock<=0?" (sold out)":""}</button>;})}</div>
   <p className="stock">{out?<><strong>Out of stock</strong>{variant?` in ${variant.colour}`:""}</>:<><strong>In stock:</strong> {availableStock} pieces{variant?` in ${variant.colour}`:""}</>}{variant?.sku&&<> · SKU {variant.sku}</>}</p>
   <div className="detail-actions"><div className="quantity detail-quantity"><button onClick={()=>setQuantity(Math.max(1,quantity-1))} aria-label="Decrease quantity">−</button><span>{quantity}</span><button onClick={()=>setQuantity(Math.min(Math.max(availableStock,1),quantity+1))} aria-label="Increase quantity">+</button></div><button className="button dark-button" disabled={out} onClick={()=>addToCart(p.id,selectedColour,Math.min(quantity,Math.max(availableStock,1)))}>Add to Cart</button><button className={saved?"detail-wishlist active":"detail-wishlist"} onClick={()=>toggleWishlist(p.id)} aria-label="Toggle wishlist">♡</button></div>
   <button className="button buy-button" disabled={out} onClick={buyNow}>Buy Now</button>
   <div className="specifications"><p><strong>Material:</strong> {p.material}</p><p><strong>Size:</strong> {p.size}</p><p><strong>Strap:</strong> {p.strap}</p><p><strong>SKU:</strong> {p.sku}</p><p><strong>Category:</strong> {p.category}</p><p><strong>Collection:</strong> {p.collections?.join(", ")||p.collection}</p></div>
 </div></div>
 <section className="section similar"><div className="section-heading row"><div><p className="eyebrow">YOU MAY ALSO LOVE</p><h2>Similar pieces</h2></div></div><div className="product-grid">{similar.map(x=><ProductCard key={x.id} product={x}/>)}</div></section></main><Footer/></>;
}
