import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { getCatalogue } from "@/lib/server-data";
import { indexProducts, visualIndexStatus } from "@/lib/visual-index";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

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
    concurrency: 3,
  });

  if (!report.configured) {
    return NextResponse.json(
      { ...report, error: "Add GEMINI_API_KEY to the server environment before building the visual index." },
      { status: 503 },
    );
  }

  // A rejected key or a project without billing makes every photo fail, so it is
  // an error, not a successful rebuild that happened to embed nothing.
  if (report.fatal) {
    return NextResponse.json(
      { ...report, error: report.failed[0]?.error || "Gemini rejected the server's API key or project." },
      { status: report.fatal === "billing" ? 402 : 503 },
    );
  }

  return NextResponse.json(report);
}
