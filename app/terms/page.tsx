import { redirect } from "next/navigation";

// Legacy short URL kept so old links and bookmarks keep working.
export default function Terms() {
  redirect("/terms-and-conditions");
}
