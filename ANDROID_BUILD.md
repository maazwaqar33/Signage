# Android build and installation

The first path runs the hosted WebRTC player through the upstream Android widget renderer. The APK
uses package `com.remotedisplay.player`. Its WebView and runtime codec capabilities depend on the
device's Android System WebView and hardware. The native Ant Media SDK and a companion app are
conditional follow-ups.

## Debug build for a lab device

Use Android Studio's JDK 17 or compatible JBR, the SDK platform API 34 and the repository's Gradle 8.5
wrapper. Keep the debug keystore and build cache in the lab. The opt-in debug signing switch uses the
ordinary Android test key instead of requiring the upstream release key.

```powershell
Set-Location F:\signage\android
$env:JAVA_HOME = 'C:\Program Files\Android\Android Studio\jbr'
$env:ANDROID_HOME = Join-Path $env:LOCALAPPDATA 'Android\Sdk'
$env:ST_ANDROID_DEBUG_SIGNING = '1'
.\gradlew.bat --no-daemon assembleDebug
```

The expected output is `android/app/build/outputs/apk/debug/app-debug.apk`. Use it on a lab device,
validate the artifact with the installed build-tools `apksigner verify --print-certs`, and install with
`adb install <apk>` only on an authorized test device. Pair it against the staging URL and use a
trusted CA. If Android already has the same package with a different certificate, install the APK
on a separate lab device or create an isolated test build with a distinct application ID.

The local build succeeded with API 34 tooling and its lab signature was verified. The delivered
debug APK has SHA-256 `C66D8BAA22872C74B47DF9B587D46C4A5BB03E2BEB30FDF86757751BC0D3B11F`.
Gradle emitted existing Kotlin and SDK metadata warnings. Installation and playback still need
verification on the target hardware.

For release, use the upstream release Gradle task and organization signing path. The upstream
configured key is `android/release-key.jks`, and passwords/alias are supplied through the documented
`KEYSTORE_PASSWORD`, `KEY_ALIAS` and `KEY_PASSWORD` environment variables or local Gradle properties.
Compare certificate SHA-256 fingerprints, version codes and package IDs with the installed binary
before any update. See [production compatibility](COMPATIBILITY.md).

## Phone lab build with a private CA

Set `ST_ANDROID_LAB_CA_FILE` to the public `lab-ca.pem` created by the native lab script, then run
`assembleDebug`. The variant uses package `com.remotedisplay.player.lab` and an Android debug
signer, so it can coexist with an existing ScreenTinker installation. Its debug-only configuration
adds that CA and disables cleartext. The release build keeps its existing identity and trust
settings. Keep the CA private key on the lab server.
