import { NextResponse } from "next/server";
import { z } from "zod";
import {
  createUser,
  currentSessionToken,
  findUserById,
  listUsers,
  passwordProblem,
  requireAdmin,
  requirePermission,
  revokeUserSessions,
  setUserPassword,
  updateUser,
  verifyPassword,
} from "@/lib/auth";
import { logActivity, readActivity, readLogins } from "@/lib/admin/store";
import { ROLE_LABELS, ROLE_PERMISSIONS, roleOf } from "@/lib/admin/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const adminRow = (user: Awaited<ReturnType<typeof listUsers>>[number]) => ({
  id: user.id,
  name: user.name,
  email: user.email,
  adminRole: roleOf(user.adminRole),
  blocked: Boolean(user.blocked),
  createdAt: user.createdAt,
});

export async function GET() {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Admin authorization required" }, { status: 401 });

  const users = await listUsers();
  const me = users.find(user => user.id === admin.id);
  const canManage = Boolean(await requirePermission("settings"));

  const failedRecently = (await readLogins()).filter(
    entry => !entry.ok && Date.now() - new Date(entry.at).getTime() < 24 * 60 * 60 * 1000,
  ).length;

  return NextResponse.json({
    profile: {
      id: admin.id,
      name: admin.name,
      email: admin.email,
      adminRole: roleOf(admin.adminRole),
      blocked: Boolean(admin.blocked),
      createdAt: me?.createdAt || "",
    },
    canManage,
    roles: ROLE_PERMISSIONS,
    roleLabels: ROLE_LABELS,
    failedLogins24h: failedRecently,
    // Team and audit data is only returned to an account whose role includes
    // settings; a manager or support admin still sees their own profile.
    team: canManage
      ? users
          .filter(user => user.role === "ADMIN")
          .map(adminRow)
          .sort((a, b) => Number(a.blocked) - Number(b.blocked) || a.name.localeCompare(b.name))
      : null,
    logins: canManage ? (await readLogins()).slice(0, 200) : null,
    activity: canManage ? (await readActivity()).slice(0, 100) : null,
    totals: canManage
      ? {
          admins: users.filter(user => user.role === "ADMIN").length,
          active: users.filter(user => user.role === "ADMIN" && !user.blocked).length,
          blocked: users.filter(user => user.role === "ADMIN" && user.blocked).length,
        }
      : null,
  });
}

const nameSchema = z.object({
  name: z.string().trim().min(2, "Enter a name with at least 2 characters.").max(80, "Keep the name under 80 characters."),
});

export async function PATCH(request: Request) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Admin authorization required" }, { status: 401 });

  const parsed = nameSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Check the name." }, { status: 400 });
  }

  const result = await updateUser(admin.email, { name: parsed.data.name });
  if (!result.user) return NextResponse.json({ error: result.error || "Profile could not be saved." }, { status: result.status || 400 });

  await logActivity(admin.email, "Updated profile name", parsed.data.name);
  return NextResponse.json({ profile: result.user });
}

const bodySchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("change_password"),
    currentPassword: z.string().min(1, "Enter your current password."),
    newPassword: z.string().min(1, "Enter a new password."),
  }),
  z.object({ action: z.literal("revoke_sessions") }),
  z.object({
    action: z.literal("create_admin"),
    name: z.string().trim().min(2, "Enter a name with at least 2 characters.").max(80),
    email: z.string().trim().email("Enter a valid email address.").max(200),
    password: z.string().min(1, "Enter a password."),
    adminRole: z.enum(["OWNER", "MANAGER", "SUPPORT"]),
  }),
  z.object({
    action: z.literal("set_role"),
    email: z.string().trim().email().max(200),
    adminRole: z.enum(["OWNER", "MANAGER", "SUPPORT"]),
  }),
  z.object({
    action: z.literal("set_blocked"),
    email: z.string().trim().email().max(200),
    blocked: z.boolean(),
  }),
  z.object({
    action: z.literal("reset_password"),
    email: z.string().trim().email().max(200),
    password: z.string().min(1, "Enter a password."),
  }),
]);

