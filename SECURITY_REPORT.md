# Security assessment

| Scope | Severity | Finding and status | Remediation or verification |
| --- | --- | --- | --- |
| Live Broadcast | High if misconfigured | Network-mode HLS relies on a display network or gateway policy. | Require restricted media ingress. Use the separate JWT playback profile for protected WebRTC and verify denial from an unauthorized station. |
| Live Broadcast | Medium | Existing device credential and a per-broadcast capability are usable while the device and assignment remain authorized. | Confirm device blocking/rotation and unauthorized access handling. The player rechecks authorization periodically and obtains short-lived AMS tokens per connection. Revoke at AMS for immediate interruption of hostile clients with an existing session. |
| Live Broadcast | Medium | An operator-controlled profile enables outbound HLS checks. | Profile and workspace checks, upstream address validation and pinning, redirect refusal, small response limits and rate limiting. Manifest origin refusal verified with fixtures. |
| Upstream ScreenTinker | Medium | Android manifest permits cleartext for existing deployments and device credentials are stored in the upstream database. | Protect the data volume and provision devices on trusted networks. Require HTTPS for Live Broadcast and review installed APK policy when considering native changes. |
| Upstream and deployment | Pending | Dependency review covers the npm graph. Device image, browser runtime, Docker OS and licensed AMS packages need their own results. | Scan the actual image and APK and repeat the assessment against the approved staging build. |

See [TESTING.md](TESTING.md) for automated coverage. No production system was used for this assessment.

## Scan evidence

The OCI findings below record the previous container prototype. The current Linux lab runs directly on the host and does not deploy those images.

| Check | Observed result |
| --- | --- |
| Upstream static security scan | Zero new findings against the upstream baseline. |
| Gitleaks 8.30.1 | No leaks in the redacted staged integration scan. |
| npm advisory audit and Trivy 0.77.0 lockfile scan | Zero production npm advisories from either database on the tested lockfile. |
| CycloneDX production npm inventory | [SBOM.cdx.json](SBOM.cdx.json) contains 379 components. CycloneDX generated the lockfile inventory with npm override diagnostics for upstream `debug` and `ws`. |
| Repository license gate | Completed in Linux with zero denied or unresolved licenses. The gate flagged a weak-copyleft review item in existing optional upstream Sharp tooling. |
| Android debug signature | APK verified with v1 and v2 and a dedicated Android debug signer. Android platform and APK vulnerability assessment require the actual test/deployed image. |
| TLS proxy | Trivy initially reported 3 critical and 97 high findings on Caddy 2.11.2. Caddy 2.11.9 plus current Alpine package fixes reduced this to 0 critical and 3 high. |
| ScreenTinker mock runtime image | Trivy initially reported 2 critical and 58 high findings. The patched runtime scan reported 1 critical MiniZip attribution and 16 high Debian package findings. See the applicability assessment below. |

The remaining proxy high findings are in the Caddy binary's embedded dependencies:
`CVE-2026-116587` (go-jose/v3), `CVE-2026-116591` (klauspost/compress) and `CVE-2026-78661`
(golang.org/x/net). Track the distribution's rebuilt binary with the dependency fixes before
deploying it beyond the isolated loopback lab. [Caddy 2.11.9 release](https://github.com/caddyserver/caddy/releases/tag/v2.11.9).

The first ScreenTinker mock image scan flagged the bundled npm CLI's Windows `cross-spawn` advisory.
The mock runtime now omits npm. Trivy also associates Debian's Bookworm zlib binary with
`CVE-2023-45853`. Debian explains that the affected MiniZip code is absent from its Bookworm zlib
binary package. The application image uses targeted libc, PAM, zlib and zstd package upgrades.
The Windows Docker backend could not stat a base-image `util-linux` logcheck path during a full
package upgrade. Review those remaining base-image findings on the intended production build.
[Debian Security Tracker](https://security-tracker.debian.org/tracker/CVE-2023-45853).
