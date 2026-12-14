# Local development

Use the branch `feat/ant-media-live-broadcast`. The mock profile generates an animated clock in a
browser canvas and feeds it into the same media element as the live player. It needs no Ant Media
installation, media source, network path or license.

## PowerShell quick start

```powershell
Set-Location F:\signage\server
npm.cmd ci
$env:SELF_HOSTED = 'true'
$env:DATA_DIR = 'F:\signage\server\data\live-dev'
$env:PORT = '3078'
$env:APP_URL = 'http://127.0.0.1:3078'
$env:ST_BIND_LOOPBACK = '1'
$env:ST_DISABLE_GHCR_POLL = '1'
$env:ST_LIVE_BROADCAST_MOCK = '1'
$env:ST_LIVE_BROADCAST_STATS_SECONDS = '15'
npm.cmd start
```

Open `http://127.0.0.1:3078/app/`, register a dummy administrator and use the one-time setup code in
the local console if prompted. In **Content Library → Add content → Live Broadcast** choose
**Simulated broadcast**, application `live`, stream ID `demo` and a dummy name. Preview and save it.
Add it to a dummy playlist, publish the playlist, and assign it to a dummy display paired from
`http://127.0.0.1:3078/player`. The end-to-end test creates an isolated dummy workspace, device,
broadcast, image and playlist automatically.

To seed a running lab with a mock-only profile, use the dummy administrator account that you
registered and run this from `server/`. Every run creates a new labeled set of dummy objects.

```powershell
$demo = Get-Credential -Message 'ScreenTinker dummy administrator'
$env:ST_LIVE_DEMO_EMAIL = $demo.UserName
$env:ST_LIVE_DEMO_PASSWORD = $demo.GetNetworkCredential().Password
node live-broadcast/seed-demo.js http://127.0.0.1:3078
Remove-Item Env:ST_LIVE_DEMO_EMAIL, Env:ST_LIVE_DEMO_PASSWORD
```

Use the private enrollment URL printed in your local terminal to open the assigned browser player.

The source server runs SQLite migrations from an empty data directory on first boot. Use
`ST_SQLITE_DRIVER=node` if the optional native SQLite driver cannot load. Test the feature on a
currently patched Node release. The upstream Linux image is pinned in the repository Dockerfile.

## Compose with a trusted development certificate

```powershell
docker compose -p screentinker-live-lab -f docker-compose.live-broadcast.yml config
docker compose -p screentinker-live-lab -f docker-compose.live-broadcast.yml up --build -d --wait
docker compose -p screentinker-live-lab -f docker-compose.live-broadcast.yml logs screentinker
New-Item -ItemType Directory -Force server/data | Out-Null
docker compose -p screentinker-live-lab -f docker-compose.live-broadcast.yml cp proxy:/data/caddy/pki/authorities/local/root.crt ./server/data/live-broadcast-dev-root.crt
$env:NODE_EXTRA_CA_CERTS = (Resolve-Path ./server/data/live-broadcast-dev-root.crt).Path
node -e "fetch('https://localhost:8443/api/status').then(r => { console.log(r.status); if (!r.ok) process.exitCode = 1; }).catch(e => { console.error(e.cause || e); process.exitCode = 1; })"
```

Import only the exported public development CA root into a disposable test browser or approved local
test trust store. Visit `https://localhost:8443/app/`. The SQLite data, uploads and the proxy CA are
in named volumes. Only loopback port 8443 is published. The mock image uses Node's SQLite driver
and skips FFmpeg and optional native packages. Build with the Dockerfile defaults for production.
For a real Ant Media sandbox, disable mock,
mount the profile file and inject its secret, then use the staging networking in
[Ant Media setup](ANT_MEDIA_SETUP.md). For HLS diagnostics the backend also needs an explicit egress
path to the approved profile. Never reuse the development CA or dummy data in production.
