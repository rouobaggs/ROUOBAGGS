import { NextResponse } from "next/server";
import { z } from "zod";
import { readFounder, writeFounder } from "@/lib/founder-server";
import { requirePermission } from "@/lib/auth";
import { logActivity } from "@/lib/admin/store";

export const runtime = "nodejs";

const founderSchema = z.object({
  name: z.string().trim().min(1).max(80),
  designation: z.string().trim().max(80).optional().default("Founder"),
  quote: z.string().trim().min(1).max(600),
  image: z.string().trim().min(1).max(500),
});

export async function GET() {
  return NextResponse.json({ founder: await readFounder() });
}

export async function PATCH(request: Request) {
  const admin = await requirePermission("content");
  if (!admin) return NextResponse.json({ error: "Admin authorization required" }, { status: 401 });
  const parsed = founderSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Add a name, quote and photo URL." }, { status: 400 });
  const founder = await writeFounder(parsed.data);
  await logActivity(admin.email, "Updated founder story", founder.name);
  return NextResponse.json({ founder });
}
