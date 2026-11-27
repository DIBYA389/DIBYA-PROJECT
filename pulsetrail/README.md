# PulseTrail

PulseTrail combines a health dashboard in the style of Google Health with training tools like the ones in Strava. It connects to **Google Fitbit devices, including Fitbit Air,** through the **Google Health API**, and it reads **real-time heart rate over Bluetooth**.

It's an installable PWA built with React, TypeScript and Vite. All data stays on the device in IndexedDB. There is no backend.

## Features

PulseTrail has a dark-first design with a matching light theme. Fonts and icons are bundled with the app, so it makes no third-party requests and works offline. It combines a recovery-wearable-style **body dashboard** with social-training-style **activity tools**. [`docs/FEATURES.md`](docs/FEATURES.md) maps each feature against WHOOP and Strava, with the formulas behind it and what isn't built yet.

| Area | What you get |
|---|---|
| **Home** | Activity feed with strain, achievement medals and route thumbnails; a week-at-a-glance bar chart; week streak; Sleep, Recovery and Strain dials; challenge progress |
| **Today** | **Overview**: Sleep %, Recovery % (green/yellow/red) and Strain (0–21) dials, a strain coach with a target band, tonight's sleep planner (Peak, Perform, Get by), **today's planned workout adapted to recovery**, **body signals** (early warning when several vitals leave your normal range), live HR with stress (0–3) and live HRV, and a health monitor vs your 30-day baseline. **Sleep**: performance, need breakdown, efficiency, consistency, restorative %, debt, stages, 14 nights vs need. **Recovery**: per-input contributions, 30-day zones, HRV and RHR trends. **Strain**: per-activity breakdown, zone minutes, strain vs recovery. **Journal**: daily yes/no habits and insights on next-day recovery. **Trends**: week, month or quarter vs the previous period |
| **Record** | GPS (or simulated) recording with HR-zone colouring, pace, auto-pause, voice splits, **follow a planned route** with distance remaining, **live segments** (ahead/behind your record, with voice cues), **live day strain vs target**; set perceived exertion and gear when saving |
| **Activity** | Linked map and charts; splits; HR zones; **automatic interval detection**; **aerobic decoupling and efficiency factor**; **matched activities on the same route**; **grade-adjusted pace**; strain; best efforts with medals; **segment efforts**; achievements; **create a segment** from any stretch; edit title, sport, gear, RPE and notes; GPX export |
| **Progress** | **Overview**: VO₂max and fitness age, week streak, monthly challenges, fitness/fatigue/form, weekly volume, training log, PRs, trophy case. **Training plan**: an adaptive 5K–marathon plan that adjusts each day to your recovery, with automatic workout matching. **Performance**: VDOT race predictor (with Riegel check), Daniels training paces, injury-risk load ratio (ACWR), monotony and strain, aerobic-efficiency trend |
| **Explore** | **Segments** with automatic matching across all activities, your leaderboard and effort history; **route builder** (click to draw, close loop, out-and-back, GPX); **personal heatmap** |
| **You** | Profile, HR zones, sleep baseline and wake time, goals, journal questions, **gear** with mileage and replacement alerts |
| **Devices** | Google Health sign-in, history sync, live HR polling; Bluetooth HR with auto-reconnect and battery; HR simulator; GPX import; full JSON backup; delete all |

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
npm test           # 66 unit tests (analytics, body metrics, segments, race prediction vs Daniels tables, plans, load, live segments, BLE parser, Google normaliser)
npm run build      # production bundle in dist/
```

Click **Load demo data** to explore without a device. Then go to **Devices → Start simulator** and **Record** (tick *Simulate GPS*) to try live recording indoors.

> Web Bluetooth and Geolocation need a secure origin (`https://` or `localhost`). To test on a phone, deploy to any static host (Firebase Hosting, Netlify, Vercel or Cloudflare Pages), or tunnel `localhost`.

## Connecting Fitbit Air and Google Health

Open **Devices → Connect a device** (or go to `#/connect`). The four-step setup is:

1. **Device.** Pick Fitbit Air, Pixel Watch, Fitbit Charge 6, another Fitbit, or a chest strap. Each card shows whether that device syncs through Google Health and whether it can stream live heart rate over Bluetooth.
2. **Google Health.** Paste your Google OAuth **client ID** in the app (no rebuild or `.env` needed), then **Sign in with Google**. **Test connection** checks a real endpoint and shows a sample record, so you can confirm the data mapping. The page lists the one-time Google Cloud steps and shows the exact origin to authorize, with a copy button.
3. **Live heart rate.** Device-specific instructions for turning on heart-rate sharing, then Bluetooth pairing. The simulator is available as a fallback.
4. **Sync.** Choose which data types to sync, background sync every 5/15/30/60 minutes (it also syncs when the tab regains focus), how much history to pull on the first sync, and near-live heart-rate polling. A **per-data-type report** shows what synced, how many records came in, and the exact error for anything that failed. **Advanced** lets you edit the API base URL, the scopes and each data-type name in the app.

One-time Google Cloud setup: create a project, enable the **Google Health API**, configure the OAuth consent screen with the read scopes, add yourself as a test user, and create a **Web application** OAuth client with your site under *Authorized JavaScript origins*. All Google Health scopes are **Restricted**: test users work right away, and a public launch needs Google's verification. `VITE_GOOGLE_CLIENT_ID` in `.env` still works as a build-time default.

Sign-in uses Google Identity Services' token model. Tokens are held in memory only and are never written to storage. Google sign-in doesn't work inside the hosted claude.ai preview, so connect from your own deployment or `localhost`.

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
| Strain, recovery, sleep need, stress, VO₂max, segments | See [`docs/FEATURES.md`](docs/FEATURES.md) |

## Code map

```
src/
  lib/        types, geo, metrics (training analytics), body (strain/recovery/sleep/stress/VO₂max/journal),
              segments (matching), challenges, format, gpx, db (IndexedDB v2), demo data
  devices/    bleHeartRate + hrParser, googleHealth (+ Config, Normalize), simulator
  state/      tiny external stores: app data, live sensor stream, activity recorder, shared derived-data cache
  pages/      Feed, Today (6 tabs), Record, ActivityDetail, Training (Progress), Explore (segments, routes, heatmap), Devices, Profile
  components/ RouteMap (Leaflet/OSM), shared UI
```

## Roadmap ideas

Road-snapped route building (OSRM or GraphHopper), all-day stress history, naps in sleep need, a social backend (followers, clubs, comments, shared leaderboards), Health Connect and HealthKit via Capacitor, Google Health webhooks, and a training-plan generator.
