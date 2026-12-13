export type AnalyticsEvent =
  | "gift_opened"
  | "camera_started"
  | "target_detected"
  | "video_started"
  | "video_completed"
  | "sound_enabled"
  | "ar_error";

export class AnalyticsService {
  constructor(private readonly giftId: string) {}

  track(event: AnalyticsEvent, metadata: Record<string, string | number | boolean> = {}): void {
    void fetch(`/api/gifts/${encodeURIComponent(this.giftId)}/events`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ event, metadata }),
      keepalive: true,
    }).catch(() => undefined);
  }
}
