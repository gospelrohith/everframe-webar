export interface TargetQualityInput { width: number; height: number; bytes: number; }
export interface TargetQualityReport { grade: "G" | "Y" | "R"; label: "Excellent" | "Good" | "Poor"; reasons: string[]; improvements: string[]; }

/** A conservative preflight. Feature distribution is confirmed by the MindAR compiler preview, not guessed here. */
export function assessTargetBasics(input: TargetQualityInput): TargetQualityReport {
  const pixels = input.width * input.height;
  const reasons: string[] = [];
  const improvements: string[] = [];
  if (pixels < 640_000) {
    reasons.push("The target has limited pixel detail for reliable feature extraction.");
    improvements.push("Use the original image at least 1200 px on its shortest side.");
  }
  if (input.width / input.height > 3 || input.height / input.width > 3) {
    reasons.push("The target is extremely panoramic or tall.");
    improvements.push("Choose a more balanced crop with detail across the whole photograph.");
  }
  if (input.bytes < 40_000) {
    reasons.push("The file is heavily compressed or unusually small.");
    improvements.push("Upload the original JPEG or PNG rather than a screenshot from a messaging app.");
  }
  if (!reasons.length) return { grade: "G", label: "Excellent", reasons: ["Resolution and shape pass the basic preflight."], improvements: ["Confirm feature distribution in the compiler preview and print test."] };
  if (reasons.length === 1) return { grade: "Y", label: "Good", reasons, improvements: [...improvements, "Run a real print-and-device test before publishing."] };
  return { grade: "R", label: "Poor", reasons, improvements: [...improvements, "Use a sharp, high-contrast photograph with varied non-repeating detail."] };
}
