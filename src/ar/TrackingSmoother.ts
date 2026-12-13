import type { Group, Material } from "three";
import type { TrackingState } from "../types";

/** Avoids target-loss flicker without moving the anchor itself (MindAR owns its pose). */
export class TrackingSmoother {
  private timer: number | undefined;
  private state: TrackingState = "scanning";

  constructor(
    private readonly content: Group,
    private readonly material: Material & { opacity: number; transparent: boolean },
    private readonly onStateChange: (state: TrackingState) => void,
    private readonly graceMs = 550,
  ) {
    this.material.transparent = true;
    this.material.opacity = 0;
    this.content.visible = false;
  }

  found(): void {
    window.clearTimeout(this.timer);
    this.content.visible = true;
    this.material.opacity = 1;
    this.setState("found");
  }

  lost(): void {
    if (this.state === "grace" || this.state === "lost") return;
    this.setState("grace");
    this.timer = window.setTimeout(() => {
      this.material.opacity = 0;
      this.content.visible = false;
      this.setState("lost");
    }, this.graceMs);
  }

  dispose(): void {
    window.clearTimeout(this.timer);
  }

  private setState(state: TrackingState): void {
    this.state = state;
    this.onStateChange(state);
  }
}
