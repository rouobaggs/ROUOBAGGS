#!/usr/bin/env node
// Downloads the optional YOLOv8n ONNX detector used by visual search
// (COCO classes: backpack, handbag, suitcase). The detector is optional —
// visual search works on the full photo without it.
//
// Usage:
//   npm run vision:model                 # download to models/yolov8n.onnx
//   npm run vision:model -- --force      # re-download even if present
//   npm run vision:model -- --url <url>  # use another YOLOv8 detection ONNX export
//
// After downloading, also install the runtime:
//   npm install onnxruntime-node
// and restart the server. /health reports visualSearch.detector = "yolo" once
// the model and runtime are both present.

import { createWriteStream, existsSync, mkdirSync, renameSync, rmSync, statSync } from "node:fs";
import { Readable } from "node:stream";
import { finished } from "node:stream/promises";
import path from "node:path";
import process from "node:process";

const DEFAULT_URLS = [
  "https://huggingface.co/SpotLab/YOLOv8Detection/resolve/main/yolov8n.onnx",
  "https://huggingface.co/Kalray/yolov8/resolve/main/yolov8n.onnx",
];
const MIN_BYTES = 5 * 1024 * 1024; // a real YOLOv8n ONNX export is ~12 MB
const MAX_BYTES = 80 * 1024 * 1024;

const args = process.argv.slice(2);
const force = args.includes("--force");
const urlFlag = args.indexOf("--url");
const customUrl = urlFlag >= 0 ? args[urlFlag + 1] : process.env.YOLO_MODEL_URL;

const target = path.resolve(process.cwd(), process.env.YOLO_MODEL_PATH || "models/yolov8n.onnx");
if (existsSync(target) && !force) {
  const size = statSync(target).size;
  if (size >= MIN_BYTES) {
    console.log(`Model already present: ${target} (${(size / 1024 / 1024).toFixed(1)} MB). Use --force to re-download.`);
    process.exit(0);
  }
  console.log(`Existing file is too small (${size} bytes); downloading again.`);
}

mkdirSync(path.dirname(target), { recursive: true });
const temp = `${target}.download`;
const urls = customUrl ? [customUrl] : DEFAULT_URLS;

async function download(url) {
  console.log(`Downloading ${url}`);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10 * 60 * 1000);
  try {
    const res = await fetch(url, { redirect: "follow", signal: controller.signal });
    if (!res.ok || !res.body) throw new Error(`HTTP ${res.status} ${res.statusText}`);
    const expected = Number(res.headers.get("content-length") || 0);
    if (expected && expected > MAX_BYTES) throw new Error(`file is unexpectedly large (${expected} bytes)`);

    let received = 0;
    let lastPrint = 0;
    const body = Readable.fromWeb(res.body);
    body.on("data", chunk => {
      received += chunk.length;
      const now = Date.now();
      if (now - lastPrint > 1000) {
        lastPrint = now;
        const percent = expected ? ` (${Math.round((received / expected) * 100)}%)` : "";
        process.stdout.write(`  ${(received / 1024 / 1024).toFixed(1)} MB${percent}\r`);
      }
    });
    await finished(body.pipe(createWriteStream(temp)));
    process.stdout.write("\n");

    if (received < MIN_BYTES) throw new Error(`downloaded file is only ${received} bytes — not a valid ONNX model (the link may require sign-in)`);
    if (received > MAX_BYTES) throw new Error(`downloaded file is unexpectedly large (${received} bytes)`);
    return received;
  } finally {
    clearTimeout(timer);
  }
}

let lastError;
for (const url of urls) {
  try {
    const bytes = await download(url);
    renameSync(temp, target);
    console.log(`Saved ${target} (${(bytes / 1024 / 1024).toFixed(1)} MB).`);
    console.log("Next: npm install onnxruntime-node, then restart the server. /health will show detector: yolo.");
    process.exit(0);
  } catch (error) {
    lastError = error;
    console.error(`Failed: ${error instanceof Error ? error.message : error}`);
    try {
      rmSync(temp, { force: true });
    } catch {}
  }
}

console.error(
  `\nCould not download the model${lastError ? `: ${lastError instanceof Error ? lastError.message : lastError}` : ""}.\n` +
    "Visual search still works without it (full-photo matching). To use a detector, export a YOLOv8 detection model to ONNX\n" +
    "yourself and point YOLO_MODEL_PATH at it, or pass --url with a direct .onnx link.",
);
process.exit(1);
