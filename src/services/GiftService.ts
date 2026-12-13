import type { PublicGift } from "../types";

export class GiftService {
  async getPublicGift(id: string): Promise<PublicGift> {
    const response = await fetch(`/api/gifts/${encodeURIComponent(id)}`, {
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(12_000),
    });
    if (response.status === 404) throw new Error("This gift link is no longer available.");
    if (!response.ok) throw new Error("We could not load this memory. Please try again.");
    return (await response.json()) as PublicGift;
  }
}
