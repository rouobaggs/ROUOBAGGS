import type { Metadata } from "next";
import "./admin.css";

// The admin panel is private; keep it out of search results.
export const metadata: Metadata = {
  title: "ROUO Admin",
  robots: { index: false, follow: false },
};

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return children;
}
