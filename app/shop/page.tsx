import { Header,Footer,Catalogue } from "@/components/Storefront";

export const dynamic = "force-dynamic";

export default async function Shop({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}){
 const q=await searchParams;
 const category=typeof q.category=== "string"?q.category:undefined;
 const collection=typeof q.collection=== "string"?q.collection:undefined;
 const colour=typeof q.colour==="string"?q.colour:typeof q.color==="string"?q.color:undefined;
 const isNew=q.new!==undefined, isSale=q.sale!==undefined;
 const title=collection?`${collection} Collection`:category||"Shop All";
 // Remount the catalogue when the URL's filters change. Without this, a link
 // from the header or footer would update the address bar while the previous
 // category's product list and counts stayed on screen.
 const filterKey=JSON.stringify({category,collection,colour,isNew,isSale});
 return <><Header/><Catalogue key={filterKey} title={title} subtitle="Discover handbags made for the moments you keep." initialCategory={category} initialCollection={collection} initialNew={isNew} initialSale={isSale} initialColour={colour}/><Footer/></>;
}
