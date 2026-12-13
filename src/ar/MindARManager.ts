import * as THREE from "three";
import type { GiftTarget, PublicGift, TrackingState } from "../types";
import { ARVideo } from "./ARVideo";
import { TrackingSmoother } from "./TrackingSmoother";

type MindARAnchor = {
  group: THREE.Group;
  onTargetFound?: () => void;
  onTargetLost?: () => void;
};

type MindARInstance = {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.Camera;
  addAnchor(index: number): MindARAnchor;
  start(): Promise<void>;
  stop(): void;
};

interface MindARModule {
  MindARThree: new (options: Record<string, unknown>) => MindARInstance;
}

export interface ARCallbacks {
  onTrackingState: (state: TrackingState) => void;
  onTargetFound: (target: GiftTarget) => void;
  onVideoPlaying: (target: GiftTarget) => void;
  onVideoCompleted: (target: GiftTarget) => void;
  onError: (message: string) => void;
}

/** Owns MindAR, Three.js, all video textures, and the camera stream lifecycle. */
export class MindARManager {
  private engine: MindARInstance | undefined;
  private videos: ARVideo[] = [];
  private smoothers: TrackingSmoother[] = [];
  private animationRunning = false;

  constructor(private readonly container: HTMLElement, private readonly callbacks: ARCallbacks) {}

  async start(gift: PublicGift): Promise<void> {
    if (!gift.targets.length || !gift.targetSetUrl) throw new Error("This memory is still being prepared.");
    const { MindARThree } = (await import("mind-ar/dist/mindar-image-three.prod.js")) as MindARModule;
    const engine = new MindARThree({
      container: this.container,
      imageTargetSrc: gift.targetSetUrl,
      maxTrack: 1,
      // MindAR's Three integration defaults to the environment (rear) camera.
      uiLoading: "no",
      uiScanning: "no",
      uiError: "no",
      filterMinCF: 0.001,
      filterBeta: 1000,
      missTolerance: 5,
      warmupTolerance: 5,
    });
    this.engine = engine;
    engine.renderer.outputEncoding = THREE.sRGBEncoding;
    engine.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

    for (const target of gift.targets) this.attachTarget(engine, target);
    try {
      await engine.start();
      this.animationRunning = true;
      engine.renderer.setAnimationLoop(() => engine.renderer.render(engine.scene, engine.camera));
    } catch (error) {
      this.dispose();
      throw error instanceof Error ? error : new Error("The AR camera could not start.");
    }
  }

  async enableSound(): Promise<boolean> {
    const results = await Promise.all(this.videos.map((video) => video.video.enableSound()));
    return results.some(Boolean);
  }

  dispose(): void {
    this.animationRunning = false;
    if (this.engine) {
      this.engine.renderer.setAnimationLoop(null);
      this.engine.stop();
      this.engine.renderer.dispose();
    }
    this.smoothers.forEach((smoother) => smoother.dispose());
    this.videos.forEach((video) => video.dispose());
    this.smoothers = [];
    this.videos = [];
    this.engine = undefined;
    this.container.replaceChildren();
  }

  get isRunning(): boolean {
    return this.animationRunning;
  }

  private attachTarget(engine: MindARInstance, target: GiftTarget): void {
    const anchor = engine.addAnchor(target.index);
    const arVideo = new ARVideo(target, {
      onPlaying: () => this.callbacks.onVideoPlaying(target),
      onEnded: () => this.callbacks.onVideoCompleted(target),
      onError: this.callbacks.onError,
    });
    anchor.group.add(arVideo.group);
    const smoother = new TrackingSmoother(arVideo.group, arVideo.material, (state) => {
      this.callbacks.onTrackingState(state);
      if (state === "lost") arVideo.video.pause();
    });
    anchor.onTargetFound = () => {
      smoother.found();
      this.callbacks.onTargetFound(target);
      void arVideo.video.playMuted();
    };
    anchor.onTargetLost = () => smoother.lost();
    this.videos.push(arVideo);
    this.smoothers.push(smoother);
  }
}
