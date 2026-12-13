# API reference

All JSON request endpoints reject malformed fields with `400`; public endpoints intentionally return no database/storage internals.

## Public

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/health` | load-balancer health response |
| `GET` | `/api/gifts/:publicId` | published gift, target set, target/video mappings only |
| `POST` | `/api/gifts/:publicId/events` | allowlisted privacy-minimal event (`gift_opened`, `camera_started`, `target_detected`, `video_started`, `video_completed`, `sound_enabled`, `ar_error`) |
| `GET` | `/g/:publicId` | client route; permanent QR destination |

## Admin

Call `GET /api/csrf` first. Send its `csrfToken` in `X-CSRF-Token` for every mutation; authenticated routes also require the `everframe_session` HttpOnly cookie.

| Method | Path | Body / output |
| --- | --- | --- |
| `POST` | `/api/auth/login` | `{ email, password }`; creates a 12-hour session |
| `POST` | `/api/auth/logout` | destroys current session |
| `GET` | `/api/admin/gifts` | gift summaries |
| `POST` | `/api/admin/gifts` | recipient/sender/message/theme; returns draft and immutable public ID |
| `PATCH` | `/api/admin/gifts/:id/status` | `draft`, `published`, `deactivated`, or `archived` |
| `POST` | `/api/admin/gifts/:id/media` | multipart `kind` + `file`: `target_original`, `video_original`, `voice`, `target_set` |
| `POST` | `/api/admin/gifts/:id/targets` | compiled set and the target/media/opening mapping |
| `GET` | `/api/admin/gifts/:publicId/qr.png` | 1400px print PNG |
| `GET` | `/api/admin/gifts/:publicId/qr.svg` | SVG QR |

`video_original` processing returns IDs for the source, 1080p/720p/480p deliveries, and poster. The target mapping requires all delivery IDs and selects 720p as the default relationship; the browser chooses a rendition based on viewport/DPR and `Save-Data`/very slow-network hints.

## Database

`gifts.public_id` is the permanent public contract. `media` records immutable object keys and SHA-256 checksums; `target_sets` records compiler version and a target-source fingerprint. `gift_targets` maps each tracking index to a frame opening, while `target_video_variants` maps adaptive deliveries. Migrations live in [`server/db/migrations/001_initial.sql`](../server/db/migrations/001_initial.sql).

Opening coordinates use MindAR target units. The target width is `1`; its height is target image `height / width`. The default full-photo opening is centred at `(.5, height / 2)`.
