# PulseTrail

PulseTrail combines a health dashboard in the style of Google Health with training tools like the ones in Strava. It connects to **Google Fitbit devices, including Fitbit Air,** through the **Google Health API**, and it reads **real-time heart rate over Bluetooth**.

It's an installable PWA built with React, TypeScript and Vite. All data stays on the device in IndexedDB. There is no backend.

## Features

| Area | What you get |
|---|---|
| **Feed** | Activity cards in a Strava-style feed, with route thumbnails, kudos, and a weekly distance goal |
| **Record** | GPS recording with live heart-rate zone colouring, current and average pace, auto-pause, spoken split announcements, a screen wake-lock, and a simulated-GPS option for indoor demos |
| **Activity analysis** | Zoomable route map (with an option to colour it by HR zone); HR, pace/speed and elevation charts linked to the map; splits; time in HR zones; best efforts; relative effort (TRIMP); calories; GPX export |
| **Health** | Live heart rate with live HRV (RMSSD from RR intervals); a daily readiness score; sleep stages; steps; resting-HR and HRV trends; SpO₂; breathing rate; skin temperature |
| **Training** | Fitness, fatigue and form chart (CTL/ATL/TSB), weekly volume by sport, a 20-week training-log heatmap, year-to-date totals, running PRs (400 m to marathon) |
| **Devices** | Google Health sign-in, history sync, 60-second live HR polling, Bluetooth HR pairing with auto-reconnect and battery level, an HR simulator, GPX import, JSON backup, and wipe-all |

## How "live" works

Fitbit devices don't stream to third-party apps directly, so PulseTrail combines two channels. Both feed the same live heart-rate stream. When more than one source is active, the priority order is BLE, then Google, then the simulator.

1. **Bluetooth (real-time, about 1 Hz).** This uses the standard GATT Heart Rate Service `0x180D`. It works with any wearable that broadcasts heart rate: Fitbit or Pixel devices with heart-rate sharing turned on, chest straps and arm bands. It needs Web Bluetooth, which Chrome and Edge support on Android, desktop and ChromeOS. iOS browsers don't support it.
   *Whether Fitbit Air can broadcast standard BLE heart rate depends on its firmware. Check the device settings for heart-rate sharing. If it can't, use channel 2.*
2. **Google Health API (near-live).** Data is as fresh as the watch's last sync to the Fitbit app, which is usually every few minutes while the app is open. PulseTrail polls intraday heart rate every 60 s and syncs 30 days of daily metrics, sleep and exercise sessions.

## Open it

- **Hosted preview:** a private claude.ai Artifact link. It runs on demo data plus the heart-rate simulator. Its frame blocks Bluetooth, GPS, Google sign-in, map tiles and file downloads, so use the *Simulate GPS route* option to record.
- **Full app (locally):** see *Run it* below.
- **Your own hosted copy:** run `npm run build`, then upload the `dist/` folder to any static host (Netlify Drop, Vercel, Firebase Hosting, Cloudflare Pages). The app uses hash routes, so no server rewrites are needed. `npm run build:single` produces a one-file version in `dist-single/`.

## Run it

```bash
cd pulsetrail
npm install
npm run dev        # http://localhost:5173
npm test           # 21 unit tests (analytics, BLE parser, Google normaliser)
npm run build      # production bundle in dist/
```

Click **Load demo data** to explore without a device. Then go to **Devices → Start simulator** and **Record** (tick *Simulate GPS*) to try live recording indoors.

> Web Bluetooth and Geolocation need a secure origin (`https://` or `localhost`). To test on a phone, deploy to any static host (Firebase Hosting, Netlify, Vercel or Cloudflare Pages), or tunnel `localhost`.

## Connecting Google Health (Fitbit)

1. In Google Cloud Console, create a project and enable the **Google Health API**.
2. Configure the OAuth consent screen and add the Google Health scopes.
3. Create an **OAuth client ID** of type *Web application*. Add `http://localhost:5173` and your production origin under *Authorized JavaScript origins*.
4. `cp .env.example .env` and set `VITE_GOOGLE_CLIENT_ID`.
5. All Google Health scopes are classed as **Restricted**. Test users work right away. A public launch needs Google's privacy and security review.

Sign-in uses Google Identity Services' token model. Tokens are held only in memory and are never written to storage.

### ⚠️ Verify the API mapping

Google's developer docs weren't reachable from the environment where this was built. That means the REST base URL, path pattern, data-type IDs, scopes and the `filter` syntax in [`src/devices/googleHealthConfig.ts`](src/devices/googleHealthConfig.ts) are a best-effort mapping. Check them against <https://developers.google.com/health> before you rely on them. All of them live in that one file, and the base URL and scopes can be overridden with env vars. The response normaliser ([`googleHealthNormalize.ts`](src/devices/googleHealthNormalize.ts)) matches fields by name, not by fixed path, so it tolerates schema variations. It is covered by unit tests.

## Methodology

| Metric | Method |
|---|---|
| HR zones | Karvonen (heart-rate reserve), 50/60/70/80/90 % |
| Relative effort | Banister TRIMP: Σ Δt·HRr·0.64·e^(k·HRr), with k = 1.92 for male and 1.67 for female |
| Fitness / fatigue / form | 42-day and 7-day EWMA of daily TRIMP. TSB = yesterday's CTL − ATL. 126-day warm-up |
| Calories | Keytel et al. (2005) HR equation when HR is available, otherwise MET × kg × h |
| Readiness | Additive model: HRV z-score and resting-HR z-score against a 30-day baseline, plus hours of sleep and TSB. Clamped to 0–100. Each factor's contribution is shown. Not medical advice |
| Live HRV | RMSSD over the last 120 RR intervals, with ectopic-beat rejection (20 % change from the last accepted beat) |
| Distance | Haversine, with GPS-spike rejection (> 40 m/s) and paused segments excluded |
| Elevation gain | 3 m hysteresis to suppress jitter |
| Max HR estimate | Tanaka: 208 − 0.7 × age |

## Code map

```
src/
  lib/        types, geo, metrics (analytics engine), format, gpx, db (IndexedDB), demo data
  devices/    bleHeartRate + hrParser, googleHealth (+ Config, Normalize), simulator
  state/      tiny external stores: app data, live sensor stream, activity recorder
  pages/      Feed, Record, ActivityDetail, Health, Training, Devices, Profile
  components/ RouteMap (Leaflet/OSM), shared UI
```

## Roadmap ideas

Segments and leaderboards, routes and route builder, clubs/social backend, Health Connect (Android) and HealthKit bridges via Capacitor, Google Health webhooks for push-based sync, training-plan generator, power metrics for cycling.
