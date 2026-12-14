# Troubleshooting

| Symptom | Check |
| --- | --- |
| Live Broadcast tile missing | Use a writable workspace over HTTPS or the local mock on loopback. Check the options endpoint, server profiles and workspace allowlist. |
| Authorization required | Check assignment publication, device pairing and block status. Open preview again after its two-minute lifetime. Both use a different credential from the dashboard. |
| WebRTC signals but video never appears | Verify Enterprise playback, the active stream ID, WSS upgrade, ICE candidates and display-to-AMS UDP. Check certificate trust on the display and stream codec on that WebView. |
| HLS 404 | Confirm an active publisher, muxing, app name, stream ID and the exact standard or adaptive manifest. Check reverse proxy host and rewrite rules. |
| HLS 401/403 | Compare AMS playback policy and media gateway ACLs. A token-protected deployment needs separately verified authenticated HLS support. |
| TLS or DNS fails | Verify the hostname on the certificate, intermediate chain, trust root, local DNS split horizon and routing from both the ScreenTinker server and one signage device. |
| Browser HLS fails while curl succeeds | Compare full-origin CORS on both manifest and segment, actual MIME, mixed content and browser codec support. In DevTools, check the failing request and policy. |
| Preview is muted | Muted autoplay is the default. When enabled, audible autoplay depends on WebView/browser policy. A browser can offer an Enable audio button after blocking it. |
| No diagnostics rows | Enable `ST_LIVE_BROADCAST_STATS_SECONDS`; use an assigned display. The preview session does not emit fleet reports. |

Run **Check HLS** in the content form or use the same probe from the local server:

```powershell
node --env-file-if-exists=.env live-broadcast/probe.js lan-hls WORKSPACE_ID live demo https://signage.example.test
```

The diagnostic requests the manifest, one nested variant at most, and one segment range. It reports
declared codecs, content type and access. For a live investigation from the designated office VLAN,
use `curl -v` with the correct trusted CA to compare HTTP and HTTPS on explicitly authorized test
endpoints and inspect the proxy's upstream routing and headers. Check actual media codec compatibility
with `ffprobe` and the physical display. The ScreenTinker probe accepts HTTPS profiles and keeps
certificate verification active.
