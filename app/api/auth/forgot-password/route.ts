import { NextResponse } from "next/server";
import { z } from "zod";
import { findUserByEmail, normalizeEmail } from "@/lib/auth";
import { readJson, withLock, writeJson } from "@/lib/server-store";
import { clientIp, rateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";

const schema = z.object({ email: z.string().trim().email("Enter the email address on your account.").max(160) });

type ContactMessage = {
  id: string;
  name: string;
  email: string;
  phone?: string;
  subject: string;
  message: string;
  status: "NEW" | "READ" | "CLOSED";
  createdAt: string;
};

// Password-reset email delivery needs an email provider (not configured yet).
// Until then the request is recorded in the admin inbox and the customer is
// told a human will follow up — no fake "email sent" claim.
export async function POST(request: Request) {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message || "Enter a valid email address." }, { status: 400 });

  const email = normalizeEmail(parsed.data.email);
  const limit = rateLimit(`reset:${clientIp(request)}:${email}`, 3, 30 * 60_000);
  if (!limit.allowed) return NextResponse.json({ error: "A reset request was already sent. Please try again later." }, { status: 429 });

  const user = await findUserByEmail(email);
  if (user) {
    await withLock("messages.json", async () => {
      const messages = await readJson<ContactMessage[]>("messages.json", []);
      messages.unshift({
        id: `PWD-${Date.now().toString(36).toUpperCase()}`,
        name: user.name,
        email: user.email,
        subject: "Password reset request",
        message: `Password reset requested from the sign-in page on ${new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} IST. Verify the customer's identity before setting a new password.`,
        status: "NEW",
        createdAt: new Date().toISOString(),
      });
      await writeJson("messages.json", messages);
    });
  }

  return NextResponse.json({
    success: true,
    message: "If an account exists for that email, our team has been notified and will contact you within one business day.",
  });
}
