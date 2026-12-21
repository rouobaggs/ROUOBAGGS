import { NextResponse } from "next/server";
import { z } from "zod";
import { createSession, findUserByEmail, normalizeEmail, publicUser, sessionCookieOptions, verifyPassword } from "@/lib/auth";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { logLogin } from "@/lib/admin/store";

export const runtime = "nodejs";

const schema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1).max(200),
  portal: z.enum(["customer", "admin"]).default("customer"),
});

const INVALID = "That email and password don't match our records.";

export async function POST(request: Request) {
  const ip = clientIp(request);
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Enter your email address and password." }, { status: 400 });

  const email = normalizeEmail(parsed.data.email);
  const limit = rateLimit(`login:${ip}:${email}`, 5, 15 * 60_000);
  if (!limit.allowed) {
    return NextResponse.json({ error: `Too many attempts. Try again in ${Math.ceil(limit.retryAfter / 60)} minutes.` }, { status: 429, headers: { "Retry-After": String(limit.retryAfter) } });
  }

  const user = await findUserByEmail(email);
  const valid = user ? await verifyPassword(parsed.data.password, user) : false;
  const roleMatches = parsed.data.portal === "admin" ? user?.role === "ADMIN" : user?.role === "CUSTOMER";

  // Customers cannot sign in through the admin form and vice versa. Both cases
  // return the same message so the response cannot be used to discover roles.
  if (!user || !valid || !roleMatches) {
    await logLogin({ email, role: user?.role || "UNKNOWN", ok: false, ip });
    return NextResponse.json({ error: INVALID }, { status: 401 });
  }

  // A blocked account can only be discovered with the correct password.
  if (user.blocked) {
    await logLogin({ email, role: user.role, ok: false, ip });
    return NextResponse.json(
      { error: "This account is blocked. Please contact ROUO support if you think that is a mistake." },
      { status: 403 },
    );
  }

  const { token, maxAge } = await createSession({ id: user.id, role: user.role });
  await logLogin({ email, role: user.role, ok: true, ip });
  const response = NextResponse.json({ user: publicUser(user), redirect: user.role === "ADMIN" ? "/admin" : "/account" });
  response.cookies.set({ ...sessionCookieOptions(maxAge), value: token });
  return response;
}
