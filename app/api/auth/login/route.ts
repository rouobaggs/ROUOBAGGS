import { NextResponse } from "next/server";
import { createHash, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { createSession, findUserByEmail, normalizeEmail, publicUser, sessionCookieOptions, verifyPassword } from "@/lib/auth";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { logLogin } from "@/lib/admin/store";

export const runtime = "nodejs";

const schema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1).max(200),
  portal: z.enum(["customer", "admin"]).default("customer"),
  // Only read for the staff portal; see ADMIN_ACCESS_CODE below.
  accessCode: z.string().max(200).optional(),
});

const INVALID = "That email and password don't match our records.";

// Compare two secrets without leaking their length or contents through timing.
const sameSecret = (given: string, expected: string) => {
  const a = createHash("sha256").update(given, "utf8").digest();
  const b = createHash("sha256").update(expected, "utf8").digest();
  return timingSafeEqual(a, b);
};

export async function POST(request: Request) {
  const ip = clientIp(request);
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Enter your email address and password." }, { status: 400 });

  const email = normalizeEmail(parsed.data.email);
  const limit = rateLimit(`login:${ip}:${email}`, 5, 15 * 60_000);
  if (!limit.allowed) {
    return NextResponse.json({ error: `Too many attempts. Try again in ${Math.ceil(limit.retryAfter / 60)} minutes.` }, { status: 429, headers: { "Retry-After": String(limit.retryAfter) } });
  }

  // Staff portal: in addition to email and password, the request must carry the
  // shared staff access code from ADMIN_ACCESS_CODE. Checked before the user
  // lookup so a wrong code cannot be used to probe which emails exist.
  // Fail closed: without the variable configured, staff sign-in is unavailable.
  if (parsed.data.portal === "admin") {
    const expected = (process.env.ADMIN_ACCESS_CODE || "").trim();
    if (!expected) {
      return NextResponse.json(
        { error: "Staff sign-in is locked on this server. An administrator needs to set ADMIN_ACCESS_CODE before staff can sign in." },
        { status: 503 },
      );
    }
    const given = (parsed.data.accessCode || "").trim();
    if (!given || !sameSecret(given, expected)) {
      await logLogin({ email, role: "UNKNOWN", ok: false, ip });
      return NextResponse.json({ error: INVALID }, { status: 401 });
    }
  }

  const user = await findUserByEmail(email);
  const valid = user ? await verifyPassword(parsed.data.password, user) : false;
  const roleMatches = parsed.data.portal === "admin" ? user?.role === "ADMIN" : user?.role === "CUSTOMER";

  // Customers cannot sign in through the staff form and vice versa. Both cases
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
