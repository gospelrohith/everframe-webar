# Deployment, media, backup, and migration

## Deployment

1. Build client with Node 20 LTS: `npm ci && npm run build`.
2. Deploy the Fastify image to Railway, Render, Fly.io, or an equivalent container service with FFmpeg and FFprobe present. Start with `npm run start:api` after `npm run db:migrate` has succeeded.
3. Serve the same HTTPS custom domain through a CDN/reverse proxy. Set `APP_ORIGIN` and `PUBLIC_APP_ORIGIN` to its exact `https://` origin. Add a proxy health check to `/health`.
4. Provision PostgreSQL with TLS and least-privilege application credentials. Back up before applying schema migrations.
5. Provision a private S3-compatible bucket. Permit CDN origin access only; publish only the `delivery/` and `target-data/` prefixes through `MEDIA_PUBLIC_BASE_URL`. Never publicize `original/`.
6. Configure bucket CORS for the app origin: `GET, HEAD`, no credentials, with `Range` exposed/allowed for media seeking. Configure CDN byte-range support, `Cache-Control` passthrough, and content-type preservation.
7. Use a separate, unprivileged FFmpeg worker/container in production. It needs a read-only executable filesystem, a bounded temporary volume, CPU/memory quotas, and no shell access from user inputs.

Rollback is an image/config rollback; never roll PostgreSQL backward automatically. Migrations must be additive or have a tested forward repair. Do a canary gift scan after deploy.

## Required environment variables

Use `.env.example` as the canonical list. Secrets belong in the deployment secret store, never in Git or client variables. Rotate S3 keys and cookie secret under a planned session-invalidating maintenance window. `MAX_*` settings are server-side hard limits; tune them only with worker capacity planning.

## Media workflow

```text
untrusted upload → byte signature → size cap → ffprobe → original/ immutable
  video → isolated FFmpeg → delivery/{1080,720,480}.mp4 + poster.jpg → CDN
  target image → browser MindAR compiler → target-data/targets.mind → CDN
```

The server does not overwrite originals. Reprocessing creates new immutable delivery objects and updates database mappings only after inspection. Production should run media processing asynchronously through a queue; the synchronous route is deliberately bounded for this working core and must be moved to a queue before accepting large/concurrent traffic.

## Backup and restore (3-2-1)

- **Daily** encrypted PostgreSQL logical backup; retain 35 daily, 12 monthly backups.
- **Daily** object inventory/checksum export and replication of all prefixes to a second S3-compatible account/provider; retain according to product retention policy.
- **Quarterly** restore rehearsal into an isolated account: restore database, restore a sampled object set, compare SHA-256, open an existing `/g/:publicId`, and scan its QR.

Restore order: freeze writes → restore database → restore `original/`, `delivery/`, and `target-data/` keys exactly → validate checksums → point CDN origin → test public IDs. Never regenerate public IDs during recovery.

## Vendor exit plan

Export PostgreSQL with `pg_dump --format=custom`; bulk-copy objects preserving keys and metadata; compare inventory SHA-256 values; restore into another PostgreSQL and S3-compatible endpoint; switch server `S3_*` and `MEDIA_PUBLIC_BASE_URL`; verify a statistically meaningful gift/QR sample; then cut traffic. Since QR codes target the app’s stable domain—not a storage URL—no reprint is required. Cloudflare R2 is S3-compatible, but its exact API compatibility matrix should be reviewed before relying on non-core operations.

## Production launch checklist

- [ ] HTTPS, domain, HSTS, CORS and CDN range requests verified.
- [ ] Restore rehearsal passed; alarms cover API, DB, storage, and worker failures.
- [ ] Real Android Chrome and iPhone Safari matrix passed for real printed targets.
- [ ] Target quality reviewer approved every publishable target.
- [ ] `npm audit`, lockfile review, secret scan, and penetration/security review completed.
- [ ] Original access policy checked; no credentials or debug panel exposed.
- [ ] Error monitoring, rate-limit alerts, and privacy/support pages are live.
