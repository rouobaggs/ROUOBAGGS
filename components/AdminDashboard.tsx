"use client";

"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Header, Footer } from "@/components/Storefront";
import { useShopStore, type Taxonomy, type Founder } from "@/lib/shop-store";
import type { Product, ProductVariant } from "@/lib/catalog";

type Order = { orderNumber:string; status:string; paymentStatus:string; total?:number; createdAt?:string; customer?:{name?:string;email?:string;phone?:string;city?:string}; items?:{name?:string;quantity?:number}[] };
type Message = { id:string; name:string; email:string; phone?:string; subject:string; message:string; status:string; createdAt:string };
type Customer = { email:string; name:string; phone:string; city:string; orders:number; paidOrders:number; totalSpent:number; firstOrderAt:string; lastOrderAt:string };
type Tab = "overview"|"products"|"categories"|"orders"|"messages"|"founder";
const STATUSES=["AWAITING_PAYMENT","CONFIRMED","PROCESSING","SHIPPED","OUT FOR DELIVERY","DELIVERED","CANCELLED","RETURNED"];
const emptyForm = {name:"",sku:"",category:"Handbags",collection:"Entry",colors:"Black, Brown, Cream",mrp:3999,price:2999,stock:10,material:"Premium Vegan Leather",size:"Standard",strap:"Adjustable",images:"",description:"",bestseller:false,newArrival:false};

