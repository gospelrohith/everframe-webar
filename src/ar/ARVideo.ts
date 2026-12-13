import * as THREE from "three";
import type { GiftTarget } from "../types";
import { VideoManager, type VideoManagerCallbacks } from "../video/VideoManager";

export class ARVideo {
  readonly group = new THREE.Group();
  readonly material: THREE.MeshBasicMaterial;
  readonly video: VideoManager;
  private readonly geometry: THREE.PlaneGeometry;
  private readonly texture: THREE.VideoTexture;

  constructor(target: GiftTarget, callbacks: VideoManagerCallbacks) {
    this.video = new VideoManager(selectVideoSource(target), target.posterUrl, callbacks);
    this.texture = new THREE.VideoTexture(this.video.element);
    this.texture.encoding = THREE.sRGBEncoding;
    this.texture.minFilter = THREE.LinearFilter;
    this.texture.magFilter = THREE.LinearFilter;
    this.texture.generateMipmaps = false;
    const openingAspect = target.opening.width / target.opening.height;
    if (target.videoAspectRatio > openingAspect) {
      const visibleWidth = openingAspect / target.videoAspectRatio;
      this.texture.repeat.set(visibleWidth, 1);
      this.texture.offset.set((1 - visibleWidth) / 2, 0);
    } else if (target.videoAspectRatio < openingAspect) {
      const visibleHeight = target.videoAspectRatio / openingAspect;
      this.texture.repeat.set(1, visibleHeight);
      this.texture.offset.set(0, (1 - visibleHeight) / 2);
    }

    // The rectangle itself is the clip: pixels never render outside the physical opening.
    this.geometry = new THREE.PlaneGeometry(target.opening.width, target.opening.height);
    this.material = new THREE.MeshBasicMaterial({ map: this.texture, toneMapped: false, transparent: true });
    const mesh = new THREE.Mesh(this.geometry, this.material);
    mesh.position.set(target.opening.x, target.opening.y, 0.002);
    mesh.rotation.z = target.opening.rotation;
    this.group.add(mesh);
  }

  dispose(): void {
    this.video.dispose();
    this.texture.dispose();
    this.material.dispose();
    this.geometry.dispose();
  }
}

function selectVideoSource(target: GiftTarget): string {
  const sources = target.videoSources;
  if (!sources?.length) return target.videoUrl;
  const connection = navigator.connection;
  const lowData = connection?.saveData || connection?.effectiveType === "slow-2g" || connection?.effectiveType === "2g";
  const desiredWidth = lowData ? 480 : Math.min(1080, Math.max(720, Math.ceil(innerWidth * devicePixelRatio)));
  return [...sources].sort((a, b) => Math.abs(a.width - desiredWidth) - Math.abs(b.width - desiredWidth))[0]?.url ?? target.videoUrl;
}
