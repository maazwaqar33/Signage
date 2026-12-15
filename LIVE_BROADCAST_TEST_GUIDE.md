# Live Broadcast test guide

How to run the server and test an Ant Media live stream in a browser and on an Android phone.

## What it can play

- **Only Ant Media links**, like `https://host:5443/live/play.html?id=stream1`.
- The server in the link must be listed in the profiles file (step 1). Other servers are refused.
- **Not supported:** standard WebRTC (WHEP) links, other vendors' servers, RTMP, DASH, Vimeo.
- Needs an **Enterprise** Ant Media server, with the stream already live.
- Use the server's **hostname** in the link, never its IP address. Browsers and phones check the
  certificate name, and an IP link fails.
- Plays on web and Android only.

**Test link:** `https://ams.example.test:5443/WebRTCAppEE/play.html?id=demo&playOrder=webrtc`

## 1. Set up the server (once)

You need Node 22 or newer, Git and Chrome. The PC and phone must be on the same Wi-Fi.

**a. Make a certificate.** The server needs HTTPS. In Git Bash, set `LAN_IP` to your PC's Wi-Fi address
(`ipconfig`) and `<repo>` to this folder:

```bash
LAN_IP=192.168.1.20
mkdir -p ~/signage-local/ca && cd ~/signage-local/ca && export MSYS_NO_PATHCONV=1
openssl genrsa -out lab-ca.key 2048
openssl req -x509 -new -key lab-ca.key -sha256 -days 365 -subj "/CN=ScreenTinker Local Lab CA" -addext "basicConstraints=critical,CA:TRUE" -addext "keyUsage=critical,keyCertSign,cRLSign" -out lab-ca.pem
openssl genrsa -out server.key 2048
openssl req -new -key server.key -subj "/CN=localhost" -out server.csr
printf "subjectAltName=DNS:localhost,IP:127.0.0.1,IP:10.0.2.2,IP:$LAN_IP\nbasicConstraints=CA:FALSE\nkeyUsage=digitalSignature,keyEncipherment\nextendedKeyUsage=serverAuth\n" > ext.cnf
openssl x509 -req -in server.csr -CA lab-ca.pem -CAkey lab-ca.key -CAcreateserial -out server.pem -days 365 -sha256 -extfile ext.cnf
cp server.pem <repo>/server/certs/cert.pem && cp server.key <repo>/server/certs/key.pem
```

**b. Allow your Ant Media server.** Create `~/signage-local/live-broadcast-profiles.json`:

```json
[{ "id": "qa", "name": "QA Ant Media", "origin": "https://ams.example.test:5443",
   "applications": ["WebRTCAppEE"], "authentication": "network", "hls": false, "stun": [] }]
```

**c. Create `<repo>/server/.env`:**

```
SELF_HOSTED=true
APP_URL=https://localhost:3443
ST_SKIP_DEP_PREFLIGHT=1
ST_LIVE_BROADCAST_PROFILES_FILE=C:/Users/<you>/signage-local/live-broadcast-profiles.json
```

**d. Start it** and keep the window open. Use `npm start`, not `npm run dev`:

```powershell
cd <repo>\server
npm ci
npm start
```

## 2. Test in the browser

1. Open **https://localhost:3443/app/** and accept the certificate warning. Create an account.
2. **Content > Add content > Live stream**. Paste the test link and choose **Add stream**.
3. On the new card, open **...** and choose **Full preview**.

**Pass:** video appears within about 15 seconds.

## 3. Test on the phone

**Phone setup (once)**

1. Use Android 11 or newer, on the same Wi-Fi as the PC.
2. Settings > About phone: tap **Build number** 7 times.
3. Settings > System > Developer options: turn on **Wireless debugging**, then tap **Pair device with pairing code**.

**Install the app.** You need the APK `app-debug.apk`. To build it, you need **JDK 17** (Java 25 breaks the build):

```powershell
$env:JAVA_HOME = '<JDK 17 folder>'
$env:ST_ANDROID_DEBUG_SIGNING = '1'
$env:ST_ANDROID_LAB_CA_FILE = "$HOME\signage-local\ca\lab-ca.pem"
cd <repo>\android
.\gradlew.bat --no-daemon assembleDebug
```

The APK is in `android\app\build\outputs\apk\debug\`. Then install it, using the address and code shown on the phone:

```powershell
$adb = "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe"
& $adb pair <pairing-address:port>
& $adb connect <phone-ip:port>
& $adb install -r app-debug.apk
```

Android Studio is not needed. `adb` is a small standalone tool ("SDK Platform-Tools" from
developer.android.com). Or skip `adb`: copy the APK to the phone, tap it, and allow "Install unknown apps".

**Run it**

1. Open **ScreenTinker Lab**. Tap **Continue anyway**, allow notifications.
2. Enter `https://<LAN_IP>:3443` and tap **Connect**. A 6-digit code appears.
3. In the dashboard choose **Connect screen** and enter the code.
4. Add the `demo` item to that screen's playlist and press **Publish**.

You never paste a link on the phone. The link is added once in the dashboard (step 2). The phone plays
whatever item you assign to it and publish. For another phone, pair it, assign the same item, and publish.

**Pass:** the stream plays within about 15 seconds. Turn the phone sideways: the app is landscape-only.

## If it fails

| Problem | Fix |
| --- | --- |
| "Must match a server profile" | Fix the profiles file path in `.env`, then restart the server. |
| "Reconnecting" for a long time | The stream is not live, or the link uses an IP address. |
| Phone cannot connect | Open `https://<LAN_IP>:3443` in the phone browser. If it times out, check the Windows firewall for port 3443. |
| Empty screen on the phone | You did not press **Publish**. |
| PC's IP changed | Redo step 1a with the new `LAN_IP`. No APK rebuild is needed. |

## Adding another Ant Media server

Today this is done by a server operator: add the server to the profiles file (step 1b) and restart.
There is no dashboard screen for it yet.

**Not built yet (proposal):** an admin-only **Settings > Live Broadcast servers** page. The admin enters a
name, the server address, the app names and the playback mode (no token, or a token secret), and the server
saves it with no restart. After that, pasting a link from that server works in **Add content > Live stream**.
This needs a decision first: it lets an admin approve hosts, which the project currently reserves for the
server operator, so it would be limited to platform admins.
