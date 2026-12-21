import { promises as fs } from "node:fs";
import path from "node:path";

export const dataPath = (name: string) => path.join(process.cwd(), "data", name);

export async function readJson<T>(name: string, fallback: T): Promise<T> {
  try {
    const raw = await fs.readFile(dataPath(name), "utf8");
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export async function writeJson<T>(name: string, value: T): Promise<void> {
  const file = dataPath(name);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, JSON.stringify(value, null, 2), "utf8");
}

// Serialise read-modify-write cycles per file so two concurrent signups cannot
// overwrite each other's records.
const locks = new Map<string, Promise<unknown>>();
export function withLock<T>(name: string, task: () => Promise<T>): Promise<T> {
  const previous = locks.get(name) ?? Promise.resolve();
  const next = previous.then(task, task);
  locks.set(name, next.catch(() => undefined));
  return next;
}

export function slugify(value: string): string {
  return value.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}
