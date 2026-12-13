export interface VideoManagerCallbacks {
  onPlaying: () => void;
  onEnded: () => void;
  onError: (message: string) => void;
}

export class VideoManager {
  readonly element: HTMLVideoElement;

  constructor(source: string, poster: string | undefined, callbacks: VideoManagerCallbacks) {
    const video = document.createElement("video");
    video.src = source;
    video.poster = poster ?? "";
    video.loop = true;
    video.muted = true;
    video.defaultMuted = true;
    video.playsInline = true;
    video.preload = "metadata";
    video.crossOrigin = "anonymous";
    video.setAttribute("playsinline", "");
    video.setAttribute("webkit-playsinline", "");
    video.addEventListener("playing", callbacks.onPlaying, { once: true });
    video.addEventListener("ended", callbacks.onEnded);
    video.addEventListener("error", () => callbacks.onError("The video could not be played. Please check your connection."));
    this.element = video;
  }

  async playMuted(): Promise<void> {
    this.element.muted = true;
    try {
      await this.element.play();
    } catch {
      // A visible Tap to play fallback is offered by the UI; AR tracking continues.
    }
  }

  async enableSound(): Promise<boolean> {
    this.element.muted = false;
    try {
      await this.element.play();
      return true;
    } catch {
      this.element.muted = true;
      return false;
    }
  }

  pause(): void {
    this.element.pause();
  }

  dispose(): void {
    this.element.pause();
    this.element.removeAttribute("src");
    this.element.load();
  }
}
