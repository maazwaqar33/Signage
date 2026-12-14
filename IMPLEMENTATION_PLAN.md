# Implementation and verification

1. **Completed**

   Pinned the upstream sources, inspected the public admin/player implementation and integrated the
   official browser SDK using the existing ScreenTinker widget transport.
2. **Completed**

   Added the native Linux lab and scoped content and preview APIs, profile configuration, retry lifecycle, bounded HLS probe,
   optional image fallback, centralized playback reports and additive SQLite migration.
3. **Verified locally**

   Exercised a dummy broadcast through the real application and an authenticated device payload.
   See [TESTING.md](TESTING.md) and [SECURITY_REPORT.md](SECURITY_REPORT.md) for exact evidence.
4. **Pending deployment verification**

   Run licensed WebRTC and Community/Enterprise HLS on staging. Verify required firewall paths, CAs,
   HLS segments, failover, browser hardware behavior, installed Android WebViews and long-run stability.
5. **Conditional**

   If target WebViews cannot deliver reliable playback, prototype the official Android SDK in the
   upstream player and rerun the same acceptance matrix. Consider a companion only if the actual
   installation cannot be updated and its kiosk or signage controller can own app transitions.
