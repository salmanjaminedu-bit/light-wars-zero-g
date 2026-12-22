# Light Wars: Zero-G AR

Real-time **AR Camera Shooter** powered by **Back Camera (`getUserMedia`)**, **MediaPipe Tasks Vision (EfficientDet-Lite0 Person Detection)**, **Node.js + Express + Socket.io**, **Firebase Firestore**, and **Capacitor Android APK** built automatically via **GitHub Actions**.

## Features

- **Real Back/Front Camera AR Mode** — Live camera feed with transparent 60 FPS neon targeting canvas, exact `object-fit: cover` coordinate projection, and front-camera mirroring.
- **On-Device MediaPipe AI Person Detection** — Tracks real people with smooth IoU bounding boxes, distance estimates, and distinct **HEAD (×1.6 Crit)** vs **BODY** hit zones (`GPU` delegate with automatic `CPU` fallback).
- **Optional Holo-Drones (`HOLO` button)** — Spawn holographic targets when testing indoors without another person in front of the camera.
- **Works Offline Instantly (`Solo AR Practice`)** — Open the APK or HTTPS page and start shooting immediately even before setting up a server.
- **Real-Time Multiplayer Rooms (`Team Cyan` vs `Team Magenta`)** — 5-char room codes, live target selector, friendly fire disabled, kill feed, scoreboard, shield boost (`SHD`), and zero-G siphon heals on elimination.
- **Firebase Firestore Persistence** — Stores `players` (career kills, deaths, headshots, wins), `rooms`, `rooms/{code}/killFeed`, and completed `matches` for the **Global Leaderboard**. Falls back cleanly to in-memory storage if credentials aren't configured yet.
- **4 Weapons**: Pulse Rifle (`1`), Scatter Plasma (`2`), Piercing Railgun (`3`), Rapid SMG (`4`).
- **Synthesized Web Audio SFX & Haptics** — Zero external audio files.
- **Automated Android APK Build** — Every push to `main` builds `LightWars-ZeroG-AR.apk` via GitHub Actions and publishes it under **Releases → Latest**.

## Download Android APK

Once GitHub Actions completes:
1. Open the repo's **Releases** page on GitHub (or **Actions → Build Android APK → Artifacts**).
2. Download **`LightWars-ZeroG-AR.apk`**.
3. On Android, allow *"Install unknown apps"* and install it.
4. Launch the app → tap **START AR CAMERA (SOLO PRACTICE)** to play immediately, or tap **Server URL** and enter your deployed HTTPS Render/Railway URL for online multiplayer + Firestore leaderboard!

## Deploy Backend + Firebase Firestore (Free)

### Step 1: Set Up Firebase Firestore (3 minutes)
1. Go to [Firebase Console](https://console.firebase.google.com) → **Add project**.
2. Go to **Build → Firestore Database → Create database** (Production mode — our backend uses Firebase Admin SDK so client rules stay securely locked down).
3. Go to **Project Settings → Service accounts → Generate new private key** → download the JSON file.
4. **Never commit that JSON file to GitHub!**

### Step 2: Deploy Server to Render (Free HTTPS + WebSockets)
1. Go to [Render](https://render.com) → **New + → Blueprint** (or **Web Service**), connect this GitHub repo (`salmanjaminedu-bit/light-wars-zero-g`).
2. Render reads [render.yaml](render.yaml) automatically.
3. Add Environment Variable in Render:
   - Key: `FIREBASE_SERVICE_ACCOUNT_JSON`
   - Value: Paste the entire downloaded Firebase Service Account JSON (single line or raw JSON).
4. Click **Deploy**.
5. Copy your live HTTPS URL (e.g. `https://light-wars-zero-g.onrender.com`).
   - Open it directly in Chrome on your phone (HTTPS unlocks the camera!), **or**
   - Paste it into **Server URL** inside the Android APK!

*(Alternative env vars if you prefer split values: `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, and `FIREBASE_PRIVATE_KEY`.)*

### Step 3: Verify
Visit `https://<your-render-url>/api/health` — it should show:
```json
{
  "ok": true,
  "mode": "ar-camera",
  "firestore": { "enabled": true, "mode": "firestore" }
}
```

## Local Development

```bash
pnpm install
pnpm start
```

Note: Browsers allow `getUserMedia()` camera access on **`http://localhost:3000`** and **`https://...`**, **not** plain `http://192.168.x.x:3000`. Use your HTTPS Render URL or the installed Android APK for rear camera access on a phone.
