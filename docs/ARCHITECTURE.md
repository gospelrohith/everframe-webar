# Architecture

```text
Printed photo ── QR ──> https://gift-domain/g/AB12CD
                              │
                              ├─ GET public gift mapping (PostgreSQL)
                              │       └─ target-set + video CDN URLs
                              │
                              └─ Mobile client
                                  ├─ permission/compatibility gate
                                  ├─ MindAR adapter ── rear camera (local only)
                                  ├─ Three.js VideoTexture ── rectangular aperture
                                  └─ privacy-minimal event POSTs

Admin /admin ── cookie + CSRF ──> Fastify API ──> PostgreSQL
                                    │       │
                                    │       └─ S3-compatible storage
                                    │           original/ (private, immutable)
                                    │           delivery/ (CDN public)
                                    │           target-data/ (CDN public)
                                    │
                                    └─ FFprobe + FFmpeg isolated worker
                                         validate → 1080p / 720p / 480p → poster
```

The public API returns a single compiled target set and independent target/video mappings. `MindARManager` starts a single AR engine/camera stream; it does not create a camera per target. When the tracker loses a target, `TrackingSmoother` holds it briefly, then fades and pauses the attached video. The tracker’s pose is never interpolated by application code, which avoids transform conflicts and perceived lag.

`ARVideo` uses a geometry exactly the size of the configured rectangular aperture. It applies UV cover cropping when video and aperture aspect ratios differ, so the video is never stretched or rendered over the physical border.

## Project layout

```text
src/ar/                  MindAR adapter, video plane, loss smoothing
src/camera/              browser capability and permission gate
src/video/               one video element per target/video texture
src/services/            public gift and analytics clients
src/admin.ts             admin login, upload, compile, publish flow
server/services/         auth, storage, upload inspection, FFmpeg, QR
server/db/migrations/    portable PostgreSQL schema
docs/                    architecture, ops, limitations, testing
tests/                   fast automated unit tests
```
