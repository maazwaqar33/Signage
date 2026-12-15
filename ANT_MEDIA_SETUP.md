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
4. Copy [the profile example](config/live-broadcast/profiles.example.json) to a protected path,
   set `ST_LIVE_BROADCAST_PROFILES_FILE`, and restart the application. Use `workspaceIds` to limit
   any profile to named workspaces. Omit `ST_LIVE_BROADCAST_MOCK` on staging connected to live media.
   In protected mode, configure Ant Media **play** JWT security and load the matching secret via
   `ST_LIVE_AMS_SECRET_PROTECTED` or the profile's named variable. The broker creates an HS256 play JWT
   with `streamId`, `type` and a 90-second `exp`. Separate publisher auth and REST credentials.
   [JWT stream security](https://docs.antmedia.io/guides/stream-security/jwt-stream-security-filter/).
   Or paste the same kind of link into **Add content → Live stream**: a play link such as
   `https://ams.example.test:5443/live/play.html?id=demo` (or a `wss://…/websocket?streamId=demo` address)
   is saved as a WebRTC Live Broadcast item when its host and application match an approved profile.
   Any other host is refused, so the operator's profile file stays the only list of allowed servers.
   Playback needs ScreenTinker itself to be served over HTTPS (`SSL_CERT` and `SSL_KEY`, or a TLS proxy).
   Use the hostname that appears in the Ant Media server's TLS certificate, not its IP address. Browsers and
   Android WebViews check the certificate name against the address they connect to, so a link such as
   `https://192.168.1.50:5443/...` fails with a certificate name error when the certificate only lists
   `ams.example.test`. On a LAN, point that hostname at the server with internal DNS instead.
   In the Content Library, use **Live Broadcast → Ant Media playback link → Use link** to fill the
   approved profile, application and stream ID from a link such as
   `https://ams.example.test:5443/live/play.html?id=demo`.
5. For HLS, use a restricted media profile. Allow the exact player origin on playlist and segment
   responses, including errors, with the appropriate content types. Standard and adaptive manifests
   use different filenames. To limit exposure, enable HLS only on the protected display network or
   under an independently enforced media gateway policy. This integration provides token-mode WebRTC
   and network-mode HLS. [Ant Media HLS playback](https://docs.antmedia.io/guides/playing-live-stream/hls-playing/).

Enterprise activation may reach the vendor's Google Cloud licensing endpoint. Confirm the exact
license edition, renewal behavior, offline terms and permitted egress with Ant Media. The open-source
SDK license and the server's Enterprise playback license are separate. [Restricted-region license activation](https://docs.antmedia.io/guides/advanced-usage/activate-ams-within-restricted-geo-locations/).

## Public playback test

Ant Media provides a [public sample host](https://docs.antmedia.io/sample-applications/). If your lab has an approved profile for `https://test.antmedia.io:5443` and application `live`, try `https://test.antmedia.io:5443/live/play.html?name=stream1&playOrder=webrtc`. A reachable sample page does not mean a stream is active. The public host reported that the documented sample stream was offline during this check. The local WebRTC demo is available without a public publisher.
