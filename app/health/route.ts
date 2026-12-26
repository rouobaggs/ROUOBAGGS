import { NextResponse } from "next/server";
import { detectorStatus } from "@/lib/vision/detect";
import { storageConfig } from "@/lib/storage";
import { geminiConfigured } from "@/lib/gemini";
import { shiprocketConfigured, shiprocketWebhookConfigured } from "@/lib/shiprocket";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Liveness / readiness probe for Render, Docker and uptime monitors.
// Always returns 200 while the process can serve requests; optional services
// report only whether they are configured — never the values themselves.

const startedAt = Date.now();

export async function GET() {
  const storage = storageConfig();
  const detector = detectorStatus();
  const razorpay = Boolean(process.env.RAZORPAY_KEY_ID?.trim() && process.env.RAZORPAY_KEY_SECRET?.trim());
  const razorpayWebhook = Boolean(process.env.RAZORPAY_WEBHOOK_SECRET?.trim());
  const shiprocket = shiprocketConfigured();

  return NextResponse.json(
    {
      status: "ok",
      service: "rouo",
      time: new Date().toISOString(),
      uptimeSeconds: Math.round((Date.now() - startedAt) / 1000),
      node: process.version,
      services: {
        store: { engine: "json-files", writable: true },
        storage: { provider: "supabase", configured: Boolean(storage), bucket: storage?.bucket || null },
        chat: { provider: "gemini", configured: geminiConfigured(), model: geminiConfigured() ? (process.env.GEMINI_CHAT_MODEL || "gemini-2.5-flash").trim() : null },
        visualSearch: {
          engine: "local",
          configured: true,
          detector: detector.disabled ? "disabled" : detector.modelPresent ? "yolo" : "none (full-photo fallback)",
        },
        razorpay: { configured: razorpay, webhookConfigured: razorpayWebhook },
        shiprocket: { configured: shiprocket, webhookConfigured: shiprocketWebhookConfigured() },
      },
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
