import { describe, expect, it } from "vitest";
import { assessTargetBasics } from "../server/services/TargetQualityService";

describe("target quality preflight", () => {
  it("marks a detailed conventional target excellent", () => {
    expect(assessTargetBasics({ width: 2400, height: 1600, bytes: 1_200_000 }).grade).toBe("G");
  });

  it("rejects a tiny, extreme, heavily compressed target", () => {
    const result = assessTargetBasics({ width: 120, height: 1200, bytes: 12_000 });
    expect(result.grade).toBe("R");
    expect(result.improvements).toContain("Use a sharp, high-contrast photograph with varied non-repeating detail.");
  });
});
