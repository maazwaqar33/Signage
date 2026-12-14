# Test and verification

From `server/`, run:

```powershell
$env:ST_LIVE_TEST_BROWSER = 'C:\Program Files\Google\Chrome\Application\chrome.exe'
node --test test/live-broadcast.test.js test/live-broadcast-e2e.test.js
node scripts/security-scan.js
```

The test uses temporary SQLite and localhost only. It exercises first startup and schema setup,
workspace JWT handling, form validation, content and playlist publication, device assignment and
authenticated Socket.IO delivery, scoped session access, diagnostics filtering, revocation and basic
regression of ordinary image items. The browser portion uses headless Chrome to verify local assets,
the preview form and mock video rendering. Set `ST_LIVE_TEST_BROWSER` to an installed Chromium
binary to include that check.

The recovery test covers teardown before fallback and rejects obsolete transport callbacks. HLS
tests use fixture manifests and verify that only an approved variant and segment are requested. The
tests do not connect to any production system.

The focused regression set completed 40 tests with zero failures. It includes the Live Broadcast
tests, frontend API contract, and existing HLS and RTSP regressions. Headless Chrome rendered mock
video both inside the original ScreenTinker player and through the admin preview. The independent
upstream API and scale-out suites require `better-sqlite3` for their test fixtures. That optional
native package did not install in the Windows Node environment used here. The application and
the passing tests used ScreenTinker's supported `node:sqlite` driver.

The Android debug APK was built and checked with `apksigner`. See [ANDROID_BUILD.md](ANDROID_BUILD.md).

The Compose app and proxy started successfully. Verified HTTPS responses using the generated
development CA for the health endpoint, player and locally hosted Ant Media bundle. The fixture
seeder created a dummy published playlist, device and private browser enrollment link.

Licensed live Ant Media media, actual HLS playback, physical devices, and long-run performance
require the [on-premises tests](ON_PREMISES_TESTING.md).
