# Ant Media staging setup

1. Install Ant Media Server on a separate staging host. **Enterprise Edition** is required for actual
   WebRTC playback. Community can be used for the HLS path. Keep the admin interface and REST API on
   the management network. Give ScreenTinker the approved media origin and application name.
   [WebRTC requirements](https://docs.antmedia.io/guides/playing-live-stream/webrtc-playback/) ·
   [HLS requirements](https://docs.antmedia.io/guides/playing-live-stream/hls-playing/).
2. Configure the active test publisher with H.264 and compatible audio. Use Opus for WebRTC and check
   AAC support for HLS output. Verify actual input and output codec choices on the target server.
   Use direct forwarding where compatible and add renditions only if acceptance results justify them.
3. Use a valid HTTPS certificate and expose WSS for `/<app>/websocket` and HTTPS for
   `/<app>/streams/` where HLS is permitted. Default secure AMS HTTP/WSS port is 5443.
   Allow WebRTC media over UDP 50000–60000 to the AMS media interface and scope the range to the
   display networks where possible. Confirm advertised ICE candidates, NAT and DNS from the display VLAN.
   Configure an operator-owned STUN service if needed. This implementation has no default STUN and
   does not provision TURN credentials. [Ant Media WebRTC playback](https://docs.antmedia.io/guides/playing-live-stream/webrtc-playback/).
4. Copy [the profile example](docker/live-broadcast/profiles.example.json) to a protected path,
   set `ST_LIVE_BROADCAST_PROFILES_FILE`, and restart the application. Use `workspaceIds` to limit
   any profile to named workspaces. Omit `ST_LIVE_BROADCAST_MOCK` on staging connected to live media.
   In protected mode, configure Ant Media **play** JWT security and load the matching secret via
   `ST_LIVE_AMS_SECRET_PROTECTED` or the profile's named variable. The broker creates an HS256 play JWT
   with `streamId`, `type` and a 90-second `exp`. Separate publisher auth and REST credentials.
   [JWT stream security](https://docs.antmedia.io/guides/stream-security/jwt-stream-security-filter/).
5. For HLS, use a restricted media profile. Allow the exact player origin on playlist and segment
   responses, including errors, with the appropriate content types. Standard and adaptive manifests
   use different filenames. To limit exposure, enable HLS only on the protected display network or
   under an independently enforced media gateway policy. This integration provides token-mode WebRTC
   and network-mode HLS. [Ant Media HLS playback](https://docs.antmedia.io/guides/playing-live-stream/hls-playing/).

Enterprise activation may reach the vendor's Google Cloud licensing endpoint. Confirm the exact
license edition, renewal behavior, offline terms and permitted egress with Ant Media. The open-source
SDK license and the server's Enterprise playback license are separate. [Restricted-region license activation](https://docs.antmedia.io/guides/advanced-usage/activate-ams-within-restricted-geo-locations/).
