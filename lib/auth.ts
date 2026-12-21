import { cookies } from "next/headers";
import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { readJson, withLock, writeJson } from "@/lib/server-store";
import type { AdminRole, Permission } from "@/lib/admin/types";
import { hasPermission, roleOf } from "@/lib/admin/types";

export const SESSION_COOKIE = "rouo_session";
const scryptAsync = promisify(scrypt);
const USERS = "users.json";
const SESSIONS = "sessions.json";

export type Role = "CUSTOMER" | "ADMIN";

export type PublicUser = {
  id: string;
  name: string;
  email: string;
  role: Role;
  adminRole?: AdminRole;
  blocked?: boolean;
  createdAt: string;
};

export type StoredUser = PublicUser & { salt: string; passwordHash: string };

type StoredSession = {
  token: string;
  userId: string;
  role: Role;
  createdAt: string;
  expiresAt: string;
};

export const normalizeEmail = (value: string) => value.trim().toLowerCase();

export function passwordProblem(password: string): string | null {
  if (typeof password !== "string" || password.length < 8) return "Use at least 8 characters for your password.";
  if (password.length > 200) return "That password is too long.";
  return null;
}

export async function hashPassword(password: string): Promise<{ salt: string; passwordHash: string }> {
  const salt = randomBytes(16).toString("hex");
  const derived = (await scryptAsync(password, salt, 64)) as Buffer;
  return { salt, passwordHash: derived.toString("hex") };
}

export async function verifyPassword(password: string, user: Pick<StoredUser, "salt" | "passwordHash">): Promise<boolean> {
  const derived = (await scryptAsync(password, user.salt, 64)) as Buffer;
  const expected = Buffer.from(user.passwordHash, "hex");
  return derived.length === expected.length && timingSafeEqual(derived, expected);
}

export const publicUser = (user: StoredUser): PublicUser => ({
  id: user.id,
  name: user.name,
  email: user.email,
  role: user.role,
  adminRole: user.role === "ADMIN" ? roleOf(user.adminRole) : undefined,
  blocked: Boolean(user.blocked),
  createdAt: user.createdAt,
});

export async function listUsers(): Promise<StoredUser[]> {
  return readJson<StoredUser[]>(USERS, []);
}

export async function findUserByEmail(email: string): Promise<StoredUser | undefined> {
  const target = normalizeEmail(email);
  return (await listUsers()).find(user => user.email === target);
}

export async function findUserById(id: string): Promise<StoredUser | undefined> {
  return (await listUsers()).find(user => user.id === id);
}

export async function createUser(input: { name: string; email: string; password: string; role: Role; adminRole?: AdminRole }): Promise<{ user?: PublicUser; error?: string; status?: number }> {
  return withLock(USERS, async () => {
    const users = await readJson<StoredUser[]>(USERS, []);
    const email = normalizeEmail(input.email);
    if (users.some(user => user.email === email)) {
      return { error: "An account with that email already exists. Please sign in instead.", status: 409 };
    }
    const { salt, passwordHash } = await hashPassword(input.password);
    const user: StoredUser = {
      id: `USR-${randomBytes(6).toString("hex").toUpperCase()}`,
      name: input.name.trim().slice(0, 80),
      email,
      role: input.role,
      adminRole: input.role === "ADMIN" ? roleOf(input.adminRole) : undefined,
      blocked: false,
      createdAt: new Date().toISOString(),
      salt,
      passwordHash,
    };
    users.push(user);
    await writeJson(USERS, users);
    return { user: publicUser(user), status: 201 };
  });
}

export async function setUserPassword(email: string, password: string): Promise<boolean> {
  return withLock(USERS, async () => {
    const users = await readJson<StoredUser[]>(USERS, []);
    const target = normalizeEmail(email);
    const user = users.find(entry => entry.email === target);
    if (!user) return false;
    const { salt, passwordHash } = await hashPassword(password);
    user.salt = salt;
    user.passwordHash = passwordHash;
    await writeJson(USERS, users);
    return true;
  });
}

export async function createSession(user: Pick<PublicUser, "id" | "role">, hours?: number): Promise<{ token: string; maxAge: number }> {
  const token = randomBytes(32).toString("hex");
  const lifetime = (hours ?? (user.role === "ADMIN" ? 12 : 24 * 30)) * 60 * 60 * 1000;
  const now = Date.now();
  await withLock(SESSIONS, async () => {
    const sessions = (await readJson<StoredSession[]>(SESSIONS, []))
      .filter(entry => new Date(entry.expiresAt).getTime() > now);
    sessions.push({
      token,
      userId: user.id,
      role: user.role,
      createdAt: new Date(now).toISOString(),
      expiresAt: new Date(now + lifetime).toISOString(),
    });
    await writeJson(SESSIONS, sessions);
  });
  return { token, maxAge: Math.floor(lifetime / 1000) };
}

