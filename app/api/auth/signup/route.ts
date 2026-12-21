import { NextResponse } from "next/server";
import { z } from "zod";
import { createSession, createUser, passwordProblem, sessionCookieOptions } from "@/lib/auth";
import { clientIp, rateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";

const schema = z.object({
  name: z.string().trim().min(2, "Enter your full name.").max(80),
  email: z.string().trim().email("Enter a valid email address.").max(160),
  password: z.string().min(1).max(200),
});

export async function POST(request: Request) {
  const ip = clientIp(request);
  const limit = rateLimit(`signup:${ip}`, 10, 60 * 60_000);
  if (!limit.allowed) return NextResponse.json({ error: "Too many sign-up attempts. Please try again later." }, { status: 429 });

  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Check your details." }, { status: 400 });
  }
  const passwordIssue = passwordProblem(parsed.data.password);
  if (passwordIssue) return NextResponse.json({ error: passwordIssue }, { status: 400 });

  // Role is fixed on the server: signing up can only ever create a customer.
  const result = await createUser({ name: parsed.data.name, email: parsed.data.email, password: parsed.data.password, role: "CUSTOMER" });
  if (!result.user) return NextResponse.json({ error: result.error }, { status: result.status || 400 });

  const { token, maxAge } = await createSession({ id: result.user.id, role: result.user.role });
  const response = NextResponse.json({ user: result.user, redirect: "/account" }, { status: 201 });
  response.cookies.set({ ...sessionCookieOptions(maxAge), value: token });
  return response;
}
