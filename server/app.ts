import crypto from "node:crypto";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import cookie from "@fastify/cookie";
import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import multipart from "@fastify/multipart";
import rateLimit from "@fastify/rate-limit";
import fastifyStatic from "@fastify/static";
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from "fastify";
import type { Pool } from "pg";
import { z } from "zod";
import type { AppConfig } from "./config";
import { createPool } from "./db/pool";
import { AuthService } from "./services/AuthService";
import { GiftRepository } from "./services/GiftRepository";
import { createDeliveryRendition } from "./services/MediaProcessor";
import { ObjectStore } from "./services/ObjectStore";
import { renderQr } from "./services/QrService";
import { assessTargetBasics } from "./services/TargetQualityService";
import { inspectUpload, removeInspectedUpload, type UploadCategory } from "./services/UploadInspector";

const sessionCookie = "everframe_session";
const csrfCookie = "everframe_csrf";
const themes = ["love", "birthday", "wedding", "anniversary", "family", "graduation", "travel", "friendship", "general"] as const;
const eventNames = ["gift_opened", "camera_started", "target_detected", "video_started", "video_completed", "sound_enabled", "ar_error"] as const;

interface AppDependencies { pool?: Pool; }

export async function buildApp(config: AppConfig, dependencies: AppDependencies = {}): Promise<FastifyInstance> {
  const app = Fastify({ logger: config.NODE_ENV === "production" ? true : { transport: { target: "pino-pretty" } }, bodyLimit: config.MAX_VIDEO_BYTES + 128 * 1024 });
  const pool = dependencies.pool ?? createPool(config);
  const gifts = new GiftRepository(pool);
  const auth = new AuthService(pool);
  const store = new ObjectStore(config);

  await app.register(cookie, { secret: config.COOKIE_SECRET, hook: "onRequest" });
  await app.register(helmet, { contentSecurityPolicy: config.NODE_ENV === "production" ? undefined : false, crossOriginEmbedderPolicy: false });
  await app.register(cors, { origin: config.APP_ORIGIN, credentials: true, methods: ["GET", "POST", "PATCH"] });
  await app.register(rateLimit, { global: true, max: 180, timeWindow: "1 minute" });
  await app.register(multipart, { limits: { files: 1, fileSize: config.MAX_VIDEO_BYTES, fields: 8, parts: 10 } });

  app.addHook("onClose", async () => { if (!dependencies.pool) await pool.end(); });
  app.setErrorHandler((error, _request, reply) => {
    const known = error as { statusCode?: number; message?: string };
    const status = known.statusCode && known.statusCode < 500 ? known.statusCode : 500;
    if (status >= 500) app.log.error(error);
    reply.status(status).send({ error: status >= 500 ? "Something went wrong. Please try again." : known.message ?? "Invalid request." });
  });

  app.get("/health", async () => ({ status: "ok" }));
  app.get("/api/csrf", async (_request, reply) => ({ csrfToken: issueCsrf(reply, config) }));

  app.get("/api/gifts/:publicId", { config: { rateLimit: { max: 60, timeWindow: "1 minute" } } }, async (request, reply) => {
    const { publicId } = z.object({ publicId: z.string().regex(/^[A-Za-z0-9_-]{6,32}$/) }).parse(request.params);
    const gift = await gifts.getPublicGift(publicId);
    if (!gift) return reply.status(404).send({ error: "Gift not found." });
    return reply.header("Cache-Control", "private, max-age=60").send(gift);
  });

  app.post("/api/gifts/:publicId/events", { config: { rateLimit: { max: 80, timeWindow: "1 minute" } } }, async (request, reply) => {
    const { publicId } = z.object({ publicId: z.string().regex(/^[A-Za-z0-9_-]{6,32}$/) }).parse(request.params);
    const body = z.object({ event: z.enum(eventNames), metadata: z.record(z.union([z.string().max(160), z.number().finite(), z.boolean()])).default({}) }).parse(request.body);
    const accepted = await gifts.recordEvent(publicId, body.event, body.metadata);
    return reply.status(accepted ? 202 : 404).send();
  });

  app.post("/api/auth/login", { config: { rateLimit: { max: 5, timeWindow: "15 minutes" } } }, async (request, reply) => {
    assertCsrf(request);
    const body = z.object({ email: z.string().email(), password: z.string().min(1).max(1024) }).parse(request.body);
    const session = await auth.authenticate(body.email, body.password);
    if (!session) return reply.status(401).send({ error: "Invalid email or password." });
    reply.setCookie(sessionCookie, session.token, secureCookieOptions(config));
    return reply.send({ csrfToken: issueCsrf(reply, config) });
  });

  app.post("/api/auth/logout", async (request, reply) => {
    assertCsrf(request);
    await auth.logout(request.cookies[sessionCookie]);
    reply.clearCookie(sessionCookie, { path: "/" });
    return reply.status(204).send();
  });

  app.get("/api/admin/gifts", async (request) => {
    await requireAdmin(request, auth);
    return gifts.listAdminGifts();
  });

  app.post("/api/admin/gifts", async (request, reply) => {
    const user = await requireAdmin(request, auth);
    assertCsrf(request);
    const body = z.object({ recipientName: z.string().trim().max(160).optional(), senderName: z.string().trim().max(160).optional(), message: z.string().trim().max(4_000).optional(), theme: z.enum(themes).default("general") }).parse(request.body);
    const gift = await gifts.createGift(body, user.userId);
    return reply.status(201).send(gift);
  });

  app.patch("/api/admin/gifts/:id/status", async (request, reply) => {
    await requireAdmin(request, auth);
    assertCsrf(request);
    const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
    const { status } = z.object({ status: z.enum(["draft", "published", "deactivated", "archived"]) }).parse(request.body);
    const changed = await gifts.setGiftStatus(id, status);
    return reply.status(changed ? 204 : 404).send();
  });

  app.get("/api/admin/gifts/:publicId/qr.:format", async (request, reply) => {
    await requireAdmin(request, auth);
    const { publicId, format } = z.object({ publicId: z.string().regex(/^[A-Za-z0-9_-]{6,32}$/), format: z.enum(["png", "svg"]) }).parse(request.params);
    const target = new URL(`/g/${publicId}`, config.PUBLIC_APP_ORIGIN).toString();
    const qr = await renderQr(target, format);
    return reply.header("Content-Type", qr.contentType).header("Cache-Control", "private, no-store").send(qr.body);
  });

  app.post("/api/admin/gifts/:id/media", async (request, reply) => {
    await requireAdmin(request, auth);
    assertCsrf(request);
    const { id: giftId } = z.object({ id: z.string().uuid() }).parse(request.params);
    const part = await request.file();
    if (!part) return reply.status(400).send({ error: "A file is required." });
    const kindField = part.fields.kind;
    const kindValue = !Array.isArray(kindField) && kindField?.type === "field" ? kindField.value : "";
    const kind = z.enum(["target_original", "video_original", "voice", "target_set"]).safeParse(kindValue);
    if (!kind.success) return reply.status(400).send({ error: "Unsupported media kind." });
    const category = categoryFor(kind.data);
    const maximum = category === "image" ? config.MAX_IMAGE_BYTES : category === "mind" ? config.MAX_IMAGE_BYTES : config.MAX_VIDEO_BYTES;
    const inspected = await inspectUpload(part.file, category, maximum, config.FFPROBE_PATH, config.MAX_VIDEO_SECONDS);
    try {
      const prefix = kind.data === "target_original" || kind.data === "video_original" || kind.data === "voice" ? "original" : "target-data";
      const objectKey = `${prefix}/${giftId}/${crypto.randomUUID()}`;
      const objectUrl = await store.putFile(objectKey, inspected.filePath, inspected.contentType, kind.data === "target_set" ? "public, max-age=31536000, immutable" : "private, no-store");
      const publicUrl = kind.data === "target_set" ? objectUrl : null;
      const stored = await pool.query<{ id: string }>(
        `INSERT INTO media (gift_id, kind, object_key, public_url, content_type, bytes, width, height, duration_seconds, checksum_sha256)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING id`,
        [giftId, mediaKindFor(kind.data), objectKey, publicUrl, inspected.contentType, inspected.bytes, inspected.width ?? null, inspected.height ?? null, inspected.durationSeconds ?? null, inspected.sha256],
      );
      const mediaId = stored.rows[0].id;
      if (kind.data === "target_original") {
        const report = assessTargetBasics({ width: inspected.width ?? 0, height: inspected.height ?? 0, bytes: inspected.bytes });
        return reply.status(201).send({ mediaId, quality: report, width: inspected.width, height: inspected.height });
      }
      if (kind.data === "video_original") {
        const rendition = await createDeliveryRendition(inspected, config.FFMPEG_PATH);
        const posterKey = `delivery/${giftId}/${crypto.randomUUID()}-poster.jpg`;
        const deliveryKeys = rendition.deliveries.map((delivery) => `delivery/${giftId}/${crypto.randomUUID()}-${delivery.label}.mp4`);
        const [deliveryUrls, posterUrl] = await Promise.all([
          Promise.all(rendition.deliveries.map((delivery, index) => store.putFile(deliveryKeys[index], delivery.filePath, "video/mp4", "public, max-age=31536000, immutable"))),
          store.putFile(posterKey, rendition.posterPath, "image/jpeg", "public, max-age=31536000, immutable"),
        ]);
        const delivery = await Promise.all(rendition.deliveries.map(async (renditionFile, index) => {
          const dimensions = scaledDimensions(inspected.width ?? 0, inspected.height ?? 0, Number.parseInt(renditionFile.label, 10));
          const details = await stat(renditionFile.filePath);
          const result = await pool.query<{ id: string }>(
            `INSERT INTO media (gift_id, kind, object_key, public_url, content_type, bytes, width, height, duration_seconds, checksum_sha256)
             VALUES ($1, 'video_delivery', $2, $3, 'video/mp4', $4, $5, $6, $7, $8) RETURNING id`,
            [giftId, deliveryKeys[index], deliveryUrls[index], details.size, dimensions.width, dimensions.height, inspected.durationSeconds ?? null, await checksumFile(renditionFile.filePath)],
          );
          return { id: result.rows[0].id, url: deliveryUrls[index], label: renditionFile.label };
        }));
        const posterDetails = await stat(rendition.posterPath);
        const poster = await pool.query<{ id: string }>(
          `INSERT INTO media (gift_id, kind, object_key, public_url, content_type, bytes, width, height, checksum_sha256)
           VALUES ($1, 'poster', $2, $3, 'image/jpeg', $4, $5, $6, $7) RETURNING id`,
          [giftId, posterKey, posterUrl, posterDetails.size, inspected.width ?? null, inspected.height ?? null, await checksumFile(rendition.posterPath)],
        );
        const preferred = delivery.find((item) => item.label === "720p") ?? delivery[0];
        return reply.status(201).send({ mediaId, deliveryMediaId: preferred.id, deliveryMediaIds: delivery.map((item) => item.id), posterMediaId: poster.rows[0].id, deliveryUrls: delivery.map((item) => item.url), posterUrl, width: inspected.width, height: inspected.height });
      }
      return reply.status(201).send({ mediaId, url: publicUrl });
    } finally {
      await removeInspectedUpload(inspected);
    }
  });

  app.post("/api/admin/gifts/:id/targets", async (request, reply) => {
    await requireAdmin(request, auth);
    assertCsrf(request);
    const { id: giftId } = z.object({ id: z.string().uuid() }).parse(request.params);
    const body = z.object({
      targetSetMediaId: z.string().uuid(), compilerVersion: z.string().regex(/^mind-ar@\d+\.\d+\.\d+$/),
      targets: z.array(z.object({ targetOriginalMediaId: z.string().uuid(), videoDeliveryMediaId: z.string().uuid(), videoDeliveryMediaIds: z.array(z.string().uuid()).min(1).max(3), posterMediaId: z.string().uuid().optional(), targetAspectRatio: z.number().positive(), videoAspectRatio: z.number().positive(), qualityReport: z.object({ grade: z.enum(["G", "Y", "R"]), label: z.enum(["Excellent", "Good", "Poor"]), reasons: z.array(z.string().max(300)).max(8), improvements: z.array(z.string().max(300)).max(8), metrics: z.object({ contrast: z.number().finite(), sharpness: z.number().finite(), featureDensity: z.number().min(0).max(1), blankCells: z.number().int().min(0).max(16), blockiness: z.number().finite() }) }).optional(), opening: z.object({ x: z.number().min(-1).max(2), y: z.number().min(-1).max(2), width: z.number().positive().max(1), height: z.number().positive().max(1), rotation: z.number().min(-Math.PI).max(Math.PI) }) })).min(1).max(5),
    }).parse(request.body);
    const mediaIds = [...new Set([body.targetSetMediaId, ...body.targets.flatMap((target) => [target.targetOriginalMediaId, target.videoDeliveryMediaId, ...target.videoDeliveryMediaIds, target.posterMediaId].filter(Boolean))])];
    const ownership = await pool.query<{ id: string; kind: string; checksum_sha256: string }>("SELECT id, kind, checksum_sha256 FROM media WHERE gift_id = $1 AND id = ANY($2::uuid[])", [giftId, mediaIds]);
    if (ownership.rowCount !== mediaIds.length) return reply.status(400).send({ error: "Every media item must belong to this gift." });
    const kinds = new Map(ownership.rows.map((row) => [row.id, row.kind]));
    if (kinds.get(body.targetSetMediaId) !== "target_set") return reply.status(400).send({ error: "A compiled target set is required." });
    for (const target of body.targets) {
      if (!target.videoDeliveryMediaIds.includes(target.videoDeliveryMediaId) || kinds.get(target.targetOriginalMediaId) !== "target_original" || kinds.get(target.videoDeliveryMediaId) !== "video_delivery" || target.videoDeliveryMediaIds.some((id) => kinds.get(id) !== "video_delivery") || (target.posterMediaId && kinds.get(target.posterMediaId) !== "poster")) {
        return reply.status(400).send({ error: "Target media references have incorrect kinds." });
      }
    }
    const fingerprint = crypto.createHash("sha256").update(body.targets.map((target) => ownership.rows.find((row) => row.id === target.targetOriginalMediaId)?.checksum_sha256).join(":"), "utf8").digest("hex");
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const set = await client.query<{ id: string }>(
        `INSERT INTO target_sets (gift_id, compiled_media_id, source_fingerprint, compiler_version)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (gift_id, source_fingerprint, compiler_version) DO UPDATE SET compiled_media_id = EXCLUDED.compiled_media_id
         RETURNING id`, [giftId, body.targetSetMediaId, fingerprint, body.compilerVersion],
      );
      await client.query("DELETE FROM gift_targets WHERE gift_id = $1", [giftId]);
      for (const [index, target] of body.targets.entries()) {
        const insertedTarget = await client.query<{ id: string }>(
          `INSERT INTO gift_targets (gift_id, target_set_id, target_index, target_original_media_id, video_delivery_media_id, poster_media_id, target_aspect_ratio, video_aspect_ratio, opening_x, opening_y, opening_width, opening_height, opening_rotation, quality_grade, quality_report)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15::jsonb) RETURNING id`,
          [giftId, set.rows[0].id, index, target.targetOriginalMediaId, target.videoDeliveryMediaId, target.posterMediaId ?? null, target.targetAspectRatio, target.videoAspectRatio, target.opening.x, target.opening.y, target.opening.width, target.opening.height, target.opening.rotation, target.qualityReport?.grade ?? null, target.qualityReport ? JSON.stringify(target.qualityReport) : null],
        );
        for (const mediaId of [...new Set(target.videoDeliveryMediaIds)]) {
          await client.query("INSERT INTO target_video_variants (gift_target_id, media_id) VALUES ($1, $2)", [insertedTarget.rows[0].id, mediaId]);
        }
      }
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
    return reply.status(201).send({ targetCount: body.targets.length });
  });

  if (config.NODE_ENV === "production") {
    const clientRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../dist");
    await app.register(fastifyStatic, { root: clientRoot, wildcard: false });
    app.get("/*", async (_request, reply) => reply.sendFile("index.html"));
  }
  return app;
}

