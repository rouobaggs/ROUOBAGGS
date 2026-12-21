import { redirect } from "next/navigation";
import AdminApp from "@/components/admin/AdminApp";
import { requireAdmin } from "@/lib/auth";
import { roleOf } from "@/lib/admin/types";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const admin = await requireAdmin();
  // The page is protected on the server, not with a client-side token.
  // A customer session is sent back to the admin login.
  if (!admin) redirect("/login?portal=admin&next=/admin");

  return (
    <AdminApp
      user={{
        name: admin.name,
        email: admin.email,
        adminRole: roleOf(admin.adminRole),
        blocked: admin.blocked,
      }}
    />
  );
}
