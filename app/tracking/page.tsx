"use client";
import { useState } from "react";
import { Header,Footer } from "@/components/Storefront";

type Order = { orderNumber:string; status:string; paymentStatus:string; total?:number; createdAt?:string; customer?:{name?:string;city?:string}; items?:{name?:string;quantity?:number}[] };

export default function Tracking(){
 const [value,setValue]=useState("");
 const [order,setOrder]=useState<Order|null>(null);
 const [error,setError]=useState("");
 const [busy,setBusy]=useState(false);
 async function submit(e:React.FormEvent){
   e.preventDefault(); setBusy(true); setError(""); setOrder(null);
   try{
     const res=await fetch(`/api/orders?number=${encodeURIComponent(value.trim())}`);
     const d=await res.json();
     if(!res.ok) setError(d.error||"Order not found.");
     else setOrder(d.order);
   }catch{ setError("Could not reach the server. Please try again."); }
   setBusy(false);
 }
 return <><Header/><main className="inner-page"><p className="eyebrow">ORDER SUPPORT</p><h1>Track your order</h1>
 <form onSubmit={submit} style={{maxWidth:560,margin:"35px auto",display:"flex"}}><input value={value} onChange={e=>setValue(e.target.value)} placeholder="Order number (e.g. RO-XXXX)" required style={{height:52,flex:1,border:"1px solid #dfd0c7",padding:"0 16px"}}/><button className="button" disabled={busy} style={{margin:0,borderLeft:0,background:"#251d1a",color:"white"}}>{busy?"Tracking…":"Track"}</button></form>
 {error&&<p role="alert" className="form-message">{error}</p>}
 {order&&<div className="simple-card" style={{maxWidth:560,margin:"24px auto",textAlign:"left"}}><p>ORDER {order.orderNumber}</p><p style={{textTransform:"none",letterSpacing:0,fontSize:15}}>Status: <strong>{order.status}</strong></p><p style={{textTransform:"none",letterSpacing:0,fontSize:14}}>Payment: {order.paymentStatus}{order.total?` · ₹${order.total.toLocaleString("en-IN")}`:""}</p>{order.items&&<p style={{textTransform:"none",letterSpacing:0,fontSize:14}}>{order.items.map(i=>`${i.name} ×${i.quantity}`).join(", ")}</p>}{order.createdAt&&<p style={{textTransform:"none",letterSpacing:0,fontSize:13}}>Placed {new Date(order.createdAt).toLocaleDateString("en-IN")}</p>}</div>}
 </main><Footer/></>;
}
