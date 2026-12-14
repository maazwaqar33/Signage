# Production compatibility and migration

| Inventory item | Read-only comparison from the authorized environment |
| --- | --- |
| ScreenTinker build | Record image digest/package, release metadata, local changes and Node/browser versions. Compare with the pinned refs in [ASSESSMENT.md](ASSESSMENT.md). |
| SQLite | Take a consistent backup using the installation's supported backup path. Run `sqlite3 COPY.db ".schema"`, `PRAGMA user_version;`, `PRAGMA integrity_check;` and `PRAGMA foreign_key_check;` on the copy. Compare content, pairing, user and playlist columns and custom migrations. |
| Config / API | Compare configured app base URLs, reverse proxy, origin rules, trusted CAs and sanitized configuration. Check status, login, workspace roles, pairing, playlist delivery and resolved group/schedule behavior in staging. |
| Android | Record Android OS, WebView build, ABI, package name, version code and signing SHA-256. Inspect the installed/archived APK with `apkanalyzer manifest application-id` and `apksigner verify --print-certs`. |
| Storage and retention | Confirm upload layouts, media stores, encryption key location, database backup coverage, operational retention and restore procedure. |
| Streaming | Record AMS build, edition, app and policy, stream codec, TLS chain, proxy rules and media port routes from wired and Wi-Fi displays. |

Apply the additive migration to a restored staging copy only after identifying the deployed source,
schema and signing compatibility. Startup creates the two Live Broadcast tables idempotently. The
feature's settings and telemetry are single-node local data and do not participate in release
history or mesh replication. Existing organization or corporate sharing of a playlist does not
authorize a broadcast in a different workspace.