export function sessionCookieOptions(maxAge: number) {
  return {
    name: SESSION_COOKIE,
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge,
  };
}

export async function destroySession(token: string): Promise<void> {
  await withLock(SESSIONS, async () => {
    const sessions = await readJson<StoredSession[]>(SESSIONS, []);
    await writeJson(SESSIONS, sessions.filter(entry => entry.token !== token));
  });
}

// Used after a password change and by "sign out everywhere". Passing the current
// token keeps the browser that made the change signed in.
export async function revokeUserSessions(userId: string, keepToken?: string | null): Promise<number> {
  let removed = 0;
  await withLock(SESSIONS, async () => {
    const sessions = await readJson<StoredSession[]>(SESSIONS, []);
    const next = sessions.filter(entry => entry.userId !== userId || (keepToken ? entry.token === keepToken : false));
    removed = sessions.length - next.length;
    await writeJson(SESSIONS, next);
  });
  return removed;
}

export async function currentSessionToken(): Promise<string | null> {
  const store = await cookies();
  return store.get(SESSION_COOKIE)?.value || null;
}

export async function getSessionUser(): Promise<PublicUser | null> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const sessions = await readJson<StoredSession[]>(SESSIONS, []);
  const session = sessions.find(entry => entry.token === token);
  if (!session) return null;
  if (new Date(session.expiresAt).getTime() <= Date.now()) return null;
  const user = (await listUsers()).find(entry => entry.id === session.userId);
  if (!user) return null;
  if (user.blocked) return null;
  return publicUser(user);
}

export async function requireAdmin(): Promise<PublicUser | null> {
  const user = await getSessionUser();
  return user?.role === "ADMIN" ? user : null;
}

// Admin APIs gate on a named permission rather than "is an admin", so a Support
// admin cannot edit products or change payment settings.
export async function requirePermission(permission: Permission): Promise<PublicUser | null> {
  const user = await requireAdmin();
  if (!user) return null;
  return hasPermission(user.adminRole, permission) ? user : null;
}

export async function requireCustomer(): Promise<PublicUser | null> {
  const user = await getSessionUser();
  return user?.role === "CUSTOMER" ? user : null;
}

export async function updateUser(
  currentEmail: string,
  patch: { name?: string; adminRole?: AdminRole; blocked?: boolean },
): Promise<{ user?: PublicUser; error?: string; status?: number }> {
  return withLock(USERS, async () => {
    const users = await readJson<StoredUser[]>(USERS, []);
    const target = normalizeEmail(currentEmail);
    const user = users.find(entry => entry.email === target);
    if (!user) return { error: "That account no longer exists.", status: 404 };

    if (patch.name !== undefined) {
      const name = patch.name.trim().slice(0, 80);
      if (name.length < 2) return { error: "Enter a name with at least 2 characters.", status: 400 };
      user.name = name;
    }
    if (patch.adminRole !== undefined) {
      if (user.role !== "ADMIN") return { error: "Only admin accounts have an admin role.", status: 400 };
      const nextRole = roleOf(patch.adminRole);
      // Never allow the final owner to be demoted, which would lock everyone out
      // of settings and finance. Managers and support admins can be moved freely.
      if (roleOf(user.adminRole) === "OWNER" && nextRole !== "OWNER") {
        const owners = users.filter(entry => entry.role === "ADMIN" && roleOf(entry.adminRole) === "OWNER" && !entry.blocked);
        if (owners.length <= 1) return { error: "Keep at least one active Owner account.", status: 409 };
      }
      user.adminRole = nextRole;
    }
    if (patch.blocked !== undefined) {
      if (patch.blocked && user.role === "ADMIN") {
        const owners = users.filter(entry => entry.role === "ADMIN" && roleOf(entry.adminRole) === "OWNER" && !entry.blocked);
        if (owners.length <= 1 && roleOf(user.adminRole) === "OWNER") {
          return { error: "Keep at least one active Owner account.", status: 409 };
        }
      }
      user.blocked = Boolean(patch.blocked);
    }
    await writeJson(USERS, users);
    return { user: publicUser(user) };
  });
}
