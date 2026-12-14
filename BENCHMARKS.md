# Performance measurements

Browser verification displays a 960 × 540 simulated stream generated at 5 FPS and confirms decoded
video becomes visible. On the Windows development host, headless Chrome reported 1,153 ms, 1,180 ms
and 1,114 ms from navigation to first visible mock video across three runs. The player samples frame
progress on a one-second interval. This is a functional test of the player. It provides no real media-server
startup, quality, bandwidth, CPU, hardware decoder, or glass-to-glass baseline.

For staging measurements, render a clock or frame counter at the source and film both the source
and display in one high-frame-rate recording. Sample elapsed time from visible source to visible
display at least 30 times after warmup. Repeat separately for wired, Wi-Fi, each resolution/frame
rate and each fallback configuration. Record median and p95 with settings, device model, WebView,
AMS version, decoder, packet loss, jitter, bitrate and concurrent display count. Compare
peak and steady-state CPU/RAM, reconnect counts and frame drops after 24 and 72 hours.

The dashboard reports WebRTC network RTT for the selected pair when available. Use the capture
procedure for glass-to-glass measurements. Record them separately.
