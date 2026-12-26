import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { getCatalogue } from "@/lib/server-data";
import { indexProducts, visualIndexStatus } from "@/lib/visual-index";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// The visual index is built locally (see lib/embeddings.ts), so it is always
// available: no API key is needed to read its status or rebuild it.
export async function GET() {
  const products = await getCatalogue();
  return NextResponse.json(await visualIndexStatus(products));
}

export async function POST(request: Request) {
  if (!(await requireAdmin())) {
    return NextResponse.json({ error: "Admin authorization required" }, { status: 401 });
  }

  const body = await request.json().catch(() => ({}));
  const products = await getCatalogue();
  const report = await indexProducts(products, {
    max: Math.min(Math.max(Number(body.max) || 100, 1), 200),
    force: Boolean(body.force),
    concurrency: 2,
  });
  return NextResponse.json(report);
}
