import { Readable } from "node:stream";
import { describe, expect, it } from "vitest";
import { inspectUpload } from "../server/services/UploadInspector";

describe("upload inspection", () => {
  it("does not trust a filename or claimed MIME type", async () => {
    await expect(inspectUpload(Readable.from(Buffer.from("not a jpeg")), "image", 1024, "ffprobe", 20)).rejects.toThrow("not a permitted image format");
  });
});
