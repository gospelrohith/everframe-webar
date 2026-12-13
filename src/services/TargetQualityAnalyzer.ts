export interface TargetQualityAnalysis {
  grade: "G" | "Y" | "R";
  label: "Excellent" | "Good" | "Poor";
  reasons: string[];
  improvements: string[];
  metrics: { contrast: number; sharpness: number; featureDensity: number; blankCells: number; blockiness: number };
}

/** A transparent browser-side heuristic; compiler feature preview and print testing remain the final authority. */
export async function analyzeTargetImage(file: File): Promise<TargetQualityAnalysis> {
  const bitmap = await createImageBitmap(file);
  const maxEdge = 640;
  const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(32, Math.round(bitmap.width * scale));
  const height = Math.max(32, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width; canvas.height = height;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("Target quality preview is unavailable in this browser.");
  context.drawImage(bitmap, 0, 0, width, height); bitmap.close();
  const rgba = context.getImageData(0, 0, width, height).data;
  const pixels = new Float32Array(width * height);
  let sum = 0;
  for (let i = 0; i < pixels.length; i += 1) { const offset = i * 4; const grey = rgba[offset] * .2126 + rgba[offset + 1] * .7152 + rgba[offset + 2] * .0722; pixels[i] = grey; sum += grey; }
  const mean = sum / pixels.length;
  let variance = 0; let gradientHits = 0; let gradientTotal = 0; let laplacianVariance = 0; let blockBoundary = 0; let nonBoundary = 0; let blockBoundaryCount = 0; let nonBoundaryCount = 0;
  const cells = Array.from({ length: 16 }, () => ({ hits: 0, total: 0 }));
  for (let y = 1; y < height - 1; y += 1) for (let x = 1; x < width - 1; x += 1) {
    const index = y * width + x; const value = pixels[index]; variance += (value - mean) ** 2;
    const gradient = Math.abs(value - pixels[index - 1]) + Math.abs(value - pixels[index - width]);
    const cell = cells[Math.min(3, Math.floor(y * 4 / height)) * 4 + Math.min(3, Math.floor(x * 4 / width))];
    cell.total += 1; gradientTotal += 1;
    if (gradient > 34) { gradientHits += 1; cell.hits += 1; }
    const laplace = pixels[index - 1] + pixels[index + 1] + pixels[index - width] + pixels[index + width] - 4 * value;
    laplacianVariance += laplace ** 2;
    const delta = Math.abs(value - pixels[index - 1]);
    if (x % 8 === 0) { blockBoundary += delta; blockBoundaryCount += 1; } else { nonBoundary += delta; nonBoundaryCount += 1; }
  }
  const contrast = Math.sqrt(variance / pixels.length);
  const sharpness = laplacianVariance / Math.max(1, (width - 2) * (height - 2));
  const featureDensity = gradientHits / Math.max(1, gradientTotal);
  const blankCells = cells.filter((cell) => cell.hits / Math.max(1, cell.total) < .012).length;
  const blockiness = blockBoundary / Math.max(1, blockBoundaryCount) - nonBoundary / Math.max(1, nonBoundaryCount);
  const metrics = { contrast, sharpness, featureDensity, blankCells, blockiness };
  const reasons: string[] = []; const improvements: string[] = [];
  if (contrast < 32) { reasons.push("Low overall contrast makes distinct image features harder to find."); improvements.push("Use an image with clearer light/dark separation."); }
  if (sharpness < 180) { reasons.push("The sharpness score suggests blur or very soft detail."); improvements.push("Use the original, in-focus photograph rather than a blurred copy."); }
  if (featureDensity < .03) { reasons.push("Few strong local features were found."); improvements.push("Choose a photo with varied faces, objects, textures, or edges."); }
  if (blankCells >= 5) { reasons.push("Detail is concentrated in only part of the image."); improvements.push("Avoid large empty skies, walls, borders, or repeated plain areas."); }
  if (blockiness > 12) { reasons.push("The JPEG block-boundary heuristic suggests compression artifacts."); improvements.push("Upload an original JPEG/PNG instead of a heavily re-shared image."); }
  if (!reasons.length) return { grade: "G", label: "Excellent", reasons: ["Contrast, sharpness, feature spread, and compression heuristics look healthy."], improvements: ["Confirm it with the MindAR compiler preview and a real print test."], metrics };
  if (reasons.length <= 2) return { grade: "Y", label: "Good", reasons, improvements: [...improvements, "Check the compiler’s feature distribution before publishing."], metrics };
  return { grade: "R", label: "Poor", reasons, improvements: [...improvements, "Replace this target before relying on it for a customer gift."], metrics };
}
