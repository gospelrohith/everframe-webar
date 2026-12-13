# Verification plan and results

## Automated checks completed in this workspace

- `npm run build` passed after strict TypeScript checking and a Vite production build.
- The build exposed and corrected the MindAR/modern-Three incompatibility by pinning Three.js 0.151.3.
- The current environment is Node 24 on Windows. Normal `npm ci` cannot build MindAR’s old transitive native `canvas` package because no Node-24 binary/Cairo headers are available. Browser build verification completed using `npm install --ignore-scripts`; deploy with Node 20 LTS and repeat clean CI checks.

No Android/iPhone, printed target, HTTPS origin, PostgreSQL, S3 bucket, FFmpeg worker, or production CDN was available in this workspace. Those acceptance criteria are intentionally **not claimed as passed**.

## Required real-device matrix before publishing any gift

| Scenario | Android Chrome | iPhone Safari | Samsung Internet | Result to record |
| --- | --- | --- | --- | --- |
| HTTPS / camera allow / deny / revoke | required | required | required | camera selection and recovery |
| Bright, low light, glare | required | required | recommended | detection stability/time |
| fronto-parallel, 45°, distance, motion | required | required | recommended | frame alignment/jitter |
| partial cover, target loss/recovery | required | required | recommended | grace/pause behavior |
| portrait, landscape, square print | required | required | recommended | aperture/border accuracy |
| slow / offline-after-load network | required | required | recommended | rendition/poster error UX |
| muted start / tap sound / video finish | required | required | recommended | autoplay/audio outcome |

Record device model, OS, browser version, network, print dimensions, target image, illuminance if available, cold/warm page load, recognition time, video first-frame time, dropped frames/FPS if measured, and observed failure. Do not label a performance budget as achieved until representative measurements exist.

## Initial budgets to benchmark, not promises

| Metric | Budget | Interpretation |
| --- | --- | --- |
| initial non-AR app | < 150 KB gzip target | excludes lazy AR engine |
| AR engine transfer | measure per CDN/device | current MindAR bundle is substantial; cache it |
| camera startup | measure on real phones | permission and hardware dependent |
| recognition / video first frame | measure per print/device/network | not universal SLAs |
| frame rate/memory | inspect during 2-minute scan | tracking stability outranks decorative effects |

## Security checklist

- [x] parameterized database queries, UUID/public-ID validation, fixed allowlists
- [x] signed HttpOnly session cookie, scrypt password hashing, CSRF token, CORS, Helmet, route rate limits
- [x] file stream byte cap, signature check, FFprobe validation, no client filename trust, no shell command construction
- [x] API stores no camera frames and does not expose debug UI in production
- [ ] production isolation, malware scanning, S3 policy, secret rotation, DAST, dependency remediation, and external review still required
