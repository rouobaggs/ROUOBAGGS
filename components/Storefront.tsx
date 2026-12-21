"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { discount, money, type Product } from "@/lib/catalog";
import { useShopStore, activeNames, taxonomyNames, type Founder } from "@/lib/shop-store";
import { countCategory, countCollection, filterProducts, hasColour, inCategory, inCollection, toggleColour, uniqueProducts } from "@/lib/filter-products";

const Icon = ({name}:{name:string}) => <span aria-hidden="true">{{search:"⌕",heart:"♡",bag:"◯",user:"○",menu:"☰",close:"×",arrow:"→",camera:"▣",instagram:"◎"}[name] || "•"}</span>;

const COLOR_HEX: Record<string,string> = {Black:"#1c1a19",Brown:"#7a4a2b",Tan:"#c69a6d",Cream:"#f3ead9",Peach:"#f6c6a5",Blush:"#e8b4a0",Rose:"#d98a94",Red:"#a42833",Gold:"#c9a227",Ivory:"#f7f2e7",Pink:"#f2a7bb",Chestnut:"#6b3222",Espresso:"#3a241c",Ruby:"#7d1620",Sand:"#d8c3a5"};
export const colorHex = (c:string)=>COLOR_HEX[c] || "#b97767";

export function Header() {
  const [open,setOpen] = useState(false);
  const [catsOpen,setCatsOpen] = useState(false);
  const { cart,wishlist,products,taxonomy,settings } = useShopStore();
  const cartCount = cart.reduce((sum,item)=>sum+item.quantity,0);
  const close=()=>{setOpen(false);setCatsOpen(false);};
  const cols = activeNames(taxonomy.collections);
  const cats = activeNames(taxonomy.categories);
  const countFor=(c:string)=>countCategory(products,c);
  const shopAllCount=uniqueProducts(products).length;
  return <><div className="announcement">{settings.announcement}</div><header className="header">
    <button className="icon-button mobile-menu" aria-label="Open menu" onClick={()=>setOpen(true)}><Icon name="menu" /></button><Link href="/" className="brand">ROUO</Link>
    <nav className={open?"nav open":"nav"} aria-label="Main navigation"><button className="nav-close" onClick={close} aria-label="Close menu"><Icon name="close" /></button><Link href="/" onClick={close}>Home</Link><Link href="/shop" onClick={close}>Shop All ({shopAllCount} Designs)</Link>
      <div className={catsOpen?"nav-dropdown open":"nav-dropdown"}>
        <button type="button" className="nav-drop-btn" aria-expanded={catsOpen} aria-haspopup="true" onClick={()=>setCatsOpen(!catsOpen)}>Categories <span aria-hidden="true">{catsOpen?"▴":"▾"}</span></button>
        <div className="nav-panel">{cats.map(c=><Link key={c} href={`/shop?category=${encodeURIComponent(c)}`} onClick={close}>{c} <small>({countFor(c)})</small></Link>)}</div>      </div>
      {cols.map(c=><Link key={c} href={`/shop?collection=${encodeURIComponent(c)}`} onClick={close}>{c}</Link>)}<Link href="/shop?new=true" onClick={close}>New Arrivals</Link><Link href="/shop?sale=true" onClick={close}>Sale</Link>
    </nav>
    <div className="header-actions"><Link href="/search" className="header-action" aria-label="Search"><Icon name="search" /><span>Search</span></Link><Link href="/wishlist" className="header-action" aria-label="Wishlist"><Icon name="heart" /><span>Wishlist</span>{wishlist.length>0&&<b>{wishlist.length}</b>}</Link><Link href="/account" className="header-action" aria-label="Account"><Icon name="user" /><span>Account</span></Link><Link href="/cart" className="header-action cart-link" aria-label="Cart"><Icon name="bag" /><span>Cart</span><b>{cartCount}</b></Link></div>
  </header></>;
}

