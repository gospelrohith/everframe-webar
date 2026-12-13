import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import path from "node:path";
import type { InspectedUpload } from "./UploadInspector";

export interface ProcessedVideo { deliveries: Array<{ label: "1080p" | "720p" | "480p"; filePath: string }>; posterPath: string; }

/** Deterministic H.264/AAC delivery rendition; no shell interpolation and originals remain untouched. */
export async function createDeliveryRendition(upload: InspectedUpload, ffmpegPath: string): Promise<ProcessedVideo> {
  const deliveries = ([1080, 720, 480] as const).map((height) => ({ label: `${height}p` as const, filePath: path.join(upload.tempDir, `${randomUUID()}-${height}p.mp4`), height }));
  const posterPath = path.join(upload.tempDir, `${randomUUID()}-poster.jpg`);
  for (const delivery of deliveries) {
    await run(ffmpegPath, [
      "-nostdin", "-y", "-i", upload.filePath,
      "-map", "0:v:0", "-map", "0:a?", "-vf", `scale=-2:'min(${delivery.height},ih)':force_original_aspect_ratio=decrease`,
      "-c:v", "libx264", "-profile:v", "high", "-level", "4.0", "-pix_fmt", "yuv420p", "-crf", delivery.height === 480 ? "23" : "21", "-preset", "medium",
      "-c:a", "aac", "-b:a", delivery.height === 480 ? "96k" : "128k", "-movflags", "+faststart", delivery.filePath,
    ]);
  }
  await run(ffmpegPath, ["-nostdin", "-y", "-ss", "0.5", "-i", upload.filePath, "-frames:v", "1", "-q:v", "2", posterPath]);
  return { deliveries: deliveries.map(({ label, filePath }) => ({ label, filePath })), posterPath };
}

function run(command: string, args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { shell: false, windowsHide: true });
    let stderr = "";
    child.stderr.on("data", (chunk: Buffer) => { stderr = (stderr + chunk.toString()).slice(-1000); });
    child.on("error", () => reject(new Error("Media processing service is unavailable.")));
    child.on("close", (code) => code === 0 ? resolve() : reject(new Error(`Media processing failed: ${stderr || "unknown error"}`)));
  });
}
