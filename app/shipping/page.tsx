import { redirect } from "next/navigation";

// Legacy short URL kept so old links and bookmarks keep working.
export default function Shipping() {
  redirect("/shipping-policy");
}
