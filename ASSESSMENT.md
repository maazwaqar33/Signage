# Upstream assessment

| Component | Reference used | License / role |
| --- | --- | --- |
| ScreenTinker | `v3.3.2` · `0239d55592b9db43adb68348c9cfdf01fe97023f` | MIT, implementation base |
| Ant Media Server | `ams-v3.2.0` · `031237318699d4aa12807dc393b673bd6ad7ab66` | Community source inspected, Enterprise playback licensed |
| Ant Media Android SDK | Maven `2.17.1` and Git tag `v2.17.1` · `ebd0aa408504ce42c8389babffd346ceb657d6a3` | MIT SDK, inspected for a potential native path |
| Ant Media browser SDK | npm `2.16.2` · `379a02384f151a3a5c84722fedce4b70b67e77a7` | ISC package, published from StreamApp |
| hls.js | npm `1.7.5` · `b6ecd9bc340d1f16d86aa284918e1509f4e69e58` | Apache-2.0 browser fallback |

ScreenTinker ships a vanilla JavaScript dashboard, an Express and Socket.IO backend, and SQLite with
automatic migrations. Content, playlists and published snapshots are separate. Device groups,
schedules and layouts resolve to each device's assignment before delivery. The existing pairing
exchange sets a device credential and device heartbeat drives online status. Dashboard user JWTs,
workspace roles, API tokens and device credentials have separate entry points.

The standard live item accepts HLS and RTSP URLs. The modern web player supports HLS and the native
Android player uses Media3/ExoPlayer for supported HLS and RTSP. The upstream source also includes
WebRTC for uses such as screen-share and optional live view. Ant Media input is a separate signaling
protocol. The upstream widget transports a same-origin page and a per-device fragment, including in
its Android WebView. ScreenTinker Android uses `com.remotedisplay.player`, minSdk 23 and compile/target
API 34. Ant Media Android SDK 2.17.1 declares minSdk 21 and its sample app declares 26. Gradle 8.5 is
pinned in the ScreenTinker wrapper. See [Android build](ANDROID_BUILD.md).

Repository layouts and changes were inspected at the above refs. The stable ScreenTinker release
can differ from its default branch and from the installed deployment. [ScreenTinker release](https://github.com/screentinker/screentinker/releases/tag/v3.3.2) ·
[Ant Media Server release](https://github.com/ant-media/Ant-Media-Server/releases/tag/ams-v3.2.0) ·
[Android SDK tag](https://github.com/ant-media/WebRTC-Android-SDK/tree/v2.17.1) ·
[Published Android artifact](https://repo.maven.apache.org/maven2/io/antmedia/webrtc-android-framework/2.17.1/) ·
[Ant Media JavaScript SDK](https://www.npmjs.com/package/@antmedia/webrtc_adaptor).

The Android SDK repository's latest GitHub release entry is v2.11.1. The later v2.17.1 tag matches
the stable Maven release inspected for future native integration. [Android SDK releases](https://github.com/ant-media/WebRTC-Android-SDK/releases).
