import { existsSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";

// Layer 1 of visual search: find the bag in the customer's photo with a
// lightweight YOLO model (YOLOv8n exported to ONNX, COCO classes backpack /
// handbag / suitcase) and crop to the most confident box. Entirely local: no
// network call, no hosted model.
//
// The detector is optional by design. When onnxruntime-node or the model file is
// absent, search continues on the full, un-cropped photo instead of failing —
// the response tells the storefront which path was used.

export type DetectionBox = { left: number; top: number; width: number; height: number; confidence: number; label: string };
export type DetectionOutcome = { box: DetectionBox | null; detector: "yolo" | "none"; reason?: string };

const INPUT = 640;
const COCO_BAG_CLASSES: Record<number, string> = { 24: "backpack", 26: "handbag", 28: "suitcase" };
const CLASS_IDS = Object.keys(COCO_BAG_CLASSES).map(Number);

type OrtTensor = { data: Float32Array; dims: number[] };
type OrtSession = {
  inputNames: string[];
  outputNames: string[];
  run: (feeds: Record<string, unknown>) => Promise<Record<string, OrtTensor>>;
};
type OrtModule = {
  Tensor: new (type: "float32", data: Float32Array, dims: number[]) => unknown;
  InferenceSession: { create: (path: string, options?: Record<string, unknown>) => Promise<OrtSession> };
};

let runtime: { ort: OrtModule; session: OrtSession } | null | undefined;

function modelPath() {
  return (process.env.YOLO_MODEL_PATH || path.join(process.cwd(), "models", "yolov8n.onnx")).trim();
}

async function loadRuntime(): Promise<{ ort: OrtModule; session: OrtSession } | null> {
  if (runtime !== undefined) return runtime;
  if ((process.env.VISUAL_DETECTOR || "").toLowerCase() === "off") {
    runtime = null;
    return runtime;
  }
  const file = modelPath();
  if (!existsSync(file)) {
    runtime = null;
    return runtime;
  }
  try {
    // Keep the bundler out of this optional native dependency: it is only needed
    // when a YOLO model is installed on the server.
    const dynamicImport = new Function("specifier", "return import(specifier)") as (specifier: string) => Promise<Record<string, unknown>>;
    const ort = (await dynamicImport("onnxruntime-node")) as unknown as OrtModule;
    const session = await ort.InferenceSession.create(file, {
      executionProviders: ["cpu"],
      graphOptimizationLevel: "all",
      intraOpNumThreads: Math.min(2, Math.max(1, Number(process.env.YOLO_THREADS) || 1)),
      interOpNumThreads: 1,
    });
    runtime = { ort, session };
  } catch (error) {
    console.error("YOLO detector unavailable:", error instanceof Error ? error.message : error);
    runtime = null;
  }
  return runtime;
}

export const detectorStatus = () => {
  const file = modelPath();
  return { modelPresent: existsSync(file), modelPath: file, disabled: (process.env.VISUAL_DETECTOR || "").toLowerCase() === "off" };
};

/** Detect the most confident bag / handbag / suitcase. Returns normalised box fractions (0..1) or null. */
export async function detectBag(input: Buffer): Promise<DetectionOutcome> {
  const loaded = await loadRuntime();
  if (!loaded) return { box: null, detector: "none", reason: "YOLO model not installed; matched on the full photo." };

  try {
    const meta = await sharp(input).rotate().metadata();
    const width = meta.width || 0;
    const height = meta.height || 0;
    if (!width || !height) return { box: null, detector: "none", reason: "Photo dimensions could not be read." };

    const scale = Math.min(INPUT / width, INPUT / height);
    const scaledWidth = Math.max(1, Math.round(width * scale));
    const scaledHeight = Math.max(1, Math.round(height * scale));
    const padX = Math.floor((INPUT - scaledWidth) / 2);
    const padY = Math.floor((INPUT - scaledHeight) / 2);

    const { data } = await sharp(input)
      .rotate()
      .flatten({ background: { r: 114, g: 114, b: 114 } })
      .resize(scaledWidth, scaledHeight, { fit: "fill" })
      .extend({ top: padY, bottom: INPUT - scaledHeight - padY, left: padX, right: INPUT - scaledWidth - padX, background: { r: 114, g: 114, b: 114 } })
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });

    // HWC RGB uint8 -> CHW float32 in 0..1
    const plane = INPUT * INPUT;
    const tensor = new Float32Array(3 * plane);
    for (let i = 0; i < plane; i++) {
      tensor[i] = data[i * 3] / 255;
      tensor[plane + i] = data[i * 3 + 1] / 255;
      tensor[2 * plane + i] = data[i * 3 + 2] / 255;
    }

    const feeds = { [loaded.session.inputNames[0]]: new loaded.ort.Tensor("float32", tensor, [1, 3, INPUT, INPUT]) };
    const outputs = await loaded.session.run(feeds);
    const output = outputs[loaded.session.outputNames[0]];
    if (!output || !output.data || output.dims.length !== 3) return { box: null, detector: "none", reason: "Unexpected YOLO output shape." };

    // YOLOv8 detection head: [1, 4 + classes, anchors]
    const channels = output.dims[1];
    const anchors = output.dims[2];
    const confidenceFloor = Math.min(0.95, Math.max(0.05, Number(process.env.YOLO_CONFIDENCE) || 0.25));

    let best = { score: 0, classId: -1, cx: 0, cy: 0, w: 0, h: 0 };
    for (let anchor = 0; anchor < anchors; anchor++) {
      for (const classId of CLASS_IDS) {
        const channel = 4 + classId;
        if (channel >= channels) continue;
        const score = output.data[channel * anchors + anchor];
        if (score > best.score) {
          best = {
            score,
            classId,
            cx: output.data[0 * anchors + anchor],
            cy: output.data[1 * anchors + anchor],
            w: output.data[2 * anchors + anchor],
            h: output.data[3 * anchors + anchor],
          };
        }
      }
    }
    if (best.score < confidenceFloor || best.classId < 0) {
      return { box: null, detector: "yolo", reason: "No bag detected above the confidence threshold; matched on the full photo." };
    }

    // Undo the letterbox and normalise against the original photo.
    const left = Math.max(0, (best.cx - best.w / 2 - padX) / scale);
    const top = Math.max(0, (best.cy - best.h / 2 - padY) / scale);
    const right = Math.min(width, (best.cx + best.w / 2 - padX) / scale);
    const bottom = Math.min(height, (best.cy + best.h / 2 - padY) / scale);
    const boxWidth = right - left;
    const boxHeight = bottom - top;
    if (boxWidth < 8 || boxHeight < 8) return { box: null, detector: "yolo", reason: "Detected region was too small to use." };

    const areaShare = (boxWidth * boxHeight) / (width * height);
    // A box covering almost the whole frame adds nothing over the full photo.
    if (areaShare > 0.92) return { box: null, detector: "yolo", reason: "Detected bag fills the frame; matched on the full photo." };

    return {
      box: {
        left: left / width,
        top: top / height,
        width: boxWidth / width,
        height: boxHeight / height,
        confidence: Number(best.score.toFixed(3)),
        label: COCO_BAG_CLASSES[best.classId],
      },
      detector: "yolo",
    };
  } catch (error) {
    console.error("YOLO detection failed:", error instanceof Error ? error.message : error);
    return { box: null, detector: "none", reason: "Detector failed on this photo; matched on the full photo." };
  }
}

/** Crop the oriented photo to a normalised detection box, with a small margin so straps and handles stay in frame. */
export async function cropToBox(input: Buffer, box: DetectionBox): Promise<Buffer | null> {
  try {
    const oriented = await sharp(input).rotate().toBuffer({ resolveWithObject: true });
    const width = oriented.info.width;
    const height = oriented.info.height;
    const pad = 0.08;
    const left = Math.max(0, Math.floor((box.left - box.width * pad) * width));
    const top = Math.max(0, Math.floor((box.top - box.height * pad) * height));
    const right = Math.min(width, Math.ceil((box.left + box.width + box.width * pad) * width));
    const bottom = Math.min(height, Math.ceil((box.top + box.height + box.height * pad) * height));
    const cropWidth = right - left;
    const cropHeight = bottom - top;
    if (cropWidth < 8 || cropHeight < 8) return null;
    return await sharp(oriented.data).extract({ left, top, width: cropWidth, height: cropHeight }).toBuffer();
  } catch {
    return null;
  }
}
