export type ProductVariant = { colour: string; sku: string; stock: number; image?: string };

export type Product = {
  id: number;
  name: string;
  slug: string;
  sku: string;
  category: string;
  collection: string;
  collections?: string[];
  colors: string[];
  mrp: number;
  price: number;
  stock: number;
  material: string;
  size: string;
  strap: string;
  bestseller?: boolean;
  newArrival?: boolean;
  image: string;
  images?: string[];
  variants?: ProductVariant[];
  description?: string;
  rating?: number;
  ratingCount?: number;
  salesCount?: number;
  createdAt?: string;
  available?: boolean;
  // Admin-controlled visibility. The storefront hides products where this is
  // false, while the admin catalogue still lists them so they can be restored.
  active?: boolean;
  subcategory?: string;
  sellerId?: string;
  approvalStatus?: "APPROVED" | "PENDING" | "REJECTED";
};

export const products: Product[] = [
  { id:1,name:"The Peony Mini",slug:"the-peony-mini",sku:"RO-PEO-001",category:"Handbags",collection:"Entry",colors:["Peach","Cream","Brown"],mrp:2499,price:1899,stock:18,material:"Premium Vegan Leather",size:"23 × 17 × 8 cm",strap:"Chain & top handle",bestseller:true,newArrival:true,image:"https://images.unsplash.com/photo-1584917865442-de89df76afd3?auto=format&fit=crop&w=900&q=85" },
  { id:2,name:"Blush Structured Tote",slug:"blush-structured-tote",sku:"RO-BST-002",category:"Tote Bags",collection:"Signature",colors:["Blush","Black","Tan"],mrp:4599,price:3299,stock:12,material:"Italian Faux Leather",size:"38 × 30 × 14 cm",strap:"Wide double handle",bestseller:true,image:"https://images.unsplash.com/photo-1590874103328-eac38a683ce7?auto=format&fit=crop&w=900&q=85" },
  { id:3,name:"Noir Evening Clutch",slug:"noir-evening-clutch",sku:"RO-NEC-003",category:"Clutches",collection:"Premium",colors:["Black","Gold","Red"],mrp:6999,price:5499,stock:7,material:"Satin & Vegan Leather",size:"26 × 14 × 5 cm",strap:"Detachable chain",newArrival:true,image:"https://images.unsplash.com/photo-1566150905458-1bf1fc113f0d?auto=format&fit=crop&w=900&q=85" },
  { id:4,name:"Sand Crescent Sling",slug:"sand-crescent-sling",sku:"RO-SCS-004",category:"Sling Bags",collection:"Entry",colors:["Sand","Brown","Cream"],mrp:2999,price:2199,stock:21,material:"Soft Vegan Leather",size:"24 × 18 × 7 cm",strap:"Adjustable sling",newArrival:true,image:"https://images.unsplash.com/photo-1594223274512-ad4803739b7c?auto=format&fit=crop&w=900&q=85" },
  { id:5,name:"Ivory Shoulder Muse",slug:"ivory-shoulder-muse",sku:"RO-ISM-005",category:"Shoulder Bags",collection:"Premium",colors:["Cream","Ivory","Gold"],mrp:8999,price:6999,stock:5,material:"Smooth Vegan Leather",size:"31 × 21 × 10 cm",strap:"Leather shoulder strap",bestseller:true,image:"https://images.unsplash.com/photo-1559563458-527698bf5295?auto=format&fit=crop&w=900&q=85" },
  { id:6,name:"Chestnut Everyday",slug:"chestnut-everyday",sku:"RO-CHE-006",category:"Tote Bags",collection:"Signature",colors:["Brown","Chestnut","Tan"],mrp:3999,price:2899,stock:15,material:"Textured Vegan Leather",size:"35 × 28 × 12 cm",strap:"Double top handle",bestseller:true,image:"https://images.unsplash.com/photo-1553062407-98eeb64c6a62?auto=format&fit=crop&w=900&q=85" },
  { id:7,name:"Rose City Handbag",slug:"rose-city-handbag",sku:"RO-RCH-007",category:"Handbags",collection:"Signature",colors:["Rose","Pink","Brown"],mrp:4999,price:3799,stock:9,material:"Pebbled Vegan Leather",size:"29 × 22 × 11 cm",strap:"Convertible strap",newArrival:true,image:"https://images.unsplash.com/photo-1598532163257-ae3c6b2524b6?auto=format&fit=crop&w=900&q=85" },
  { id:8,name:"Ruby Jewel Clutch",slug:"ruby-jewel-clutch",sku:"RO-RJC-008",category:"Clutches",collection:"Premium",colors:["Red","Ruby","Black"],mrp:7499,price:5999,stock:4,material:"Embossed Vegan Leather",size:"25 × 13 × 6 cm",strap:"Wrist loop",bestseller:true,image:"https://images.unsplash.com/photo-1566150905458-1bf1fc113f0d?auto=format&fit=crop&w=900&q=85" },
  { id:9,name:"Espresso Pocket Sling",slug:"espresso-pocket-sling",sku:"RO-EPS-009",category:"Sling Bags",collection:"Signature",colors:["Brown","Espresso","Black"],mrp:4299,price:3499,stock:13,material:"Grained Vegan Leather",size:"21 × 16 × 7 cm",strap:"Adjustable crossbody",image:"https://images.unsplash.com/photo-1547949003-9792a18a2601?auto=format&fit=crop&w=900&q=85" },
  { id:10,name:"Classic Tan Shoulder",slug:"classic-tan-shoulder",sku:"RO-CTS-010",category:"Shoulder Bags",collection:"Entry",colors:["Tan","Brown","Cream"],mrp:2799,price:1999,stock:20,material:"Smooth Vegan Leather",size:"27 × 19 × 9 cm",strap:"Adjustable shoulder strap",bestseller:true,image:"https://images.unsplash.com/photo-1594223274512-ad4803739b7c?auto=format&fit=crop&w=900&q=85" },
  { id:11,name:"Mocha Fold Wallet",slug:"mocha-fold-wallet",sku:"RO-MFW-011",category:"Wallets",collection:"Entry",colors:["Brown","Black","Tan"],mrp:1899,price:1299,stock:24,material:"Smooth Vegan Leather",size:"11 × 9 cm",strap:"None",newArrival:true,image:"https://images.unsplash.com/photo-1627123424574-724758594e93?auto=format&fit=crop&w=900&q=85",images:["https://images.unsplash.com/photo-1627123424574-724758594e93?auto=format&fit=crop&w=900&q=85"],description:"A compact bifold wallet with six card slots, a full-length note pocket and hand-finished edges." },
  { id:12,name:"Hazel Card Wallet",slug:"hazel-card-wallet",sku:"RO-HCW-012",category:"Wallets",collection:"Signature",colors:["Chestnut","Espresso","Black"],mrp:2499,price:1799,stock:16,material:"Textured Vegan Leather",size:"12 × 10 cm",strap:"None",bestseller:true,image:"https://images.pexels.com/photos/33277784/pexels-photo-33277784.jpeg?auto=compress&cs=tinysrgb&w=900",images:["https://images.pexels.com/photos/33277784/pexels-photo-33277784.jpeg?auto=compress&cs=tinysrgb&w=900"],description:"A slim everyday wallet in textured leather, with a fold-over flap and a dedicated card pocket." }
];

export const collections = ["Entry","Signature","Premium"];
export const categories = ["Tote Bags","Sling Bags","Handbags","Shoulder Bags","Clutches","Wallets"];
export const colors = ["Black","Brown","Tan","Cream","Peach","Blush","Rose","Red","Gold","Ivory","Pink","Chestnut","Espresso","Ruby","Sand"];

export const discount = (p: Product) => Math.round(((p.mrp - p.price) / p.mrp) * 100);
export const money = (n: number) => new Intl.NumberFormat("en-IN", { style:"currency", currency:"INR", maximumFractionDigits:0 }).format(n);
