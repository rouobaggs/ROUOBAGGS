import { NextResponse, type NextRequest } from "next/server";

// Cross-origin access for /api/*.
//
// ROUO normally runs as one Next.js app, so the storefront and its API share an
// origin and need no CORS headers at all. When the storefront is hosted on
// Vercel and the API/backend on Render (or a preview deployment calls
// production), the origins listed in ALLOWED_ORIGINS / FRONTEND_URL are allowed
// explicitly. Nothing else receives CORS headers, so other websites cannot read
// API responses from a visitor's browser.
//
// In Next.js 16 this file is called "proxy" (it was "middleware" before).

const LOCAL_ORIGINS = [
  "http://localhost:3000",
  "http://localhost:3001",
  "http://127.0.0.1:3000",
  "http://127.0.0.1:3001",
];

const ALLOW_HEADERS = [
  "Content-Type",
  "Authorization",
  "X-Requested-With",
  "X-Razorpay-Signature",
  "X-Shiprocket-Signature",
  "X-Api-Key",
].join(", ");

function normalise(origin: string): string {
  return origin.trim().replace(/\/+$/, "");
}

function allowedOrigins(): string[] {
  const configured = [process.env.ALLOWED_ORIGINS, process.env.FRONTEND_URL]
    .filter(Boolean)
    .join(",")
    .split(",")
    .map(normalise)
    .filter(Boolean);
  // Localhost is always allowed in development only, so a production deployment
  // cannot be called from an attacker's local page by accident of config.
  const local = process.env.NODE_ENV === "production" ? [] : LOCAL_ORIGINS;
  return [...new Set([...local, ...configured])];
}

function isAllowed(origin: string, allowed: string[]): boolean {
  const candidate = normalise(origin);
  for (const entry of allowed) {
    if (entry === candidate) return true;
    if (entry.includes("*")) {
      // Support entries such as "https://*.vercel.app" (one sub-domain level).
      const pattern = entry.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, "[^.]+");
      if (new RegExp(`^${pattern}$`).test(candidate)) return true;
    }
  }
  return false;
}

function corsHeaders(origin: string): Record<string, string> {
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Credentials": "true",
    "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": ALLOW_HEADERS,
    "Access-Control-Max-Age": "600",
    Vary: "Origin",
  };
}

export function proxy(request: NextRequest) {
  const origin = request.headers.get("origin");
  const allowed = origin ? isAllowed(origin, allowedOrigins()) : false;

  if (request.method === "OPTIONS") {
    // Preflight. Disallowed origins get an empty 204 with no CORS headers, so
    // the browser blocks the real request.
    return new NextResponse(null, {
      status: 204,
      headers: allowed && origin ? corsHeaders(origin) : { Vary: "Origin" },
    });
  }

  const response = NextResponse.next();
  if (allowed && origin) {
    for (const [key, value] of Object.entries(corsHeaders(origin))) response.headers.set(key, value);
  } else {
    response.headers.append("Vary", "Origin");
  }
  return response;
}

export const config = {
  matcher: "/api/:path*",
};