export function Footer() { const { settings } = useShopStore(); return <footer><div className="footer-main"><div><Link href="/" className="brand footer-brand">ROUO</Link><p>{settings.footer.tagline}</p></div><div><h4>Discover</h4><Link href="/about">About ROUO</Link><Link href="/shop">Shop All</Link><Link href="/shop?new=true">New Arrivals</Link><Link href="/tracking">Track Order</Link></div><div><h4>Customer Care</h4><Link href="/contact">Contact</Link><Link href="/shipping">Shipping Policy</Link><Link href="/shipping">Return Policy</Link><Link href="/privacy">Privacy Policy</Link><Link href="/terms">Terms & Conditions</Link><Link href="/login?portal=admin">Staff Login</Link></div><div><h4>Follow Us</h4><a href={settings.footer.instagram || "https://instagram.com"} target="_blank" rel="noreferrer"><Icon name="instagram" /> Instagram</a></div></div><div className="footer-bottom"><span>© 2026 ROUO. All rights reserved.</span><div><Link href="/privacy">Privacy</Link><Link href="/terms">Terms</Link></div></div></footer>; }

export function ProductCard({product}:{product:Product}) {
  const { wishlist,toggleWishlist,addToCart } = useShopStore();
  const saved = wishlist.includes(product.id);
  const out = product.stock<=0;
  return <article className="product-card"><div className="product-image"><Link href={`/product/${product.slug}`}><img src={product.image} alt={product.name}/></Link>{product.newArrival&&<span className="tag">NEW</span>}{product.bestseller&&<span className="tag tag-best">BESTSELLER</span>}{discount(product)>0&&<span className="tag sale-tag">{discount(product)}% OFF</span>}<button type="button" className={saved?"heart active":"heart"} aria-label={saved?"Remove from wishlist":"Add to wishlist"} onClick={(event)=>{event.preventDefault();toggleWishlist(product.id)}}><Icon name="heart" /></button></div><div className="product-info"><p className="product-category">{product.category} · {product.collection}</p><Link href={`/product/${product.slug}`}><h3>{product.name}</h3></Link>{typeof product.rating==="number"&&<p className="rating">★ {product.rating} <span>({product.ratingCount ?? 0})</span></p>}<div className="price"><strong>{money(product.price)}</strong>{product.mrp>product.price&&<s>{money(product.mrp)}</s>}</div><div className="swatches">{product.colors.slice(0,6).map(c=><span key={c} title={c} style={{background:colorHex(c)}}/>)}</div><button type="button" className="card-add" disabled={out} onClick={()=>addToCart(product.id,product.colors[0]||"")}>{out?"Sold Out":"Add to Cart"}</button></div></article>;
}

export function FounderSection({founder}:{founder:Founder}) {
  return <section className="section founder"><div className="founder-image"><img src={founder.image} alt={founder.name||"Founder"}/></div><div className="founder-copy"><p className="eyebrow">FOUNDER&apos;S NOTE</p><h2>Designed with intention,<br/><em>worn with confidence.</em></h2><blockquote>“{founder.quote}”</blockquote><p>— {founder.name || "Founder Name"}, {founder.designation || "Founder"}</p></div></section>;
}

