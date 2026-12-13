import crypto from "node:crypto";
import type { Pool } from "pg";
import type { PublicGift, Theme } from "../../src/types";

interface GiftRow {
  id: string;
  public_id: string;
  recipient_name: string | null;
  sender_name: string | null;
  message: string | null;
  ending_message: string | null;
  theme: Theme;
  second_surprise_label: string | null;
  target_set_url: string | null;
  audio_url: string | null;
  surprise_url: string | null;
}

interface TargetRow {
  id: string;
  target_index: number;
  target_aspect_ratio: string;
  video_aspect_ratio: string;
  opening_x: string;
  opening_y: string;
  opening_width: string;
  opening_height: string;
  opening_rotation: string;
  video_url: string;
  poster_url: string | null;
  video_sources: Array<{ url: string; width: number; height: number; label: string }> | null;
}

export interface AdminGiftSummary {
  id: string;
  publicId: string;
  recipientName: string | null;
  status: string;
  theme: Theme;
  targets: number;
  updatedAt: string;
}

export interface CreateGiftInput {
  recipientName?: string;
  senderName?: string;
  message?: string;
  theme: Theme;
}

export class GiftRepository {
  constructor(private readonly pool: Pool) {}

  async getPublicGift(publicId: string): Promise<PublicGift | undefined> {
    const giftResult = await this.pool.query<GiftRow>(
      `SELECT g.id, g.public_id, g.recipient_name, g.sender_name, g.message, g.ending_message, g.theme,
              g.second_surprise_label, target_set_media.public_url AS target_set_url,
              voice_media.public_url AS audio_url, surprise_media.public_url AS surprise_url
       FROM gifts g
       LEFT JOIN LATERAL (
         SELECT m.public_url FROM target_sets ts
         JOIN media m ON m.id = ts.compiled_media_id
         WHERE ts.gift_id = g.id ORDER BY ts.created_at DESC LIMIT 1
       ) target_set_media ON TRUE
       LEFT JOIN LATERAL (
         SELECT public_url FROM media WHERE gift_id = g.id AND kind = 'voice' ORDER BY created_at DESC LIMIT 1
       ) voice_media ON TRUE
       LEFT JOIN media surprise_media ON surprise_media.id = g.second_surprise_media_id
       WHERE g.public_id = $1 AND g.status = 'published'`,
      [publicId],
    );
    const gift = giftResult.rows[0];
    if (!gift?.target_set_url) return undefined;
    const targetResult = await this.pool.query<TargetRow>(
      `SELECT gt.id, gt.target_index, gt.target_aspect_ratio, gt.video_aspect_ratio,
              gt.opening_x, gt.opening_y, gt.opening_width, gt.opening_height, gt.opening_rotation,
              video.public_url AS video_url, poster.public_url AS poster_url, variants.video_sources
       FROM gift_targets gt
       JOIN media video ON video.id = gt.video_delivery_media_id
       LEFT JOIN media poster ON poster.id = gt.poster_media_id
       LEFT JOIN LATERAL (
         SELECT json_agg(json_build_object('url', m.public_url, 'width', m.width, 'height', m.height, 'label', m.height::text || 'p') ORDER BY m.width) AS video_sources
         FROM target_video_variants tv JOIN media m ON m.id = tv.media_id
         WHERE tv.gift_target_id = gt.id
       ) variants ON TRUE
       WHERE gt.gift_id = $1
       ORDER BY gt.target_index`,
      [gift.id],
    );
    if (!targetResult.rows.length || targetResult.rows.some((target) => !target.video_url)) return undefined;
    return {
      id: gift.public_id,
      recipientName: gift.recipient_name ?? undefined,
      senderName: gift.sender_name ?? undefined,
      message: gift.message ?? undefined,
      endingMessage: gift.ending_message ?? undefined,
      theme: gift.theme,
      targetSetUrl: gift.target_set_url,
      audioUrl: gift.audio_url ?? undefined,
      secondSurprise: gift.surprise_url && gift.second_surprise_label ? { label: gift.second_surprise_label, url: gift.surprise_url } : undefined,
      targets: targetResult.rows.map((target) => ({
        id: target.id,
        index: target.target_index,
        targetAspectRatio: Number(target.target_aspect_ratio),
        videoAspectRatio: Number(target.video_aspect_ratio),
        videoUrl: target.video_url,
        videoSources: target.video_sources ?? undefined,
        posterUrl: target.poster_url ?? undefined,
        opening: {
          x: Number(target.opening_x),
          y: Number(target.opening_y),
          width: Number(target.opening_width),
          height: Number(target.opening_height),
          rotation: Number(target.opening_rotation),
        },
      })),
    };
  }

  async recordEvent(publicId: string, event: string, metadata: Record<string, unknown>): Promise<boolean> {
    const result = await this.pool.query(
      `INSERT INTO analytics_events (gift_id, event_name, metadata)
       SELECT id, $2::varchar, $3::jsonb FROM gifts WHERE public_id = $1 AND status = 'published'`,
      [publicId, event, JSON.stringify(metadata)],
    );
    return result.rowCount === 1;
  }

  async listAdminGifts(): Promise<AdminGiftSummary[]> {
    const result = await this.pool.query<{
      id: string; public_id: string; recipient_name: string | null; status: string; theme: Theme; targets: string; updated_at: Date;
    }>(
      `SELECT g.id, g.public_id, g.recipient_name, g.status, g.theme, count(gt.id)::text AS targets, g.updated_at
       FROM gifts g LEFT JOIN gift_targets gt ON gt.gift_id = g.id
       GROUP BY g.id ORDER BY g.updated_at DESC`,
    );
    return result.rows.map((row) => ({
      id: row.id,
      publicId: row.public_id,
      recipientName: row.recipient_name,
      status: row.status,
      theme: row.theme,
      targets: Number(row.targets),
      updatedAt: row.updated_at.toISOString(),
    }));
  }

  async createGift(input: CreateGiftInput, userId: string): Promise<AdminGiftSummary> {
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const publicId = createPublicId();
      try {
        const result = await this.pool.query<{
          id: string; public_id: string; recipient_name: string | null; status: string; theme: Theme; updated_at: Date;
        }>(
          `INSERT INTO gifts (public_id, recipient_name, sender_name, message, theme, created_by)
           VALUES ($1, $2, $3, $4, $5, $6)
           RETURNING id, public_id, recipient_name, status, theme, updated_at`,
          [publicId, input.recipientName ?? null, input.senderName ?? null, input.message ?? null, input.theme, userId],
        );
        const row = result.rows[0];
        return { id: row.id, publicId: row.public_id, recipientName: row.recipient_name, status: row.status, theme: row.theme, targets: 0, updatedAt: row.updated_at.toISOString() };
      } catch (error) {
        if (!isUniqueViolation(error) || attempt === 3) throw error;
      }
    }
    throw new Error("Could not allocate a unique permanent gift ID.");
  }

  async setGiftStatus(id: string, status: "draft" | "published" | "deactivated" | "archived"): Promise<boolean> {
    const result = await this.pool.query("UPDATE gifts SET status = $2 WHERE id = $1", [id, status]);
    return result.rowCount === 1;
  }
}

function createPublicId(): string {
  return crypto.randomBytes(9).toString("base64url");
}

function isUniqueViolation(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && (error as { code: string }).code === "23505";
}
