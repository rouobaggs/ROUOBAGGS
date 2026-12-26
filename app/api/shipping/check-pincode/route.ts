import { NextResponse } from "next/server";
import { z } from "zod";
import { checkPincode } from "@/lib/shiprocket";
import { clientIp, rateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Delivery estimate for a pincode. Uses live Shiprocket serviceability when
// credentials are configured; otherwise returns a clearly flagged demo estimate.
// Works with `{ pincode, weightKg? }` or `GET ?pincode=`.

const schema = z.object({
  pincode: z.preprocess(value => String(value ?? "").trim(), z.string().regex(/^[1-9]\d{5}$/, "Enter a valid 6-digit Indian pincode.")),
  weightKg: z.coerce.number().min(0.1).max(20).optional(),
});

async function respond(pincode: string, weightKg: number | undefined, request: Request) {
  const limit = rateLimit(`pincode:${clientIp(request)}`, 30, 60_000);
  if (!limit.allowed) {
    return NextResponse.json({ error: "Too many pincode checks. Please wait a moment." }, { status: 429, headers: { "Retry-After": String(limit.retryAfter) } });
  }
  const parsed = schema.safeParse({ pincode, weightKg });
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Enter a valid 6-digit Indian pincode." }, { status: 400 });
  }
  const result = await checkPincode(parsed.data.pincode, parsed.data.weightKg);
  return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  return respond(url.searchParams.get("pincode") || "", url.searchParams.get("weightKg") ? Number(url.searchParams.get("weightKg")) : undefined, request);
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));
  return respond(body?.pincode, body?.weightKg, request);
}
