# Native Linux and Android phone lab

Use a patched Node.js 22 release, OpenSSL, and an IPv4 address that the phone can reach on the same Wi-Fi or LAN. On Ubuntu or Debian, install the required tools with the distribution package manager. FFmpeg is useful for upload thumbnails and video metadata.

```bash
git clone https://github.com/maazwaqar33/Signage.git
cd Signage
(cd server && npm ci)
LAB_IP=192.168.1.20
bash scripts/live-lab.sh init "$LAB_IP"
bash scripts/live-lab.sh run "$LAB_IP"
```

Replace the example IP with the LAN IP of the computer running ScreenTinker. The lab listens on HTTPS port 3443 and creates its data and private certificate files under `$HOME/signage-live-lab/data`. The sample generates synthetic video locally and sends it through a WebRTC connection inside the player. It tests playback on the phone without contacting a media server. Use `ST_LAB_HTTPS_PORT` to change the port or `ST_LAB_DATA_DIR` to choose another isolated lab. On Windows with Ubuntu WSL, use WSL networking that can accept connections from the phone or forward only the lab HTTPS TCP port from the Windows LAN address.

Open `https://LAB_IP:3443/app/` on the computer. Trust the public lab CA certificate `data/tls/lab-ca.pem` in your approved test browser trust store, and keep the CA private key on the lab server. To verify the endpoint without modifying a system trust store, run:

```bash
curl --cacert "$HOME/signage-live-lab/data/tls/lab-ca.pem" "https://$LAB_IP:3443/api/status"
```

Register a dummy administrator before making the fresh lab available to other devices. In **Content Library**, select **Add content**, then **Live Broadcast**. Select **Local WebRTC demo**, application `live`, and stream ID `demo`. Save it, add it to a playlist, and publish the playlist. The end-to-end test provisions comparable dummy data. The optional `server/live-broadcast/seed-demo.js` creates the fixture against a loopback lab using the dummy administrator's `ST_LIVE_DEMO_EMAIL` and `ST_LIVE_DEMO_PASSWORD`. Set `NODE_EXTRA_CA_CERTS` to the public lab CA before using it over HTTPS.

## Android phone

1. Install the [lab build](ANDROID_BUILD.md#phone-lab-build-with-a-private-ca). Its distinct package ID allows it to coexist with the regular app, and the build trusts the lab CA.
2. Connect the phone to the same Wi-Fi or LAN. Open **ScreenTinker Lab** and enter `https://LAB_IP:3443` as the server URL. Pair it using the code shown in the app and claim the display in the dashboard.
3. Assign the published playlist to the paired display. Confirm the sample plays, then use a hosted Ant Media playback link when available. The stream ID must be live when you test. [Ant Media public demos](https://docs.antmedia.io/sample-applications/) and [ScreenTinker Ant Media setup](ANT_MEDIA_SETUP.md)
4. If the phone cannot reach the address, verify that the computer and phone can communicate across the LAN and that incoming TCP 3443 is allowed from your local subnet. `localhost` on the phone refers to the phone itself.

Stop a foreground lab with Ctrl+C. The data and CA remain available for the next run.
