# Light Wars: Zero-G AR

Real-time **AR Camera Shooter** powered by **Back Camera (`getUserMedia`)**, **MediaPipe Tasks Vision (EfficientDet-Lite0 Person Detection)**, **Node.js + Express + Socket.io**, **Firebase Firestore**, and **Capacitor Android APK** built automatically via **GitHub Actions**.

## Features

- **Real Back/Front Camera AR Mode** — Live camera feed with transparent 60 FPS neon targeting canvas, exact `object-fit: cover` coordinate projection, and front-camera mirroring.
- **On-Device MediaPipe AI Person Detection** — Tracks real people with smooth IoU bounding boxes, distance estimates, and distinct **HEAD (×1.6 Crit)** vs **BODY** hit zones (`GPU` delegate with automatic `CPU` fallback).
- **Optional Holo-Drones (`HOLO` button)** — Spawn holographic targets when testing indoors without another person in front of the camera.
- **Works Offline Instantly (`Solo AR Practice`)** — Open the APK or HTTPS page and start shooting immediately even before setting up a server.
- **Real-Time Multiplayer Rooms (`Team Cyan` vs `Team Magenta`)** — 5-char room codes, live target selector, friendly fire disabled, kill feed, scoreboard, shield boost (`SHD`), and zero-G siphon heals on elimination.
- **Firebase Firestore Persistence** — Stores `players` (career kills, deaths, headshots, wins), `rooms`, `rooms/{code}/killFeed`, and completed `matches` for the **Global Leaderboard**. Falls back cleanly to in-memory storage if credentials aren't configured yet.
- **Visible First-Person AK-47 Viewmodel (Default Weapon #1)** — Crisp illustrated wooden AK-47 with bolt kickback, bright muzzle flash, ejecting brass shell casings, and a full animated curved-magazine reload (plus distinct viewmodels for Pulse, Scatter, Railgun, and SMG).
- **3-Way Reload** — **Tilt up / shake your phone** (motion sensor), **tap directly on the AK-47 gun/magazine** or the **top reload banner**, or tap **`RLD`** (plus auto-reload at 0 ammo).
- **5 Weapons**: AK-47 (`1`, default, 30 rounds), Pulse Rifle (`2`), Scatter Plasma (`3`), Piercing Railgun (`4`), Rapid SMG (`5`).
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

### Step 2: Deploy Server to Render (One-Click Free HTTPS + WebSockets)
[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/salmanjaminedu-bit/light-wars-zero-g)

Or manually:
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
