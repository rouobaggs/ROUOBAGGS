import { NextResponse } from "next/server";
import { z } from "zod";
import { requirePermission } from "@/lib/auth";
import { readMessages, writeMessages, type ContactMessage } from "@/lib/admin/data";
import { logActivity } from "@/lib/admin/store";
import { withLock } from "@/lib/server-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  if (!(await requirePermission("support"))) {
    return NextResponse.json({ error: "Admin authorization required" }, { status: 401 });
  }
  const messages = await readMessages();
  return NextResponse.json({
    messages: [...messages].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
    counts: {
      all: messages.length,
      new: messages.filter(message => message.status === "NEW").length,
      read: messages.filter(message => message.status === "READ").length,
      closed: messages.filter(message => message.status === "CLOSED").length,
    },
  });
}

const patchSchema = z.object({
  id: z.string().min(1),
  action: z.enum(["read", "close", "reopen", "reply"]),
  reply: z.string().trim().max(3000).optional(),
});

export async function PATCH(request: Request) {
  const admin = await requirePermission("support");
  if (!admin) return NextResponse.json({ error: "Admin authorization required" }, { status: 401 });

  const parsed = patchSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid support update." }, { status: 400 });

  const { id, action } = parsed.data;
  if (action === "reply" && (!parsed.data.reply || parsed.data.reply.length < 2)) {
    return NextResponse.json({ error: "Write a reply before sending." }, { status: 400 });
  }

  const result = await withLock("messages.json", async () => {
    const messages = await readMessages();
    const message = messages.find(entry => entry.id === id);
    if (!message) return { error: "That message no longer exists.", status: 404 };

    const now = new Date().toISOString();
    if (action === "read") message.status = "READ";
    if (action === "close") message.status = "CLOSED";
    if (action === "reopen") message.status = "READ";
    if (action === "reply") {
      const replies = Array.isArray(message.replies) ? message.replies : [];
      replies.push({ at: now, by: admin.email, body: parsed.data.reply!.slice(0, 3000) });
      message.replies = replies;
      message.repliedAt = now;
      // Replying answers the customer but keeps the thread open until it is
      // explicitly closed, so nothing is marked done by accident.
      if (message.status === "NEW") message.status = "READ";
    }

    await writeMessages(messages);
    await logActivity(
      admin.email,
      action === "reply" ? "Replied to customer" : action === "close" ? "Closed conversation" : action === "reopen" ? "Reopened conversation" : "Read message",
      `${message.name} · ${message.subject}`,
    );
    return { message };
  });

  if ("error" in result) return NextResponse.json({ error: result.error }, { status: result.status });
  return NextResponse.json(result);
}

export type { ContactMessage };
