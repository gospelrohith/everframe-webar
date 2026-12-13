import QRCode from "qrcode";

export async function renderQr(targetUrl: string, format: "png" | "svg"): Promise<{ contentType: string; body: string | Buffer }> {
  const options = { errorCorrectionLevel: "M" as const, margin: 4, width: 1400, color: { dark: "#000000", light: "#FFFFFFFF" } };
  if (format === "svg") return { contentType: "image/svg+xml", body: await QRCode.toString(targetUrl, { ...options, type: "svg" }) };
  return { contentType: "image/png", body: await QRCode.toBuffer(targetUrl, { ...options, type: "png" }) };
}
