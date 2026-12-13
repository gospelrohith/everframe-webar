import { createHash, randomUUID } from "node:crypto";
import { createWriteStream } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import { spawn } from "node:child_process";
import type { Readable } from "node:stream";

export type UploadCategory = "image" | "video" | "audio" | "mind";

export interface InspectedUpload {
  filePath: string;
  tempDir: string;
  contentType: string;
  bytes: number;
  sha256: string;
  width?: number;
  height?: number;
  durationSeconds?: number;
}

/** Writes the untrusted stream once, validates bytes—not client metadata—and probes it without a shell. */
export async function inspectUpload(
  stream: Readable,
  category: UploadCategory,
  maxBytes: number,
  ffprobePath: string,
  maxVideoSeconds: number,
): Promise<InspectedUpload> {
  const tempDir = await mkdtemp(path.join(tmpdir(), "everframe-upload-"));
  const filePath = path.join(tempDir, randomUUID());
  const hash = createHash("sha256");
  let size = 0;
  let prefix = Buffer.alloc(0);
  try {
    stream.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > maxBytes) stream.destroy(new Error("Upload exceeds the permitted size."));
      hash.update(chunk);
      if (prefix.length < 32) prefix = Buffer.concat([prefix, chunk.subarray(0, 32 - prefix.length)]);
    });
    await pipeline(stream, createWriteStream(filePath, { flags: "wx", mode: 0o600 }));
    const contentType = detectContentType(prefix, category);
    if (!contentType) throw new Error(`This file is not a permitted ${category} format.`);
    const probe = category === "mind" ? {} : await probeFile(filePath, ffprobePath);
    if ((category === "image" || category === "video") && (!probe.width || !probe.height)) {
      throw new Error("The media file is corrupted or has no visible dimensions.");
    }
    if (category === "video" && (!probe.durationSeconds || probe.durationSeconds > maxVideoSeconds)) {
      throw new Error(`Video duration must be between 1 second and ${maxVideoSeconds} seconds.`);
    }
    return { filePath, tempDir, contentType, bytes: size, sha256: hash.digest("hex"), ...probe };
  } catch (error) {
    await rm(tempDir, { recursive: true, force: true });
    throw error;
  }
}

export async function removeInspectedUpload(upload: InspectedUpload): Promise<void> {
  await rm(upload.tempDir, { recursive: true, force: true });
}

function detectContentType(prefix: Buffer, category: UploadCategory): string | undefined {
  const isPng = prefix.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  const isJpeg = prefix.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]));
  const isWebp = prefix.subarray(0, 4).toString("ascii") === "RIFF" && prefix.subarray(8, 12).toString("ascii") === "WEBP";
  const isMp4 = prefix.subarray(4, 8).toString("ascii") === "ftyp";
  const isWebm = prefix.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]));
  const isMp3 = prefix.subarray(0, 3).toString("ascii") === "ID3" || (prefix[0] === 0xff && (prefix[1] ?? 0) >= 0xe0);
  if (category === "image") return isPng ? "image/png" : isJpeg ? "image/jpeg" : isWebp ? "image/webp" : undefined;
  if (category === "video") return isMp4 ? "video/mp4" : isWebm ? "video/webm" : undefined;
  if (category === "audio") return isMp3 ? "audio/mpeg" : isWebm ? "audio/webm" : isMp4 ? "audio/mp4" : undefined;
  // MindAR 1.2.5 exportData() MessagePack-encodes a two-field object: { v, dataList }.
  if (category === "mind") return prefix.length >= 20 && prefix[0] === 0x82 ? "application/vnd.mindar.targets" : undefined;
  return undefined;
}

async function probeFile(filePath: string, ffprobePath: string): Promise<{ width?: number; height?: number; durationSeconds?: number }> {
  const output = await new Promise<string>((resolve, reject) => {
    const child = spawn(ffprobePath, ["-v", "error", "-show_entries", "format=duration:stream=codec_type,width,height", "-of", "json", filePath], { shell: false, windowsHide: true });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk: Buffer) => { stdout += chunk.toString(); });
    child.stderr.on("data", (chunk: Buffer) => { stderr += chunk.toString(); });
    child.on("error", () => reject(new Error("Media validation service is unavailable.")));
    child.on("close", (code) => code === 0 ? resolve(stdout) : reject(new Error(`Media validation failed: ${stderr.slice(0, 160)}`)));
  });
  const parsed = JSON.parse(output) as { format?: { duration?: string }; streams?: Array<{ codec_type?: string; width?: number; height?: number }> };
  const visualStream = parsed.streams?.find((stream) => stream.codec_type === "video");
  const duration = Number(parsed.format?.duration);
  return {
    width: visualStream?.width,
    height: visualStream?.height,
    durationSeconds: Number.isFinite(duration) ? duration : undefined,
  };
}
