import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: false,
  // `output: "standalone"` powers the lean Docker image; `next start` on
  // Render/Vercel and `npm run dev` keep working exactly as before.
  output: "standalone",
  // Native / optional server-only packages must not be bundled by Turbopack:
  // sharp decodes product photos locally, and onnxruntime-node is an optional
  // dependency that is only loaded when a YOLO model file is installed.
  serverExternalPackages: ["sharp", "onnxruntime-node"],
  // Ship the optional local YOLO model (if present in ./models) with the
  // visual-search function on Vercel / standalone builds.
  outputFileTracingIncludes: {
    "/api/visual-search": ["./models/**/*"],
  },
  turbopack: {
    root: process.cwd(),
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