export function HomePage(){
  const { products, founder, taxonomy, settings } = useShopStore();
  const cats = useMemo(()=>taxonomyNames(taxonomy.categories, products.map(p=>p.category)),[products,taxonomy]);
  const cols = useMemo(()=>taxonomyNames(taxonomy.collections, products.map(p=>p.collection)),[products,taxonomy]);
  const countFor=(c:string)=>countCategory(products,c);
  const featured=settings.featured||[];
  const baseEdit=[...products.filter(p=>p.newArrival),...products.filter(p=>p.bestseller&&!p.newArrival)];
  const newAndBest=[...featured.flatMap(id=>products.filter(p=>p.id===id)),...baseEdit.filter(p=>!featured.includes(p.id))].slice(0,4);
  const fromPrice=(col:string)=>{const list=products.filter(p=>inCollection(p,col));return list.length?Math.min(...list.map(p=>p.price)):0;};
  const coverFor=(col:string)=>products.find(p=>inCollection(p,col))?.image;
  // A category or collection tile prefers its own uploaded image and only falls
  // back to a product photo when no image has been set.
  const catImage=(name:string)=>taxonomy.categories.find(c=>c.name===name)?.image||products.find(p=>inCategory(p,name))?.image;
  const colImage=(name:string)=>taxonomy.collections.find(c=>c.name===name)?.image||coverFor(name);
  const heroImg=products.find(p=>p.bestseller)?.image || products[0]?.image;
  const banner=settings.banners.find(entry=>entry.active) || settings.banners[0];
  const heroTitle=(banner?.title || "Carry your style.").replace(/[.\s]+$/,"");
  const heroWords=heroTitle.split(" ");
  const heroLast=heroWords.pop() || "style.";
  const heroFirst=heroWords.join(" ");
  const [newsletterMsg,setNewsletterMsg]=useState("");
  return <><section className="hero"><div className="hero-copy"><p className="eyebrow">THE NEW COLLECTION</p><h1>{heroFirst&&<>{heroFirst}<br/></>}<em>{heroLast}</em></h1><p>{banner?.subtitle || "Modern silhouettes, thoughtfully crafted for every beautiful chapter."}</p><Link href={banner?.href || "/shop"} className="button">Explore the collection <Icon name="arrow" /></Link></div><div className="hero-image">{(banner?.image || heroImg)&&<img src={banner?.image || heroImg} alt={banner?.title || "ROUO handbag"}/>}<span>01 / 03</span></div></section>
<section className="section shop-by"><div className="section-heading row"><div><p className="eyebrow">FIND YOUR SIGNATURE</p><h2>Shop by category</h2><p className="section-sub">{uniqueProducts(products).length} designs across {cats.length} categories</p></div><Link href="/shop">View all bags <Icon name="arrow" /></Link></div><div className="category-grid">{cats.map((cat)=>{const img=catImage(cat);return <Link href={`/shop?category=${encodeURIComponent(cat)}`} key={cat} className={`category-card${img?"":" category-card-empty"}`}>{img?<img src={img} alt={cat}/>:<span className="category-placeholder">ROUO</span>}<span>{cat} <small>({countFor(cat)})</small><Icon name="arrow" /></span></Link>;})}</div></section>
<section className="section"><div className="section-heading row"><div><p className="eyebrow">JUST ARRIVED</p><h2>New favourites</h2></div><Link href="/shop?new=true">View all <Icon name="arrow" /></Link></div><div className="product-grid">{newAndBest.map(p=><ProductCard key={p.id} product={p}/>)}</div></section>
<section className="visual-search"><div><Icon name="camera" /><p className="eyebrow">IMAGE SEARCH</p><h2>Found a bag you love?</h2><p>Upload a photo and discover similar ROUO designs.</p></div><Link href="/search" className="button outline">Search with a photo <Icon name="camera" /></Link></section>
<section className="collections">{cols.map((col)=>{const img=colImage(col);const from=fromPrice(col);return <Link href={`/shop?collection=${encodeURIComponent(col)}`} key={col} className="collection-card">{img?<img src={img} alt={`${col} collection`}/>:<span className="category-placeholder">ROUO</span>}<div><p>FROM {from?money(from):"—"}</p><h2>{col} Collection</h2><span>Discover <Icon name="arrow" /></span></div></Link>;})}</section>
<FounderSection founder={founder} />
<section className="newsletter"><p className="eyebrow">THE ROUO LETTER</p><h2>Join our inner circle</h2><p>Early access, styling notes and private previews.</p><form onSubmit={e=>{e.preventDefault();setNewsletterMsg("Welcome to the inner circle — please check your inbox to confirm.");}}><input type="email" required aria-label="Email address" placeholder="Email address"/><button aria-label="Subscribe"><Icon name="arrow" /></button></form>{newsletterMsg&&<p role="status">{newsletterMsg}</p>}</section></>;
}

const PRICE_BANDS:[string,number,number][] = [["₹0–₹1,000",0,1000],["₹1,000–₹2,500",1000,2500],["₹2,500–₹5,000",2500,5000],["₹5,000–₹10,000",5000,10000],["Above ₹10,000",10000,Number.MAX_SAFE_INTEGER]];

