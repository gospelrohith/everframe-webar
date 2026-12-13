export interface DeviceCapabilities {
  secureContext: boolean;
  camera: boolean;
  webgl: boolean;
}

export function getDeviceCapabilities(): DeviceCapabilities {
  const canvas = document.createElement("canvas");
  return {
    secureContext: window.isSecureContext,
    camera: Boolean(navigator.mediaDevices?.getUserMedia),
    webgl: Boolean(canvas.getContext("webgl2") || canvas.getContext("webgl")),
  };
}
