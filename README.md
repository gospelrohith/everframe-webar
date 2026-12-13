# Everframe WebAR

Everframe is a WebAR living-photo platform: a permanent QR link opens a mobile camera experience and maps a muted video inside a tracked printed photograph. It deliberately starts with the working core—photo target → rear camera → image tracking → bounded video—before optional decorative effects.

## What is implemented

- Vite/TypeScript mobile client with permission UX, secure-context/WebGL checks, rear-camera request, target-loss grace period, sound opt-in, error recovery, and local-only debug mode (`?debug=1` on localhost).
- MindAR/Three.js image tracking with a pinned compatible Three version, `VideoTexture` disposal, aspect-preserving cover crop, and rectangular frame masking through exact plane geometry.
- Fastify/PostgreSQL API, stable `/g/:publicId` links, SVG/1400px PNG QR generation, signed cookie sessions, CSRF double-submit checks, rate limits, CORS, security headers, and parameterized SQL.
- Admin flow at `/admin`: sign in, create a permanent draft, upload target/video, run browser target compilation, attach the mapping, download QR, then publish.
- Byte-signature uploads, server-side `ffprobe`, duration/dimension limits, original preservation, and FFmpeg H.264/AAC 1080p/720p/480p renditions plus a poster.

## Local setup

1. Install Node **20 LTS** and FFmpeg/FFprobe. Node 24 is not a supported build host for MindAR 1.2.5’s obsolete native `canvas` transitive dependency.
2. Copy `.env.example` to `.env` and replace every placeholder, especially `COOKIE_SECRET` and the bootstrap password.
3. Create PostgreSQL database/user, then run `npm ci` and `npm run db:migrate`.
4. Run the API with `npm run dev:api` and the client with `npm run dev`.
5. Open `http://localhost:5173/admin`, sign in with the bootstrap credentials, make a gift, and print the original target image before testing `/g/<id>` on a phone.

For the current Node 24 Windows development environment only, `npm install --ignore-scripts` builds the browser package. It skips MindAR’s unused native canvas install, but should not be treated as a production deployment recipe. Use Node 20 LTS in CI/production and run the test matrix in [docs/TESTING.md](docs/TESTING.md).

## Commands

```sh
npm run dev          # Vite client
npm run dev:api      # API watch mode
npm run db:migrate   # ordered SQL migrations
npm run build        # strict type check + production bundle
npm test             # fast automated tests
```

## Crucial deployment condition

Camera access needs HTTPS (localhost is the development exception). Configure the CDN to permit CORS `GET, HEAD` from the app origin for `delivery/` and `target-data/`; do not expose `original/`. See [operations](docs/OPERATIONS.md), [API reference](docs/API.md), [browser limitations](docs/LIMITATIONS.md), and the [architecture decision](docs/ADR-001-webar-core.md).
