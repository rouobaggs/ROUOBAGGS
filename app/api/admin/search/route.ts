import { NextResponse } from "next/server";
import { z } from "zod";
import { requirePermission } from "@/lib/auth";
import { readAllProducts } from "@/lib/admin/data";
import { readSearchLogs, readSettings, writeSettings, logActivity } from "@/lib/admin/store";
import { embeddingConfigured, EMBEDDING_DIMENSIONS, EMBEDDING_MODEL } from "@/lib/embeddings";
import { indexProducts, visualIndexStatus } from "@/lib/visual-index";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DAY = 86_400_000;

export async function GET() {
  if (!(await requirePermission("search"))) {
    return NextResponse.json({ error: "Admin authorization required" }, { status: 401 });
  }

  const [products, settings, logs] = await Promise.all([readAllProducts(), readSettings(), readSearchLogs()]);
  const status = await visualIndexStatus(products);
  const now = Date.now();
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  const weekStart = todayStart.getTime() - 6 * DAY;

  const today = logs.filter(log => new Date(log.at).getTime() >= todayStart.getTime());
  const week = logs.filter(log => new Date(log.at).getTime() >= weekStart);
  const successes = week.filter(log => log.ok);
  const failures = week.filter(log => !log.ok);
  const failureCodes: Record<string, number> = {};
  for (const log of failures) {
    const code = log.code || "unknown";
    failureCodes[code] = (failureCodes[code] || 0) + 1;
  }

  const daily = Array.from({ length: 14 }, (_, index) => {
    const start = todayStart.getTime() + DAY - (14 - index) * DAY;
    const end = start + DAY;
    const bucket = logs.filter(log => {
      const at = new Date(log.at).getTime();
      return at >= start && at < end;
    });
    return {
      date: new Date(start).toISOString(),
      label: new Date(start).toLocaleDateString("en-IN", { day: "numeric", month: "short" }),
      searches: bucket.length,
      matches: bucket.filter(log => log.ok).length,
      failures: bucket.filter(log => !log.ok).length,
    };
  });

  return NextResponse.json({
    configured: embeddingConfigured(),
    index: status,
    model: EMBEDDING_MODEL,
    dimensions: EMBEDDING_DIMENSIONS,
    settings: settings.imageSearch,
    logs: logs.slice(0, 250),
    analytics: {
      today: today.length,
      week: week.length,
      all: logs.length,
      successRate: week.length ? Math.round((successes.length / week.length) * 100) : null,
      averageDuration: successes.length
        ? Math.round(successes.reduce((sum, log) => sum + log.durationMs, 0) / successes.length)
        : 0,
      noResults: week.filter(log => log.ok && log.matches === 0).length,
      failures: failures.length,
      failureCodes,
      daily,
    },
  });
}

const rebuildSchema = z.object({
  force: z.boolean().optional(),
  max: z.number().int().min(1).max(24).optional(),
});

export async function POST(request: Request) {
  const admin = await requirePermission("search");
  if (!admin) return NextResponse.json({ error: "Admin authorization required" }, { status: 401 });

  const parsed = rebuildSchema.safeParse((await request.json().catch(() => null)) ?? {});
  if (!parsed.success) return NextResponse.json({ error: "Invalid rebuild request." }, { status: 400 });

  const products = await readAllProducts();
  const report = await indexProducts(products, { force: parsed.data.force, max: parsed.data.max ?? 24 });
  const index = await visualIndexStatus(products);

  await logActivity(
    admin.email,
    parsed.data.force ? "Rebuilt visual index" : "Indexed product photos",
    `${report.embedded} embedded, ${report.failed.length} failed${report.fatal ? ` (${report.fatal})` : ""}`,
  );

  return NextResponse.json({ report, index });
}

const configSchema = z.object({
  enabled: z.boolean().optional(),
  threshold: z.number().min(0.2, "A threshold below 0.20 returns unrelated products.").max(0.95, "A threshold above 0.95 matches almost nothing.").optional(),
  maxUploadMb: z.number().min(1).max(20).optional(),
  dailyLimit: z.number().int().min(0).max(10000).optional(),
});

export async function PATCH(request: Request) {
  const admin = await requirePermission("search");
  if (!admin) return NextResponse.json({ error: "Admin authorization required" }, { status: 401 });

  const parsed = configSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid search settings." }, { status: 400 });
  }
  const patch = Object.fromEntries(Object.entries(parsed.data).filter(([, value]) => value !== undefined));
  if (!Object.keys(patch).length) return NextResponse.json({ error: "Nothing to update." }, { status: 400 });

  const current = await readSettings();
  const settings = await writeSettings({ ...current, imageSearch: { ...current.imageSearch, ...patch } });
  await logActivity(admin.email, "Updated image search settings", Object.entries(patch).map(([key, value]) => `${key}=${value}`).join(", "));
  return NextResponse.json({ settings: settings.imageSearch });
}
