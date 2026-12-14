# Rollback

1. Reassign the affected screens to their last known published playlists using the previous built-in
   content types. Stop publishing the staging broadcast and remove the experimental device group.
2. Disable Live Broadcast profiles and restart ScreenTinker. Remove the dummy profile and rotate any
   staging AMS secrets if they were reused outside the experiment. Token expiry and cooperative
   player authorization checks close new playback access.
3. Stop writing to the changed instance. Restore the tested previous application image, config, its
   consistent SQLite backup, uploads and encryption material to an isolated restore directory. Verify
   dashboard login, paired devices, existing schedules and playlist playback before switching DNS
   or proxy upstreams. Keep the failed state for review.
4. APK rollback is conditional on the device's package identity, version-code policy and signature.
   Use the accepted previous APK through the managed device process and keep pairing data backed up.
   A debug certificate cannot replace the existing production signing certificate.

The rollout and rollback use parallel instances first. Preserve database volumes when stopping the
lab Compose stack with `docker compose -p screentinker-live-lab -f docker-compose.live-broadcast.yml down`.