export function Catalogue({title,subtitle,initialCategory,initialCollection,initialNew,initialSale,initialColour}:{title:string;subtitle?:string;initialCategory?:string;initialCollection?:string;initialNew?:boolean;initialSale?:boolean;initialColour?:string}){
 const { products, taxonomy } = useShopStore();
 const [category,setCategory] = useState(initialCategory || "");
 const [collection,setCollection] = useState(initialCollection || "");
 const [colour,setColour] = useState(initialColour || "");
 const [minPrice,setMinPrice] = useState(0);
 const [maxPrice,setMaxPrice] = useState(15000);
 const [availability,setAvailability] = useState("");
 const [material,setMaterial] = useState("");
 const [size,setSize] = useState("");
 const [minDiscount,setMinDiscount] = useState(0);
 const [onlyNew,setOnlyNew] = useState(!!initialNew);
 const [onlyBest,setOnlyBest] = useState(false);
 const [sort,setSort] = useState("newest");
 const [showFilters,setShowFilters] = useState(false);
 // Shop links are server-rendered and /shop remounts this component with a key
 // built from the URL filters, so the initial props are authoritative and no
 // state-syncing effect is needed.
 const created = (p:Product)=>p.createdAt?new Date(p.createdAt).getTime():(p.id*1000);
 let items = filterProducts(products, { category, collection, colour, minPrice, maxPrice, availability: availability as "" | "In Stock" | "Out of Stock", material, size, minDiscount, onlyNew, onlyBest, saleOnly: !!initialSale });
 items=[...items];
 if(sort==="low") items.sort((a,b)=>a.price-b.price);
 else if(sort==="high") items.sort((a,b)=>b.price-a.price);
 else if(sort==="discount") items.sort((a,b)=>discount(b)-discount(a));
 else if(sort==="bestselling") items.sort((a,b)=>(b.salesCount||0)-(a.salesCount||0));
 else if(sort==="popular") items.sort((a,b)=>((b.rating||0)*(b.ratingCount||1))-((a.rating||0)*(a.ratingCount||1)));
 else if(sort==="rating") items.sort((a,b)=>(b.rating||0)-(a.rating||0));
 else if(sort==="oldest") items.sort((a,b)=>created(a)-created(b));
 else items.sort((a,b)=>created(b)-created(a));

 const allCats=taxonomyNames(taxonomy.categories, products.map(p=>p.category));
 const allCollections=taxonomyNames(taxonomy.collections, products.flatMap(p=>p.collections?.length?p.collections:[p.collection]));
 const allColours=[...new Set(products.flatMap(p=>p.colors))].sort();
 const allMaterials=[...new Set(products.map(p=>p.material).filter(Boolean))];
 const allSizes=[...new Set(products.map(p=>p.size).filter(Boolean))];
 const activeCount=[category,collection,availability,material,size,onlyNew,onlyBest,minDiscount>0].filter(Boolean).length + (colour?1:0) + (minPrice>0||maxPrice<15000?1:0);
 const clear = () => {setCategory("");setCollection("");setColour("");setMinPrice(0);setMaxPrice(15000);setAvailability("");setMaterial("");setSize("");setMinDiscount(0);setOnlyNew(false);setOnlyBest(false);setSort("newest");};

 return <main className="catalogue"><div className="catalogue-heading"><p className="eyebrow">ROUO COLLECTION</p><h1>{title}</h1>{subtitle&&<p>{subtitle}</p>}<p className="design-count">{title} ({items.length} Designs)</p></div>
 <div className="catalogue-toolbar"><button onClick={()=>setShowFilters(!showFilters)}>{showFilters?"Hide Filters":"Filter & Refine"}{activeCount?` (${activeCount})`:""}</button><span>{items.length} Designs</span><select value={sort} onChange={e=>setSort(e.target.value)} aria-label="Sort products"><option value="newest">Newest First</option><option value="oldest">Oldest First</option><option value="bestselling">Bestselling</option><option value="popular">Most Popular</option><option value="rating">Highest Rated</option><option value="low">Price: Low to High</option><option value="high">Price: High to Low</option><option value="discount">Highest Discount</option></select></div>
 {activeCount>0&&<div className="applied-filters">{category&&<button onClick={()=>setCategory("")}>{category} ×</button>}{collection&&<button onClick={()=>setCollection("")}>{collection} ×</button>}{colour&&<button onClick={()=>setColour("")}>{colour} ×</button>}{material&&<button onClick={()=>setMaterial("")}>{material} ×</button>}{size&&<button onClick={()=>setSize("")}>{size} ×</button>}{minDiscount>0&&<button onClick={()=>setMinDiscount(0)}>{minDiscount}%+ OFF ×</button>}{onlyNew&&<button onClick={()=>setOnlyNew(false)}>New Arrivals ×</button>}{onlyBest&&<button onClick={()=>setOnlyBest(false)}>Bestsellers ×</button>}{(minPrice>0||maxPrice<15000)&&<button onClick={()=>{setMinPrice(0);setMaxPrice(15000);}}>{money(minPrice)}–{money(maxPrice)} ×</button>}<button className="clear-inline" onClick={clear}>Clear All Filters</button></div>}
 <div className={showFilters?"catalogue-layout filters-open":"catalogue-layout"}><aside className="filters">
 <h3>Category</h3>{allCats.map(c=><button className={category===c?"active":""} key={c} onClick={()=>setCategory(category===c?"":c)}>{c}<span>{countCategory(products,c)}</span></button>)}
 <h3>Collection</h3>{allCollections.map(c=><button className={collection===c?"active":""} key={c} onClick={()=>setCollection(collection===c?"":c)}>{c}<span>{countCollection(products,c)}</span></button>)}
 <h3>Colour</h3><div className="filter-colours">{allColours.map(c=><button type="button" key={c} aria-pressed={colour.toLowerCase()===c.toLowerCase()} className={colour.toLowerCase()===c.toLowerCase()?"active":""} onClick={()=>setColour(toggleColour(colour,c))}><span className="swatch" style={{background:colorHex(c)}}/>{c}<span>{uniqueProducts(products).filter(p=>hasColour(p,c)).length}</span></button>)}</div>
 <h3>Price ranges</h3><div className="filter-options">{PRICE_BANDS.map(([label,min,max])=><button key={label} className={minPrice===min&&(maxPrice===max||(max>10000&&maxPrice>=15000))?"active":""} onClick={()=>{setMinPrice(min);setMaxPrice(max>10000?15000:max);}}>{label}</button>)}</div>
 <h3>Custom price</h3><div className="price-inputs"><input type="number" min="0" value={minPrice} onChange={e=>setMinPrice(Number(e.target.value)||0)} aria-label="Minimum price"/><span>—</span><input type="number" min="0" value={maxPrice} onChange={e=>setMaxPrice(Number(e.target.value)||15000)} aria-label="Maximum price"/></div>
 <label className="range-label">Max price slider<input type="range" min="500" max="15000" step="250" value={Math.min(maxPrice,15000)} onChange={e=>setMaxPrice(Number(e.target.value))}/><span>{money(maxPrice)}+</span></label>
 <h3>Discount</h3><div className="filter-options">{[0,10,20,30,40,50].map(d=><button key={d} className={minDiscount===d?"active":""} onClick={()=>setMinDiscount(d)}>{d===0?"All discounts":`${d}% or more`}</button>)}</div>
 <h3>Material</h3><select value={material} onChange={e=>setMaterial(e.target.value)} aria-label="Material"><option value="">All materials</option>{allMaterials.map(m=><option key={m}>{m}</option>)}</select>
 <h3>Size</h3><select value={size} onChange={e=>setSize(e.target.value)} aria-label="Size"><option value="">All sizes</option>{allSizes.map(s=><option key={s}>{s}</option>)}</select>
 <h3>Availability</h3><div className="filter-options"><button className={availability=== "In Stock"?"active":""} onClick={()=>setAvailability(availability=== "In Stock"?"":"In Stock")}>In Stock</button><button className={availability=== "Out of Stock"?"active":""} onClick={()=>setAvailability(availability=== "Out of Stock"?"":"Out of Stock")}>Out of Stock</button></div>
 <h3>Tags</h3><div className="filter-options"><button className={onlyNew?"active":""} onClick={()=>setOnlyNew(!onlyNew)}>New Arrivals</button><button className={onlyBest?"active":""} onClick={()=>setOnlyBest(!onlyBest)}>Bestsellers</button></div>
 <button className="clear" onClick={clear}>Clear All Filters</button></aside>
 <div><div className="product-grid shop-grid">{items.length?items.map(p=><ProductCard key={p.id} product={p}/>):<div className="empty-state"><h2>No products match these filters</h2><p>Try removing a filter or two.</p><button className="button" onClick={clear}>Clear All Filters</button></div>}</div></div></div></main>;
}
