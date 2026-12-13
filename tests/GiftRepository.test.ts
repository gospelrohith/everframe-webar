import { describe, expect, it } from "vitest";
import { GiftRepository } from "../server/services/GiftRepository";

describe("public gift mapping", () => {
  it("maps only delivery and target-set URLs into a recipient response", async () => {
    const responses = [
      { rows: [{ id: "gift-id", public_id: "AB12CD", recipient_name: "Ari", sender_name: null, message: "Hello", ending_message: null, theme: "family", second_surprise_label: null, target_set_url: "https://media.example/target-data/a.mind", audio_url: null, surprise_url: null }], rowCount: 1 },
      { rows: [{ id: "target-id", target_index: 0, target_aspect_ratio: "1.5", video_aspect_ratio: "1.777778", opening_x: "0.5", opening_y: "0.333333", opening_width: "1", opening_height: "0.666667", opening_rotation: "0", video_url: "https://media.example/delivery/a-720.mp4", poster_url: "https://media.example/delivery/a.jpg", video_sources: [{ url: "https://media.example/delivery/a-480.mp4", width: 854, height: 480, label: "480p" }] }], rowCount: 1 },
    ];
    const pool = { query: async () => responses.shift() };
    const gift = await new GiftRepository(pool as never).getPublicGift("AB12CD");
    expect(gift).toMatchObject({ id: "AB12CD", targetSetUrl: "https://media.example/target-data/a.mind", targets: [{ videoUrl: "https://media.example/delivery/a-720.mp4", opening: { x: 0.5 } }] });
    expect(gift?.targets[0].videoSources).toHaveLength(1);
  });
});
