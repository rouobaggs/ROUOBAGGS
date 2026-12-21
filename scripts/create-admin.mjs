#!/usr/bin/env node
// Create a ROUO administrator account without exposing a public sign-up route.
//
// Usage:
//   node scripts/create-admin.mjs --email owner@rouo.com --name "Eliza"
//
// The password is read from ROUO_ADMIN_PASSWORD when set (useful for a secure
// deployment shell), otherwise prompted twice with hidden input. Only the
// scrypt hash and salt are stored in data/users.json.
import { randomBytes, scrypt } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import process from "node:process";
import { createInterface } from "node:readline";

const DATA_DIR = process.env.ROUO_DATA_DIR || path.join(process.cwd(), "data");
const USERS = path.join(DATA_DIR, "users.json");

function argument(name) {
  const index = process.argv.indexOf(`--${name}`);
  if (index === -1) return "";
  return process.argv[index + 1] || "";
}

function promptHidden(question) {
  return new Promise(resolve => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    const stdin = process.stdin;
    let value = "";
    process.stdout.write(question);
    const wasRaw = stdin.isRaw;
    if (stdin.isTTY) stdin.setRawMode(true);
    const onData = chunk => {
      const text = chunk.toString("utf8");
      for (const char of text) {
        if (char === "\n" || char === "\r" || char === "\u0004") {
          cleanup();
          process.stdout.write("\n");
          resolve(value);
          return;
        }
        if (char === "\u0003") {
          cleanup();
          process.stdout.write("\n");
          process.exit(1);
        }
        if (char === "\u007f" || char === "\b") {
          value = value.slice(0, -1);
          continue;
        }
        value += char;
      }
    };
    const cleanup = () => {
      stdin.off("data", onData);
      if (stdin.isTTY) stdin.setRawMode(Boolean(wasRaw));
      rl.close();
    };
    stdin.on("data", onData);
  });
}

async function main() {
  const email = argument("email").trim().toLowerCase();
  const name = argument("name").trim() || "ROUO Admin";
  const requestedRole = argument("admin-role").trim().toLowerCase() || "owner";
  const adminRole =
    requestedRole === "manager" ? "MANAGER" : requestedRole === "support" ? "SUPPORT" : "OWNER";

  if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    console.error("Pass a valid admin email: node scripts/create-admin.mjs --email you@rouo.com --name \"Your name\" [--admin-role owner|manager|support]");
    process.exit(1);
  }

  await fs.mkdir(DATA_DIR, { recursive: true });
  let users = [];
  try {
    const parsed = JSON.parse(await fs.readFile(USERS, "utf8"));
    if (Array.isArray(parsed)) users = parsed;
  } catch {}

  const existing = users.find(user => user.email === email);
  if (existing) {
    console.error(`An account already exists for ${email} (role: ${existing.role}). Delete or edit it deliberately before creating a new admin.`);
    process.exit(1);
  }

  let password = process.env.ROUO_ADMIN_PASSWORD || "";
  if (password) {
    console.log("Using ROUO_ADMIN_PASSWORD from the environment.");
  } else {
    password = await promptHidden("Admin password (12+ characters, hidden): ");
    const again = await promptHidden("Confirm password (hidden): ");
    if (password !== again) {
      console.error("The passwords did not match. Nothing was written.");
      process.exit(1);
    }
  }

  if (password.length < 12) {
    console.error("Use at least 12 characters for an administrator password. Nothing was written.");
    process.exit(1);
  }

  const salt = randomBytes(16).toString("hex");
  const passwordHash = await new Promise((resolve, reject) => {
    scrypt(password, salt, 64, (error, derived) => (error ? reject(error) : resolve(derived.toString("hex"))));
  });

  users.push({
    id: `USR-${randomBytes(6).toString("hex").toUpperCase()}`,
    name: name.slice(0, 80),
    email,
    role: "ADMIN",
    adminRole,
    blocked: false,
    createdAt: new Date().toISOString(),
    salt,
    passwordHash,
  });

  await fs.writeFile(USERS, JSON.stringify(users, null, 2), "utf8");
  console.log(`Admin created for ${email} with the ${adminRole} role. Sign in at /login?portal=admin - no password was written to disk in plain text.`);
}

main().catch(error => {
  console.error("Could not create the admin account:", error.message);
  process.exit(1);
});
