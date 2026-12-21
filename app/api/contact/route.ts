import { NextResponse } from "next/server";
import { z } from "zod";
import { readJson, writeJson } from "@/lib/server-store";
import { requireAdmin } from "@/lib/auth";

export const runtime = "nodejs";

export type ContactMessage = {
  id: string;
  name: string;
  email: string;
  phone?: string;
  subject: string;
  message: string;
  status: "NEW" | "READ" | "CLOSED";
  createdAt: string;
};

const contactSchema = z.object({
  name: z.string().trim().min(2, "Please enter your name").max(80),
  email: z.string().trim().email("Enter a valid email address").max(160),
  phone: z.string().trim().max(20).optional().default(""),
  subject: z.string().trim().min(2, "Choose a subject").max(80),
  message: z.string().trim().min(10, "Please write at least 10 characters").max(2000),
  website: z.string().max(0).optional().default(""),
});

const attempts = new Map<string, { count: number; reset: number }>();
function rateLimited(ip: string) {
  const now = Date.now();
  const entry = attempts.get(ip);
  if (!entry || now > entry.reset) {
    attempts.set(ip, { count: 1, reset: now + 10 * 60_000 });
    return false;
  }
  entry.count += 1;
  return entry.count > 5;
}

export async function POST(request: Request) {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  if (rateLimited(ip)) return NextResponse.json({ error: "Too many messages sent. Please try again in a few minutes." }, { status: 429 });

  const parsed = contactSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    const first = parsed.error.issues[0]?.message || "Please check the form and try again";
    return NextResponse.json({ error: first, fields: parsed.error.flatten().fieldErrors }, { status: 400 });
  }
  const data = parsed.data;
  if (data.website) return NextResponse.json({ error: "Submission rejected" }, { status: 400 });

  const messages = await readJson<ContactMessage[]>("messages.json", []);
  const record: ContactMessage = {
    id: `MSG-${Date.now().toString(36).toUpperCase()}`,
    name: data.name,
    email: data.email,
    phone: data.phone,
    subject: data.subject,
    message: data.message,
    status: "NEW",
    createdAt: new Date().toISOString(),
  };
  messages.unshift(record);
  await writeJson("messages.json", messages);
  return NextResponse.json({ success: true, reference: record.id, message: "Thank you — your message has reached the ROUO team. We reply within one business day." }, { status: 201 });
}

export async function GET(request: Request) {
  if (!(await requireAdmin())) return NextResponse.json({ error: "Admin authorization required" }, { status: 401 });
  const messages = await readJson<ContactMessage[]>("messages.json", []);
  return NextResponse.json({ messages });
}

const patchSchema = z.object({ id: z.string().min(1), status: z.enum(["NEW", "READ", "CLOSED"]) });

export async function PATCH(request: Request) {
  if (!(await requireAdmin())) return NextResponse.json({ error: "Admin authorization required" }, { status: 401 });
  const parsed = patchSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid update" }, { status: 400 });
  const messages = await readJson<ContactMessage[]>("messages.json", []);
  const message = messages.find(entry => entry.id === parsed.data.id);
  if (!message) return NextResponse.json({ error: "Message not found" }, { status: 404 });
  message.status = parsed.data.status;
  await writeJson("messages.json", messages);
  return NextResponse.json({ message });
}
