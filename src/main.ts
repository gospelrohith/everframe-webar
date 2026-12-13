import "./styles.css";
import { MindARManager } from "./ar/MindARManager";
import { CameraManager } from "./camera/CameraManager";
import { AnalyticsService } from "./services/AnalyticsService";
import { GiftService } from "./services/GiftService";
import type { PublicGift, TrackingState } from "./types";

const appRoot = requireAppRoot();

function requireAppRoot(): HTMLElement {
  const root = document.querySelector<HTMLElement>("#app");
  if (!root) throw new Error("Application root is missing.");
  return root;
}

function getGiftId(): string | undefined {
  const match = window.location.pathname.match(/^\/g\/([a-zA-Z0-9_-]{4,80})\/?$/);
  return match?.[1];
}

function textElement<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text: string): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = text;
  return element;
}

function button(className: string, text: string): HTMLButtonElement {
  const element = document.createElement("button");
  element.className = className;
  element.type = "button";
  element.textContent = text;
  return element;
}

class GiftExperience {
  private readonly root = document.createElement("main");
  private gift: PublicGift | undefined;
  private analytics: AnalyticsService | undefined;
  private ar: MindARManager | undefined;
  private readonly arLayer = document.createElement("div");
  private readonly status = document.createElement("p");
  private readonly soundButton = button("sound-button hidden", "🔊 Tap for sound");
  private readonly debugEnabled = new URLSearchParams(window.location.search).get("debug") === "1" && isDevelopmentHost();

  async mount(id: string): Promise<void> {
    this.renderLoading();
    try {
      this.gift = await new GiftService().getPublicGift(id);
      this.analytics = new AnalyticsService(id);
      this.analytics.track("gift_opened");
      this.renderWelcome(this.gift);
    } catch (error) {
      this.renderError(error instanceof Error ? error.message : "This memory is unavailable.");
    }
  }

  private renderLoading(): void {
    this.root.className = "landing";
    this.root.replaceChildren(textElement("p", "eyebrow", "YOUR MEMORY"), textElement("h1", "title", "Preparing something special…"));
    appRoot.replaceChildren(this.root);
  }

  private renderWelcome(gift: PublicGift): void {
    const greeting = gift.recipientName ? `For ${gift.recipientName}` : "A memory for you";
    const start = button("primary-button", "Start camera");
    start.addEventListener("click", () => void this.begin());
    this.root.className = `landing theme-${gift.theme}`;
    this.root.replaceChildren(
      textElement("p", "eyebrow", greeting),
      textElement("h1", "title", "Your memory"),
      textElement("p", "subtitle", gift.message || "Bring your camera toward the photo."),
      start,
      textElement("p", "quiet-note", "Camera images stay on your device. Nothing is recorded or uploaded."),
    );
    appRoot.replaceChildren(this.root);
  }

  private async begin(): Promise<void> {
    if (!this.gift || this.ar?.isRunning) return;
    this.renderCameraShell("Allow camera access when asked.");
    try {
      const camera = new CameraManager();
      await camera.requestRearCameraPermission();
      this.status.textContent = "Point your camera at the photo.";
      this.analytics?.track("camera_started");
      this.ar = new MindARManager(this.arLayer, {
        onTrackingState: (state) => this.onTrackingState(state),
        onTargetFound: () => this.analytics?.track("target_detected"),
        onVideoPlaying: () => this.analytics?.track("video_started"),
        onVideoCompleted: () => this.analytics?.track("video_completed"),
        onError: (message) => this.showTransientError(message),
      });
      await this.ar.start(this.gift);
    } catch (error) {
      this.analytics?.track("ar_error", { message: error instanceof Error ? error.message.slice(0, 120) : "unknown" });
      this.renderError(error instanceof Error ? error.message : "We could not start this memory.", true);
    }
  }

  private renderCameraShell(message: string): void {
    this.root.className = "camera-shell";
    this.arLayer.className = "ar-layer";
    this.status.className = "tracking-status";
    this.status.textContent = message;
    this.soundButton.classList.add("hidden");
    this.soundButton.onclick = () => void this.enableSound();
    const header = document.createElement("header");
    header.className = "camera-header";
    header.append(textElement("p", "eyebrow", "YOUR MEMORY"), this.status);
    const guide = document.createElement("div");
    guide.className = "scan-guide";
    guide.setAttribute("aria-hidden", "true");
    this.root.replaceChildren(this.arLayer, guide, header, this.soundButton);
    appRoot.replaceChildren(this.root);
  }

  private onTrackingState(state: TrackingState): void {
    if (state === "found") {
      this.status.textContent = "Memory found ✨";
      this.soundButton.classList.remove("hidden");
    } else if (state === "grace") {
      this.status.textContent = "Hold the photo in view…";
    } else if (state === "lost") {
      this.status.textContent = "Point your camera at the photo.";
    }
    if (this.debugEnabled) this.renderDebug(state);
  }

  private async enableSound(): Promise<void> {
    const enabled = await this.ar?.enableSound();
    if (enabled) {
      this.soundButton.textContent = "🔊 Sound on";
      this.analytics?.track("sound_enabled");
    } else {
      this.showTransientError("Your browser needs another tap before sound can play.");
    }
  }

  private renderDebug(state: TrackingState): void {
    let panel = this.root.querySelector<HTMLElement>(".debug-panel");
    if (!panel) {
      panel = document.createElement("aside");
      panel.className = "debug-panel";
      this.root.append(panel);
    }
    const connection = navigator.connection?.effectiveType ?? "unknown";
    panel.textContent = `debug · tracking: ${state} · network: ${connection} · WebGL: active`;
  }

  private showTransientError(message: string): void {
    this.status.textContent = message;
    window.setTimeout(() => {
      if (this.ar?.isRunning) this.status.textContent = "Point your camera at the photo.";
    }, 4_000);
  }

  private renderError(message: string, canRetry = false): void {
    this.ar?.dispose();
    this.ar = undefined;
    const actions: Node[] = [];
    if (canRetry) {
      const retry = button("primary-button", "Try again");
      retry.addEventListener("click", () => void this.begin());
      actions.push(retry);
    }
    this.root.className = "landing error-screen";
    this.root.replaceChildren(
      textElement("p", "eyebrow", "WE NEED YOUR HELP"),
      textElement("h1", "title", "This memory needs a moment."),
      textElement("p", "subtitle", message),
      ...actions,
      textElement("p", "quiet-note", "Use a current version of Chrome, Safari, Samsung Internet, or another modern Chromium browser."),
    );
    appRoot.replaceChildren(this.root);
  }
}

function isDevelopmentHost(): boolean {
  return location.hostname === "localhost" || location.hostname === "127.0.0.1";
}

const giftId = getGiftId();
if (giftId) {
  void new GiftExperience().mount(giftId);
} else if (location.pathname === "/admin" || location.pathname === "/admin/") {
  void import("./admin").then(({ mountAdmin }) => mountAdmin(appRoot));
} else {
  appRoot.replaceChildren(
    textElement("main", "landing", "Open a permanent gift link in the form /g/ABC123."),
  );
}
