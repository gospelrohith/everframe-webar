# Browser limits and customer-safe behavior

- Camera access needs HTTPS and a user decision. Users can deny or revoke it; no site can force permission.
- The app asks for the rear camera (`environment`) but browser/device camera selection is not guaranteed. Other camera apps can block access.
- Tracking depends on the print matching the target, light, focus, image feature distribution, distance, angle, occlusion, and device performance. It cannot be guaranteed in every condition.
- Mobile browsers may block audible autoplay. Video begins muted with `playsinline`; sound is enabled only after the visible tap. A failed `play()` does not stop tracking.
- Safari/Chrome can pause/reclaim camera/video work in a background tab, on low battery, under memory pressure, or on an interrupted system permission flow. Resume by returning to the page and re-scanning.
- WebGL can be unavailable, disabled, or lost. The product displays a customer-safe error rather than debug internals.
- The browser app shell may be cached by a service worker in a future enhancement, but this core intentionally does **not** cache large videos. Offline target recognition is therefore not promised.
- The present implementation accurately clips rectangular apertures. A non-rectangular physical opening requires a tested alpha/stencil mask artifact and must not be approximated by an oversized plane.

Supported target: current Android Chrome, iPhone Safari, Samsung Internet, and current Chromium desktop browsers. Unsupported/unknown environments should be treated as best-effort only.

Privacy: camera frames remain in the browser and are not posted to the API. Analytics stores only an allowlisted event name, gift ID, timestamp, and small non-identifying metadata; do not add device fingerprinting or camera-frame capture.
