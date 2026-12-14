# On-premises acceptance checklist

- [ ] Inventory and back up the deployed server, SQLite, uploads, encryption material, display configs and signed APK.
- [ ] Stage this branch on an isolated host with separate DNS, trusted HTTPS and a restricted AMS media origin.
- [ ] Start a dummy publisher. Verify Community/Enterprise HLS and authorized Enterprise WebRTC. Validate expired and invalid playback credentials and inaccessible management endpoints.
- [ ] Pair a browser and one Android signage display. Verify the installed APK's widget rendering, muted autoplay, optional audio, portrait and landscape, and full-screen and zoned playback.
- [ ] Publish a playlist containing ordinary image/video and a Live Broadcast. Assign it to the test display, group and schedule in turn. Verify transition and cleanup, then revoke the assignment and confirm playback stops.
- [ ] Check wired LAN, Wi-Fi, internal DNS, DNS by host name, and certificate chain from the actual devices and backend. Test concurrent displays across both networks.
- [ ] Interrupt network, stop/restart the publisher, restart the media server and reboot the display. Verify automatic recovery, fallback image and optional HLS behavior. Verify that disabling fallback leaves only the selected primary route and standby behavior.
- [ ] Record quality at 720p and 1080p and 30 FPS. Try 60 FPS where supported. Compare dropped frames, packet loss, bitrate, CPU, memory and thermal behavior over 24 and 72 hours.
- [ ] Measure actual glass-to-glass delay against the staging source using [BENCHMARKS.md](BENCHMARKS.md).
- [ ] Diagnose the existing HLS issue from the authorized VLAN with the actual standard/adaptive manifest and sample segment. Preserve redacted response, TLS and codec evidence.
- [ ] If WebView fails, trial a native build on an isolated lab device. Check APK signing and version before any update. Repeat networking, recovery, quality and playlist tests for the replacement path.
- [ ] Rehearse rollback against disposable staging data before expanding the cohort.

Proposed thresholds are 300–800 ms on wired LAN and 500–1,500 ms on Wi-Fi, up to 1080p at stable
30 FPS, 60 FPS where hardware permits, and no routine operator interaction or dedicated GPU with
compatible pass-through. Record measured results and agree on final thresholds before rollout.