export default function AdminDashboard({ adminName }:{ adminName:string }){
 const router=useRouter();
 const {products,setProducts,founder,setFounder,taxonomy,setTaxonomy,refreshProducts,refreshTaxonomy}=useShopStore();
 const [tab,setTab]=useState<Tab>("overview");
 const [message,setMessage]=useState("");
 const [orders,setOrders]=useState<Order[]>([]);
 const [messages,setMessages]=useState<Message[]>([]);
 const [customers,setCustomers]=useState<Customer[]>([]);
 const [editing,setEditing]=useState<Product|null>(null);
 const [form,setForm]=useState({...emptyForm});
 const [variants,setVariants]=useState<ProductVariant[]>([]);
 const [founderDraft,setFounderDraft]=useState<Founder|null>(null);
 // The founder form follows the store until the admin edits it. Using a draft
 // avoids a setState-in-effect sync.
 const founderForm = founderDraft ?? founder;
 const setFounderForm = (value: Founder) => setFounderDraft(value);
 const [newCategory,setNewCategory]=useState("");
 const [newCollection,setNewCollection]=useState("");
 const [visualIndex,setVisualIndex]=useState<{configured:boolean;total:number;indexed:number;pending:number;updatedAt:string}|null>(null);
 const [indexBusy,setIndexBusy]=useState(false);



 const headers=useCallback(()=>({"Content-Type":"application/json"}),[]);

 const loadData=useCallback(async()=>{
   const [o,m,c,v]=await Promise.allSettled([
     fetch("/api/orders",{cache:"no-store"}),
     fetch("/api/contact",{cache:"no-store"}),
     fetch("/api/customers",{cache:"no-store"}),
     fetch("/api/visual-index",{cache:"no-store"}),
   ]);
   if(o.status==="fulfilled"&&o.value.ok){ const d=await o.value.json(); setOrders(d.orders||[]); }
   else if(o.status==="fulfilled"&&o.value.status===401){ setMessage("Your admin session has expired. Please sign in again."); }
   if(m.status==="fulfilled"&&m.value.ok){ const d=await m.value.json(); setMessages(d.messages||[]); }
   if(c.status==="fulfilled"&&c.value.ok){ const d=await c.value.json(); setCustomers(d.customers||[]); }
   if(v.status==="fulfilled"&&v.value.ok){ setVisualIndex(await v.value.json()); }
 },[]);

 useEffect(()=>{ const timer=setTimeout(()=>{ loadData(); },300); return ()=>clearTimeout(timer); },[loadData]);

 async function signOut(){
   try{ await fetch("/api/auth/logout",{method:"POST"}); }catch{}
   router.push("/login?portal=admin");
   router.refresh();
 }

 async function rebuildIndex(force:boolean){
   setIndexBusy(true);
   setMessage(force?"Rebuilding every product embedding…":"Indexing new or changed product photos…");
   try{
     const res=await fetch("/api/visual-index",{method:"POST",headers:headers(),body:JSON.stringify({force,max:100})});
     const data=await res.json().catch(()=>({}));
     if(!res.ok){ setMessage(data.error||"The visual index could not be rebuilt."); return; }
     setVisualIndex({configured:data.configured,total:data.total,indexed:data.indexed,pending:data.pending,updatedAt:data.updatedAt});
     setMessage(`Visual index: ${data.indexed} of ${data.total} designs indexed · ${data.embedded} embedded now${data.skipped?` · ${data.skipped} unchanged reused`:""}${data.failed?.length?` · ${data.failed.length} failed`:""}.`);
     if(data.failed?.length) setMessage(current=>`${current} First failure: ${data.failed[0].name} — ${data.failed[0].error}`);
   }catch{ setMessage("Could not reach the indexing endpoint."); }
   finally{ setIndexBusy(false); }
 }

 function resetForm(){ setEditing(null); setForm({...emptyForm}); setVariants([]); }

 async function saveProduct(event:React.FormEvent){
   event.preventDefault();
   const colors=form.colors.split(",").map(s=>s.trim()).filter(Boolean);
   if(!colors.length){ setMessage("Add at least one colour."); return; }
   if(form.price>form.mrp){ setMessage("Selling price cannot be higher than MRP."); return; }
   const imageList=form.images.split(/[\n,]/).map(s=>s.trim()).filter(Boolean);
   const base:Product = editing || { id: Math.max(0,...products.map(p=>p.id))+1, slug:"", sku:"", name:"", category:"Handbags", collection:"Entry", colors:[], mrp:0, price:0, stock:0, material:"", size:"", strap:"", image:"https://images.unsplash.com/photo-1584917865442-de89df76afd3?auto=format&fit=crop&w=900&q=85" };
   const slugBase=(editing?.slug)||form.name.toLowerCase().trim().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"");
   const cleanVariants=variants.filter(v=>v.colour.trim()).map(v=>({colour:v.colour.trim(),sku:v.sku.trim(),stock:Math.max(0,Math.floor(v.stock)||0),...(v.image?.trim()?{image:v.image.trim()}:{})}));
   const product:Product={...base,...form,slug:slugBase,sku:form.sku.trim()||base.sku||`RO-${Date.now().toString().slice(-6)}`,collections:[form.collection],colors,image:imageList[0]||base.image,images:imageList.length?imageList:[base.image],variants:cleanVariants,bestseller:form.bestseller,newArrival:form.newArrival,available:form.stock>0,createdAt:base.createdAt||new Date().toISOString(),rating:base.rating??4.5,ratingCount:base.ratingCount??0,salesCount:base.salesCount??0};
   const res=await fetch("/api/catalog",{method:"POST",headers:headers(),body:JSON.stringify(product)});
   if(res.ok){
     setMessage(editing?`${product.name} updated. Filters, counts and search now reflect the changes.`:`${product.name} added — it now appears in Shop All, its category/collection pages, filters and search.`);
     resetForm(); await Promise.all([refreshProducts(),refreshTaxonomy()]);
   } else {
     const e=await res.json().catch(()=>({})); setMessage(e.error||"The product could not be saved.");
   }
 }

 function startEdit(p:Product){
   setEditing(p);
   setTab("products");
   setForm({name:p.name,sku:p.sku,category:p.category,collection:p.collections?.[0]||p.collection,colors:p.colors.join(", "),mrp:p.mrp,price:p.price,stock:p.stock,material:p.material,size:p.size,strap:p.strap,images:[...(p.images||[]),p.image].filter((v,i,a)=>v&&a.indexOf(v)===i).join("\n"),description:p.description||"",bestseller:!!p.bestseller,newArrival:!!p.newArrival});
   setVariants(p.variants?.map(v=>({...v}))||[]);
   window.scrollTo({top:0,behavior:"smooth"});
 }

 async function removeProduct(id:number){
   if(!window.confirm("Delete this product? This cannot be undone.")) return;
   const res=await fetch(`/api/catalog?id=${id}`,{method:"DELETE"});
   if(res.ok){ setProducts(products.filter(p=>p.id!==id)); setMessage("Product removed."); await Promise.all([refreshProducts(),refreshTaxonomy()]); }
   else setMessage("Could not delete that product. Refresh and try again.");
 }

 async function updateOrderStatus(orderNumber:string,status:string){
   const res=await fetch("/api/orders",{method:"PATCH",headers:headers(),body:JSON.stringify({orderNumber,status})});
   if(res.ok){ setOrders(orders.map(o=>o.orderNumber===orderNumber?{...o,status}:o)); setMessage(`Order ${orderNumber} → ${status}`); }
   else setMessage("Could not update order status.");
 }

 async function markMessage(id:string,status:string){
   const res=await fetch("/api/contact",{method:"PATCH",headers:headers(),body:JSON.stringify({id,status})});
   if(res.ok){ setMessages(messages.map(m=>m.id===id?{...m,status}:m)); }
   else setMessage("Could not update the message.");
 }

 async function addTaxonomy(kind:"category"|"collection",name:string){
   if(!name.trim()) return;
   const res=await fetch("/api/taxonomy",{method:"POST",headers:headers(),body:JSON.stringify({kind,name})});
   const data=await res.json().catch(()=>({}));
   if(!res.ok){ setMessage(data.error||"Could not add it."); return; }
   setTaxonomy(data.taxonomy as Taxonomy);
   if(kind==="category") setNewCategory(""); else setNewCollection("");
   setMessage(`“${name.trim()}” added and live in navigation, filters and the shop.`);
   await refreshTaxonomy();
 }

 async function updateTaxonomy(kind:"category"|"collection",name:string,patch:{newName?:string;active?:boolean}){
   const res=await fetch("/api/taxonomy",{method:"PATCH",headers:headers(),body:JSON.stringify({kind,name,...patch})});
   const data=await res.json().catch(()=>({}));
   if(!res.ok){ setMessage(data.error||"Could not update it."); return; }
   setTaxonomy(data.taxonomy as Taxonomy);
   setMessage("Saved. Renames are applied to existing products automatically.");
   await Promise.all([refreshTaxonomy(),refreshProducts()]);
 }

 async function deleteTaxonomy(kind:"category"|"collection",name:string){
   if(!window.confirm(`Delete “${name}”? Deactivate instead if it is still in use.`)) return;
   const res=await fetch(`/api/taxonomy?kind=${kind}&name=${encodeURIComponent(name)}`,{method:"DELETE",headers:headers()});
   const data=await res.json().catch(()=>({}));
   if(!res.ok){ setMessage(data.error||"Could not delete it."); return; }
   setTaxonomy(data.taxonomy as Taxonomy); setMessage(`“${name}” deleted.`);
 }

 async function saveFounder(event:React.FormEvent){
   event.preventDefault();
   await setFounder(founderForm); setFounderDraft(null);
   setMessage("Founder section updated on the homepage.");
 }

 const revenue=orders.filter(o=>o.paymentStatus==="PAID").reduce((s,o)=>s+(o.total||0),0);
 const customerLifetime=customers.reduce((s,c)=>s+c.totalSpent,0);
 const lowStock=products.filter(p=>p.stock<=5);
 const totalCustomers=customers.length;
 const unread=messages.filter(m=>m.status==="NEW").length;
 const cards:[string,string|number][]=[["Total Products",products.length],["Total Orders",orders.length],["Total Customers",totalCustomers],["Revenue (paid)",`₹${revenue.toLocaleString("en-IN")}`],["Low Stock (≤5)",lowStock.length],["Open Messages",unread],["Customer Lifetime Value",`₹${customerLifetime.toLocaleString("en-IN")}`],["Entry",products.filter(p=>p.collections?.includes("Entry")||p.collection==="Entry").length],["Signature",products.filter(p=>p.collections?.includes("Signature")||p.collection==="Signature").length],["Premium",products.filter(p=>p.collections?.includes("Premium")||p.collection==="Premium").length]];

 const tabs:[Tab,string][]=[["overview","Overview"],["products",`Products (${products.length})`],["categories",`Categories & Collections (${taxonomy.categories.length+taxonomy.collections.length})`],["orders",`Orders (${orders.length})`],["messages",`Messages${unread?` (${unread})`:""}`],["founder","Founder"]];

 return <><Header/><main className="catalogue admin-page">
 <div className="catalogue-heading"><p className="eyebrow">SECURE ADMIN</p><h1>Dashboard</h1><p className="checkout-note">Signed in as {adminName}. Admin pages and every admin API require a verified admin session.</p><button className="button outline admin-signout" onClick={signOut}>Sign out</button></div>
 <div className="admin-tabs" role="tablist">{tabs.map(([id,label])=><button key={id} role="tab" aria-selected={tab===id} className={tab===id?"active":""} onClick={()=>setTab(id)}>{label}</button>)}</div>
 {message&&<p role="status" className="form-message admin-message">{message}</p>}

 {tab==="overview"&&<>
   <div className="simple-grid admin-stats">{cards.map(([label,value])=><div className="simple-card" key={label}><p>{label}</p><strong>{value}</strong></div>)}</div>
   <div className="admin-columns">
     <section><h2 className="admin-table-title">Recent orders</h2>{orders.length===0?<p className="checkout-note">No orders yet. Completed checkouts appear here with customer details.</p>:orders.slice(0,6).map(o=><div className="admin-mini-row" key={o.orderNumber}><div><strong>{o.orderNumber}</strong><p>{o.customer?.name||"Guest"} · ₹{(o.total||0).toLocaleString("en-IN")} · {o.paymentStatus}</p></div><span className="badge">{o.status}</span></div>)}</section>
     <section><h2 className="admin-table-title">Low stock</h2>{lowStock.length===0?<p className="checkout-note">All products have more than 5 units.</p>:lowStock.map(p=><div className="admin-mini-row" key={p.id}><div><strong>{p.name}</strong><p>{p.category} · {p.stock} left</p></div><button className="remove-link" onClick={()=>startEdit(p)}>Restock</button></div>)}</section>
   </div>
   <section><h2 className="admin-table-title">Customers</h2>{customers.length===0?<p className="checkout-note">Customer rows are built from real orders and registered accounts. Place a test order to see one here.</p>:<div className="admin-table">{customers.map(c=><div className="admin-row" key={c.email}><div><strong>{c.name}</strong><p>{c.email}{c.city?` · ${c.city}`:""} · {c.orders} order{c.orders===1?"":"s"} · ₹{c.totalSpent.toLocaleString("en-IN")} spent</p></div><span className="badge">{c.paidOrders} paid</span></div>)}</div>}
   </section>
 </>}

 {tab==="products"&&<>
 <section className="visual-index-admin">
   <div>
     <h2 className="admin-table-title">Visual search index</h2>
     <p className="checkout-note">Gemini embeddings power the “upload a photo” search. New or changed product photos are indexed automatically on the next search; this control lets you build or refresh the whole index now.</p>
     {visualIndex&&<p className="checkout-note"><strong>{visualIndex.indexed} of {visualIndex.total}</strong> designs indexed{visualIndex.pending?` · ${visualIndex.pending} pending`:""}{visualIndex.updatedAt?` · last built ${new Date(visualIndex.updatedAt).toLocaleString("en-IN")}`:""}.</p>}
   </div>
   <div className="admin-actions">
     {visualIndex?.configured ? <>
       <button className="button" disabled={indexBusy} onClick={()=>rebuildIndex(false)}>{indexBusy?"Working…":"Index new photos"}</button>
       <button className="button outline" disabled={indexBusy} onClick={()=>rebuildIndex(true)}>Rebuild all</button>
     </> : <p className="checkout-note">Add <code>GEMINI_API_KEY</code> to the server environment to enable AI image search.</p>}
   </div>
 </section>
 <form className="admin-form" onSubmit={saveProduct}><h2>{editing?`Edit: ${editing.name}`:"Add Product"}</h2>
 <input value={form.name} onChange={e=>setForm({...form,name:e.target.value})} placeholder="Product name *" required/>
 <input value={form.sku} onChange={e=>setForm({...form,sku:e.target.value})} placeholder="SKU (auto if blank)"/>
 <select value={form.category} onChange={e=>setForm({...form,category:e.target.value})} aria-label="Category">{taxonomy.categories.some(c=>c.name===form.category)?null:<option value={form.category}>{form.category} (not in taxonomy)</option>}{taxonomy.categories.map(c=><option key={c.name} value={c.name}>{c.name}{c.active?"":" (inactive)"}</option>)}</select>
 <select value={form.collection} onChange={e=>setForm({...form,collection:e.target.value})} aria-label="Collection">{taxonomy.collections.some(c=>c.name===form.collection)?null:<option value={form.collection}>{form.collection} (not in taxonomy)</option>}{taxonomy.collections.map(c=><option key={c.name} value={c.name}>{c.name}{c.active?"":" (inactive)"}</option>)}</select>
 <input value={form.colors} onChange={e=>setForm({...form,colors:e.target.value})} placeholder="Colours (comma separated)" aria-label="Colours"/>
 <input type="number" min={1} value={form.mrp} onChange={e=>setForm({...form,mrp:Number(e.target.value)})} placeholder="MRP ₹" aria-label="MRP"/>
 <input type="number" min={0} value={form.price} onChange={e=>setForm({...form,price:Number(e.target.value)})} placeholder="Selling price ₹" aria-label="Selling price"/>
 <input type="number" min={0} value={form.stock} onChange={e=>setForm({...form,stock:Number(e.target.value)})} placeholder="Stock" aria-label="Stock"/>
 <input value={form.material} onChange={e=>setForm({...form,material:e.target.value})} placeholder="Material" aria-label="Material"/>
 <input value={form.size} onChange={e=>setForm({...form,size:e.target.value})} placeholder="Size" aria-label="Size"/>
 <input value={form.strap} onChange={e=>setForm({...form,strap:e.target.value})} placeholder="Strap type" aria-label="Strap"/>
 <label className="check"><input type="checkbox" checked={form.bestseller} onChange={e=>setForm({...form,bestseller:e.target.checked})}/> Bestseller</label>
 <label className="check"><input type="checkbox" checked={form.newArrival} onChange={e=>setForm({...form,newArrival:e.target.checked})}/> New Arrival</label>
 <label className="span-2">Image URLs — one per line, first is the cover<textarea value={form.images} onChange={e=>setForm({...form,images:e.target.value})} rows={3} placeholder="https://…/front.jpg&#10;https://…/side.jpg" aria-label="Image URLs"/></label>
 <label className="span-2">Description<textarea value={form.description} onChange={e=>setForm({...form,description:e.target.value})} rows={3} placeholder="Materials, fit and styling notes" aria-label="Description"/></label>
 <div className="span-2 variant-editor"><h3>Colour variants</h3><p className="checkout-note">Optional. Each variant carries its own SKU, stock and photo; the product page swaps the gallery when a colour is chosen. Variant stock is what checkout enforces for that colour — keep the product stock at least as high as the sum of variants.</p>
   {variants.map((v,i)=><div className="variant-row" key={i}><input value={v.colour} onChange={e=>setVariants(variants.map((x,xi)=>xi===i?{...x,colour:e.target.value}:x))} placeholder="Colour" aria-label={`Variant ${i+1} colour`}/><input value={v.sku} onChange={e=>setVariants(variants.map((x,xi)=>xi===i?{...x,sku:e.target.value}:x))} placeholder="SKU" aria-label={`Variant ${i+1} SKU`}/><input type="number" min={0} value={v.stock} onChange={e=>setVariants(variants.map((x,xi)=>xi===i?{...x,stock:Number(e.target.value)}:x))} placeholder="Stock" aria-label={`Variant ${i+1} stock`}/><input value={v.image||""} onChange={e=>setVariants(variants.map((x,xi)=>xi===i?{...x,image:e.target.value}:x))} placeholder="Image URL" aria-label={`Variant ${i+1} image`}/><button type="button" className="remove-link" onClick={()=>setVariants(variants.filter((_,xi)=>xi!==i))}>Remove</button></div>)}
   <button type="button" className="button" onClick={()=>setVariants([...variants,{colour:form.colors.split(",")[variants.length]?.trim()||"",sku:"",stock:form.stock}])}>+ Add variant</button>
 </div>
 <button className="button dark-button">{editing?"Save changes":"Add Product"}</button>
 {editing&&<button type="button" className="button outline" onClick={()=>{resetForm();setMessage("Editing cancelled.");}}>Cancel edit</button>}
 </form>

 <h2 className="admin-table-title">Catalogue ({products.length} products)</h2>
 <div className="admin-table">{products.map(p=><div className="admin-row" key={p.id}><img src={p.image} alt=""/><div><strong>{p.name}</strong><p>{p.category} · {p.collections?.join(", ")||p.collection} · Stock {p.stock} · ₹{p.price.toLocaleString("en-IN")} ({p.mrp>p.price?Math.round((p.mrp-p.price)/p.mrp*100):0}% OFF) · {p.images?.length||1} image{(p.images?.length||1)===1?"":"s"}{p.variants?.length?` · ${p.variants.length} variant${p.variants.length===1?"":"s"}`:""}</p></div><div className="admin-actions"><button className="button" onClick={()=>startEdit(p)}>Edit</button><button className="remove-link" onClick={()=>removeProduct(p.id)}>Delete</button></div></div>)}</div>
 </>}

 {tab==="categories"&&<>
   <p className="checkout-note">Categories and collections drive navigation, filters, counts and product assignment. Deactivating hides them from the storefront without deleting products.</p>
   <div className="admin-columns">
     {(["category","collection"] as const).map(kind=>{
       const items=kind==="category"?taxonomy.categories:taxonomy.collections;
       const value=kind==="category"?newCategory:newCollection;
       const setValue=kind==="category"?setNewCategory:setNewCollection;
       return <section key={kind}><h2 className="admin-table-title">{kind==="category"?"Bag categories":"Collections"}</h2>
         <form className="taxonomy-add" onSubmit={e=>{e.preventDefault();addTaxonomy(kind,value);}}><input value={value} onChange={e=>setValue(e.target.value)} placeholder={kind==="category"?"New category name":"New collection name"} aria-label={`New ${kind} name`}/><button className="button dark-button" disabled={!value.trim()}>Add</button></form>
         <div className="admin-table">{items.map(item=><div className="admin-taxonomy-row" key={item.name}>
           <input defaultValue={item.name} onBlur={e=>{const v=e.target.value.trim();if(v&&v!==item.name) updateTaxonomy(kind,item.name,{newName:v});else e.target.value=item.name;}} aria-label={`Rename ${item.name}`}/>
           <span className="badge">{item.count ?? products.filter(p=>kind==="category"?p.category===item.name:(p.collections?.includes(item.name)||p.collection===item.name)).length} products</span>
           <button className={item.active?"toggle on":"toggle"} onClick={()=>updateTaxonomy(kind,item.name,{active:!item.active})}>{item.active?"Active":"Inactive"}</button>
           <button className="remove-link" onClick={()=>deleteTaxonomy(kind,item.name)}>Delete</button>
         </div>)}</div>
       </section>;
     })}
   </div>
 </>}

 {tab==="orders"&&<>
   {orders.length===0?<div className="empty-state"><h2>No orders yet</h2><p>Orders appear after a checkout attempt, with payment status and totals verified on the server.</p><button className="button" onClick={()=>loadData()}>Refresh orders</button></div>:
   <div className="admin-table">{orders.map(o=><div className="admin-order-row" key={o.orderNumber}>
     <div><strong>{o.orderNumber}</strong><p>{o.customer?.name||"Guest"} · {o.customer?.email} · {o.customer?.city}</p><p>{o.items?.map(i=>`${i.name} ×${i.quantity}`).join(", ")}</p><p>₹{(o.total||0).toLocaleString("en-IN")} · {o.createdAt?new Date(o.createdAt).toLocaleString("en-IN"):""}</p></div>
     <div className="admin-order-meta"><span className={o.paymentStatus==="PAID"?"badge paid":"badge"}>{o.paymentStatus}</span><select value={o.status} onChange={e=>updateOrderStatus(o.orderNumber,e.target.value)} aria-label={`Status for ${o.orderNumber}`}>{STATUSES.map(s=><option key={s}>{s}</option>)}</select></div>
   </div>)}</div>}
 </>}

 {tab==="messages"&&<>
   <div className="admin-columns"><p className="checkout-note">Customer enquiries submitted from the contact form. Marking read/closed is stored server-side.</p><button className="button" onClick={()=>loadData()}>Refresh messages</button></div>
   {messages.length===0?<div className="empty-state"><h2>No messages yet</h2><p>Submissions from the contact form will appear here.</p></div>:
   <div className="admin-table">{messages.map(m=><article className="admin-message-row" key={m.id}><div><strong>{m.subject}</strong> <span className={m.status==="NEW"?"badge paid":"badge"}>{m.status}</span><p>{m.name} · <a href={`mailto:${m.email}`}>{m.email}</a>{m.phone?` · ${m.phone}`:""}</p><p>{m.message}</p><p className="checkout-note">{m.id} · {new Date(m.createdAt).toLocaleString("en-IN")}</p></div><div className="admin-actions"><button className="button" onClick={()=>markMessage(m.id,"READ")}>Mark read</button><button className="button outline" onClick={()=>markMessage(m.id,"CLOSED")}>Close</button></div></article>)}</div>}
 </>}

 {tab==="founder"&&<form className="admin-form" onSubmit={saveFounder}>
   <h2>Founder section</h2>
   <input value={founderForm.name} onChange={e=>setFounderForm({...founderForm,name:e.target.value})} placeholder="Founder name" aria-label="Founder name"/>
   <input value={founderForm.designation} onChange={e=>setFounderForm({...founderForm,designation:e.target.value})} placeholder="Designation" aria-label="Designation"/>
   <input value={founderForm.image} onChange={e=>setFounderForm({...founderForm,image:e.target.value})} placeholder="Founder photo URL" aria-label="Founder photo URL"/>
   <label className="span-2">Quote<textarea value={founderForm.quote} onChange={e=>setFounderForm({...founderForm,quote:e.target.value})} rows={3} aria-label="Founder quote"/></label>
   <button className="button dark-button">Save founder details</button>
 </form>}
 </main><Footer/></>;
}