async function requireAdmin(request: FastifyRequest, auth: AuthService): Promise<{ userId: string }> {
  const session = await auth.getSession(request.cookies[sessionCookie]);
  if (!session) throw appError(401, "Please sign in to continue.");
  return session;
}

function assertCsrf(request: FastifyRequest): void {
  const header = request.headers["x-csrf-token"];
  const token = Array.isArray(header) ? header[0] : header;
  if (!token || token !== request.cookies[csrfCookie] || token.length < 32) throw appError(403, "Invalid request token. Refresh and try again.");
}

function issueCsrf(reply: FastifyReply, config: AppConfig): string {
  const token = crypto.randomBytes(32).toString("base64url");
  reply.setCookie(csrfCookie, token, { path: "/", httpOnly: false, sameSite: "strict", secure: config.NODE_ENV === "production", maxAge: 12 * 60 * 60 });
  return token;
}

function secureCookieOptions(config: AppConfig) {
  return { path: "/", httpOnly: true, sameSite: "lax" as const, secure: config.NODE_ENV === "production", maxAge: 12 * 60 * 60 };
}

function appError(statusCode: number, message: string): Error & { statusCode: number } {
  return Object.assign(new Error(message), { statusCode });
}

function categoryFor(kind: "target_original" | "video_original" | "voice" | "target_set"): UploadCategory {
  return kind === "target_original" ? "image" : kind === "video_original" ? "video" : kind === "voice" ? "audio" : "mind";
}

function mediaKindFor(kind: "target_original" | "video_original" | "voice" | "target_set") {
  return kind;
}

function scaledDimensions(width: number, height: number, maximumHeight: number): { width: number; height: number } {
  if (!width || !height) return { width: 0, height: 0 };
  const scale = Math.min(1, maximumHeight / height);
  return { width: Math.max(2, Math.floor((width * scale) / 2) * 2), height: Math.max(2, Math.floor((height * scale) / 2) * 2) };
}

async function checksumFile(filePath: string): Promise<string> {
  const hash = crypto.createHash("sha256");
  await new Promise<void>((resolve, reject) => {
    const stream = createReadStream(filePath);
    stream.on("data", (chunk: string | Buffer) => { hash.update(chunk); });
    stream.on("error", reject);
    stream.on("end", resolve);
  });
  return hash.digest("hex");
}
