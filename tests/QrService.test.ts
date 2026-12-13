import { describe, expect, it } from "vitest";
import { renderQr } from "../server/services/QrService";

describe("QR generator", () => {
  it("renders a print-quality SVG for a permanent app URL", async () => {
    const result = await renderQr("https://gifts.example/g/AB12CD", "svg");
    expect(result.contentType).toBe("image/svg+xml");
    expect(result.body).toContain("<svg");
  });
});
