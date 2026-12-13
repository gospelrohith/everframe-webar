import { getDeviceCapabilities } from "./DeviceCapabilities";

/**
 * Checks compatibility and obtains a user-gesture-bound rear-camera permission.
 * MindAR subsequently owns the actual stream so there is only one rendering pipeline.
 */
export class CameraManager {
  assertSupported(): void {
    const capabilities = getDeviceCapabilities();
    if (!capabilities.secureContext) throw new Error("Camera access requires HTTPS (or localhost during development).");
    if (!capabilities.camera) throw new Error("This browser does not provide camera access.");
    if (!capabilities.webgl) throw new Error("This browser does not support the graphics needed for this memory.");
  }

  async requestRearCameraPermission(): Promise<void> {
    this.assertSupported();
    let stream: MediaStream | undefined;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: { ideal: "environment" },
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        },
      });
    } catch (error) {
      if (error instanceof DOMException && error.name === "NotAllowedError") {
        throw new Error("Camera access was not allowed. Enable it in your browser settings and try again.");
      }
      throw new Error("We could not start the rear camera. Try closing other camera apps and retry.");
    } finally {
      stream?.getTracks().forEach((track) => track.stop());
    }
  }
}