export async function POST(request: Request) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Admin authorization required" }, { status: 401 });

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid request." }, { status: 400 });
  }
  const body = parsed.data;

  if (body.action === "change_password") {
    const me = await findUserById(admin.id);
    if (!me) return NextResponse.json({ error: "Your account could not be loaded." }, { status: 404 });
    const correct = await verifyPassword(body.currentPassword, me);
    if (!correct) return NextResponse.json({ error: "Your current password is not correct." }, { status: 400 });
    const problem = passwordProblem(body.newPassword);
    if (problem) return NextResponse.json({ error: problem }, { status: 400 });
    if (body.currentPassword === body.newPassword) {
      return NextResponse.json({ error: "Choose a new password that differs from the current one." }, { status: 400 });
    }

    await setUserPassword(admin.email, body.newPassword);
    // Every other device is signed out; this browser stays signed in.
    const removed = await revokeUserSessions(admin.id, await currentSessionToken());
    await logActivity(admin.email, "Changed password", `${removed} other session${removed === 1 ? "" : "s"} signed out`);
    return NextResponse.json({
      success: true,
      message: `Password updated. ${removed ? `${removed} other session${removed === 1 ? " was" : "s were"} signed out.` : "No other devices were signed in."}`,
    });
  }

  if (body.action === "revoke_sessions") {
    const removed = await revokeUserSessions(admin.id, await currentSessionToken());
    await logActivity(admin.email, "Signed out other sessions", `${removed} session${removed === 1 ? "" : "s"}`);
    return NextResponse.json({
      success: true,
      message: removed
        ? `${removed} other session${removed === 1 ? " was" : "s were"} signed out.`
        : "There were no other signed-in sessions.",
    });
  }

  // Everything below changes another account, so it needs the settings permission.
  if (!(await requirePermission("settings"))) {
    return NextResponse.json({ error: "Your role cannot manage the admin team." }, { status: 403 });
  }

  if (body.action === "create_admin") {
    const problem = passwordProblem(body.password);
    if (problem) return NextResponse.json({ error: problem }, { status: 400 });
    const created = await createUser({
      name: body.name,
      email: body.email,
      password: body.password,
      role: "ADMIN",
      adminRole: body.adminRole,
    });
    if (!created.user) return NextResponse.json({ error: created.error || "Could not create the account." }, { status: created.status || 400 });
    await logActivity(admin.email, "Created admin account", `${created.user.email} · ${ROLE_LABELS[body.adminRole]}`);
    return NextResponse.json({ user: created.user, message: `${created.user.email} can now sign in as ${ROLE_LABELS[body.adminRole]}.` });
  }

  if (body.action === "set_role") {
    if (body.email === admin.email) {
      return NextResponse.json({ error: "Ask another owner to change your own role." }, { status: 409 });
    }
    const target = (await listUsers()).find(user => user.email === body.email && user.role === "ADMIN");
    if (!target) return NextResponse.json({ error: "That admin account was not found." }, { status: 404 });
    const result = await updateUser(body.email, { adminRole: body.adminRole });
    if (!result.user) return NextResponse.json({ error: result.error || "Role could not be changed." }, { status: result.status || 400 });
    await logActivity(admin.email, "Changed admin role", `${body.email} → ${ROLE_LABELS[body.adminRole]}`);
    return NextResponse.json({ user: result.user, message: `${body.email} is now ${ROLE_LABELS[body.adminRole]}.` });
  }

  if (body.action === "set_blocked") {
    if (body.blocked && body.email === admin.email) {
      return NextResponse.json({ error: "You cannot block your own account." }, { status: 409 });
    }
    const target = (await listUsers()).find(user => user.email === body.email && user.role === "ADMIN");
    if (!target) return NextResponse.json({ error: "That admin account was not found." }, { status: 404 });

    const result = await updateUser(body.email, { blocked: body.blocked });
    if (!result.user) return NextResponse.json({ error: result.error || "Account could not be updated." }, { status: result.status || 400 });

    // A blocked account must not keep a live cookie, or its open tab would carry on.
    if (body.blocked) await revokeUserSessions(target.id);
    await logActivity(admin.email, body.blocked ? "Blocked admin" : "Unblocked admin", body.email);
    return NextResponse.json({
      user: result.user,
      message: body.blocked
        ? `${body.email} is blocked and signed out everywhere.`
        : `${body.email} can sign in again.`,
    });
  }

  // reset_password
  const target = (await listUsers()).find(user => user.email === body.email && user.role === "ADMIN");
  if (!target) return NextResponse.json({ error: "That admin account was not found." }, { status: 404 });
  const problem = passwordProblem(body.password);
  if (problem) return NextResponse.json({ error: problem }, { status: 400 });

  await setUserPassword(body.email, body.password);
  const removed = await revokeUserSessions(target.id);
  await logActivity(admin.email, "Reset admin password", `${body.email} · ${removed} session${removed === 1 ? "" : "s"} revoked`);
  return NextResponse.json({
    success: true,
    message: `Password reset for ${body.email}. ${removed ? `They were signed out of ${removed} session${removed === 1 ? "" : "s"}.` : "Share the new password with them securely."}`,
  });
}
