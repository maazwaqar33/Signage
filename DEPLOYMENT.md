# Deployment

1. Inventory the existing environment using [COMPATIBILITY.md](COMPATIBILITY.md). Build from the
   pinned development branch, test on a parallel staging instance and use a copy of data only after
   completing the compatibility review.
2. Preserve a consistent backup of SQLite and its data directory, uploaded files, the instance's
   encryption key, certificates and the currently installed APK/version. Retain the previous
   deployment and restore instructions.
3. Run the app on Linux under a dedicated unprivileged service account with a private data directory. Use a patched Node release and install from the lockfile with `npm ci --omit=dev`. Set `SELF_HOSTED=true`, canonical `APP_URL`, `DATA_DIR` and explicit server profiles. Configure `SSL_CERT` and `SSL_KEY` with an approved certificate chain, or use your existing TLS reverse proxy with the backend on loopback.
4. Scope display access to ScreenTinker HTTPS, Ant Media media and WSS, and any approved internal DNS
   or ICE services. Restrict AMS management separately. Limit credential injection to the app process.
   Configure trusted organizational roots in the browser and device trust stores and
   `NODE_EXTRA_CA_CERTS` for backend diagnostics. Set `ST_DISABLE_GHCR_POLL=1` for restricted nodes
   where the upstream GHCR polling is outside the permitted egress policy.
5. Enable optional monitoring only for approved workspaces and follow the on-premises checklist before
   wider distribution. Roll out to one device first and retain the previous playlist and APK on that device.

The broker only serves single-node on-premises operation in this branch. Use a dedicated test
environment to validate multi-node replication or remotely terminating devices. If you use a reverse proxy, preserve access to the same-origin widget render path and avoid cache
or proxy logging of Authorization.
