# ADR 001 — portable WebAR core

**Status:** accepted for the validated software build; real-device validation remains required before release.

## Context and research findings

The product needs browser-based image tracking, rear-camera access, video mapped exactly to an opening, and a permanent public URL. Camera APIs require a secure context and permission. `facingMode: "environment"` expresses a rear-camera preference, but the browser can still reject it or choose a different device. Muted inline video is the only dependable autoplay starting point; sound requires a user gesture.

MindAR’s official material supports image tracking and direct Three.js integration. Its target compiler extracts feature points before runtime, avoiding a costly compile on a recipient’s device. However, its GitHub project’s visible recent commits are from 2022. It is MIT licensed, but this is a material maintenance risk.

## Decision

Use these components behind explicit seams:

| Concern | Choice | Why | Risk / mitigation |
| --- | --- | --- | --- |
| Image tracking | MindAR 1.2.5 | Portable browser image tracking and a browser target compiler | Maintenance risk; `MindARManager` is the only adapter that knows MindAR. Pin compatible Three.js 0.151.3 and evaluate alternatives before major releases. |
| Rendering | Three.js 0.151.3 | `VideoTexture`, scene ownership, deterministic resource disposal | MindAR 1.2.5 imports removed Three APIs in newer Three releases; version is intentionally pinned. |
| Video boundary | Plane geometry sized to `opening` + cover UV crop | Pixels cannot render outside a rectangular physical opening; no oversized overlay | Non-rectangular apertures need a future alpha/stencil-mask extension, not a fake approximation. |
| Client | Vite + strict TypeScript | Small entry bundle and lazy-loaded AR engine | AR runtime is a substantial device-dependent download. |
| API | Fastify + PostgreSQL | Parameterized SQL, portable relational data, predictable request limits | PostgreSQL extensions `pgcrypto` and `citext` are required. |
| Storage | S3-compatible object storage | Original/delivery separation, provider exit path | Bucket exposure must only publish `delivery/` and `target-data/`; originals stay private. |
| Media | FFmpeg/FFprobe subprocesses with argument arrays | Validates/probes inputs and creates H.264/AAC MP4 renditions | Run in a dedicated, unprivileged worker/container in production. |

## Reused projects and licenses

- [MindAR](https://github.com/hiukim/mind-ar-js) — MIT. Its official docs say it supports direct Three.js image tracking; activity must be rechecked at each release because the project is not currently fast-moving.
- [Three.js](https://github.com/mrdoob/three.js) — MIT. Active official WebGL renderer and `VideoTexture` project.
- [Fastify](https://github.com/fastify/fastify) — MIT. Actively maintained Node HTTP framework.
- [AWS SDK for JavaScript](https://github.com/aws/aws-sdk-js-v3) — Apache-2.0. Used only through the S3 protocol adapter.
- [node-qrcode](https://github.com/soldair/node-qrcode) — MIT. Generates SVG and print-resolution PNG QR codes.

No source was copied from these projects; they are installed dependencies. Run `npm audit` in CI and pin/review lockfile changes.

## Consequences

- Stable QR codes resolve to `/g/:publicId`; no QR includes a CDN or storage URL.
- A tracking target has a normalized width of 1.0. Opening `x`/`y` identify its centre; full-target opening is `{ x: .5, y: targetHeight/2, width: 1, height: targetHeight }`, where `targetHeight = imageHeight / imageWidth`.
- The app refuses unsupported/insecure environments and never claims camera, sound, or frame-rate guarantees.
- This ADR accepts an engine substitution cost in return for a working open-source browser core today.
