# Requirements and status

| Area | Implementation and verification |
| --- | --- |
| Signage compatibility | Reuse the Content Library, published playlists, existing devices, group and schedule resolver, and widget zones. The local end-to-end test covers a standard playlist and a normal image alongside the broadcast. Physical groups, layout zones and scheduled handoff need acceptance tests. |
| Live content | Ant Media only. Reusable profiles, approved application, stream ID, Auto/WebRTC/HLS, auth from profile, audio, volume, fit/fill/stretch, reconnection, HLS fallback, adaptive HLS filename and an optional workspace image. Existing RTSP remains on the existing content path. |
| Player | Self-hosted assets, muted autoplay by default, aspect modes, bounded retries, stall detection, teardown, fallback image/standby and optional HLS where the approved profile permits it. |
| Security | TLS, scoped assignment checks, workspace roles, app-issued short-lived play tokens, blocked cross-workspace resources, no server-side probing outside profile scope, CSP and fixed paths. Deploy the playback and management network ACLs described in [Deployment](DEPLOYMENT.md). |
| Diagnostics | Opt-in interval, bounded retention, device/playback status, resolution, browser RTC stats, reconnect count and last playing time. Device CPU and RAM are displayed from upstream telemetry where available. HLS probe reports MIME, response status, CORS, stream and sample segment reachability, manifest codec declarations and DNS/TLS errors. |
| Performance controls | WebRTC/HLS selection, audio, downscaling display fit, HLS adaptive manifest selection, stats sampling and retention. Browser hardware decoding and WebRTC quality selection are browser/AMS controlled. Background preloading of live sessions is not exposed. |
| Unsupported choices | Fallback playlists/video, TURN credential provisioning, authenticated HLS refresh, fixed WebRTC quality tiers, native Android SDK playback and companion integration require their own implementation or acceptance evidence. |
| Dev and release | SQLite, local mock with randomized dummy test credentials, native Linux HTTPS lab, package locks, automated tests, SBOM, docs and production cutover plan. Media and production compatibility require separate authorization and validation. |

The acceptance criteria and latency targets are in [on-premises testing](ON_PREMISES_TESTING.md).
