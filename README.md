# Poser 0.0.2

A local portrait reference camera for iPhone. Use the top chevron in Camera for framing, transforms, and sound controls. The left thumbnail opens References and the thumbnail beside the shutter opens Gallery. Change layout and colors in src/camera.css and src/style.css, camera controls in src/main.tsx, library and gallery presentation in their respective TSX files, and temporary icon geometry in scripts/icons.mjs. Run `node scripts/icons.mjs` after changing the icons. Version comes from package.json. For subsequent updates use `npm version patch --no-git-tag-version` and commit the updated lockfile.

## Start on Windows

Use Node 22.13 or newer, Git, and Tailscale signed in on the PC and both phones. Enable MagicDNS and HTTPS for the tailnet. Confirm private Serve access is allowed. Only people and devices allowed by the tailnet access rules should have access. There is no photo server.

From PowerShell in this checkout run

```powershell
.\start-server.bat
```

This installs locked dependencies, builds, then starts the private service. Keep the console open while installing and updating. The launcher checks TCP usage, nearby project launchers and Tailscale configuration before the first publication. It prefers HTTPS 7443 and loopback 7790, trying higher free numbers through 7999 only on initial setup. For the preferred pair it runs `tailscale serve --bg --https=7443 http://127.0.0.1:7790`. It checks the proxy configuration and both health endpoints before printing the URL. No Funnel, public hosting, inbound firewall rule or LAN binding is needed. Stop Node with Ctrl+C. The private Serve configuration remains.

1. Open the **printed URL** in Safari on each phone. Use Share → Add to Home Screen and launch the installed copy while still connected. Wait for Offline ready. Reload and verify a cold launch with the PC off before relying on it. Each installation needs its own cache.
2. Keep using the same address and installation. Treat Safari, the installed app and each phone as separate storage. They may not share data. Import photos or take a reference, then tap it to open the camera. Use two fingers to scale and turn, drag to move, lock to hold alignment and hold the eye button to hide. Adjust opacity with the slider. Cutout and Outline are generated together locally on first use. Try a closer portrait if detection fails.
3. The shutter saves a clean JPEG to Gallery. Wait for persistence before closing. If saving fails, keep the page open to retry or export the in-memory file. Tap a thumbnail to compare or select circles for multi-file sharing. Choose Save Image(s) in the system sheet when available. Check Photos yourself. If sharing is unavailable, use smaller selections or individual downloads.
4. Clearing site data, deleting an installation or storage eviction can erase photos. Export regularly. Neither the laptop nor another phone holds a backup. Removing a reference is blocked until linked photos are deleted. The original imported file stays in IndexedDB. Alignment previews use up to 1600 px, segmentation up to 768 px. Imports depend on the browser decoder including HEIC support.
5. The app requests a high-resolution video stream. Actual output is limited by the live frame and selected crop. Reconnect requests a lower resolution for compatibility. Hardware zoom, exposure, focus and continuous torch depend on reported capabilities and settings. Lock alignment for tap focus when supported. Still flash and physical volume shutter are unsupported. Level needs orientation permission. Voice only starts with an available local English (US) browser speech pack and processLocally support. Say “capture”. Sounds are suppressed while listening. Touch and timer work separately.

## Update and recover

Run `.\update-app.bat` in PowerShell. It pulls fast-forward only when a tracking branch exists, runs npm ci and builds into a staging directory. The previous working build remains in .previous after replacement. Restart the launcher for server changes. Open the app online and choose Apply update when no shots or imports are pending. Close other copies before updating. Keep the laptop on until the update finishes.

Keep **origin.json** private and backed up beside the project, outside dist. Preserve it when moving checkouts. Never delete it to work around an error. A new hostname, protocol or port can strand the old photo library. If status cannot be read, check Tailscale login, CLI availability, MagicDNS and HTTPS, then inspect `tailscale status --json` and `tailscale serve status --json` locally. Never post those outputs publicly. If a port is busy, stop only a known duplicate Poser instance. If publication was interrupted after the file was written, compare its host, https and local fields against the full Serve configuration. Restore the original device name and exact private proxy only after confirming the route is unused and belongs to Poser. For example, use the preferred command above only if both ports match the file. Never reset Serve or overwrite another app. Retry the launcher. If origin.json is lost, restore its backup before launching. If a build swap was interrupted and dist is missing, rename .previous to dist before restarting.

## Development and verification

```powershell
npm ci
npm run dev
# For production checks with installed Chrome
npm run build
npm test
npm run test:browser
```

Use localhost for desktop development. Browser checks start a temporary loopback static server on an OS-assigned port and never call Tailscale. They use a deterministic generated green stream, an opaque magenta overlay, mixed batch imports, an offline NASA test portrait, direct downloaded JPEG pixel checks, simulated interruption, cancellation, rapid shots, comparison, multiple selection, a simulated service worker update, persistence, denied access and a request audit. No microphone is used in the test. The browser test checks for foreign requests and non-GET traffic. It cannot certify OS speech behavior. Unit tests cover framing, transforms, mask boundaries, timers, storage migration, link protection, write failure and fixture-only port selection. See [device checks](DEVICE-TESTS.md) for the outstanding physical work.

Workbox 7.4.1 requests an older glob. The project overrides only its glob dependency to 15.0.5. Remove the override when Workbox supports a patched release directly. Keep npm optional dependencies enabled because esbuild uses its platform package with the fallback install script disabled.

## Bundled software and fixtures

Google MediaPipe Tasks Vision 0.10.22-rc.20250304 supplies the JS runtime and SIMD and non-SIMD WASM files copied from npm at development/build time. The [Selfie Segmenter float16 v1 model](https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/1/selfie_segmenter.tflite) is unmodified, stored as public/person.tflite, SHA-256 191ac9529ae506ee0beefa6b2c945a172dab9d07d1e802a290a4e4038226658b. Both use [Apache 2.0](public/Apache-2.0.txt). See [third-party notices](public/Notices.txt). The shell and model are precached locally. User files use IndexedDB and blob URLs, outside the service worker cache.

The test-only [NASA photograph of Eileen Collins](https://scikit-image.org/docs/stable/api/skimage.data.html#skimage.data.astronaut) is public domain, from scikit-image v0.24.0. It is excluded from production assets.
