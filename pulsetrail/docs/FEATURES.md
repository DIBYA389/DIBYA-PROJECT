# PulseTrail feature map

This file compares what WHOOP and Strava do with what PulseTrail implements. The ✅ rows are working and covered by tests. The ◐ rows are partial. The ✗ rows are not built and give the reason.

PulseTrail is an original app. It takes ideas from the recovery-wearable and social-training-app genres and uses its own name, design and algorithms. It doesn't reproduce either product's branding or proprietary models. Every score is computed by a formula in `src/lib/`, and the formulas are listed below.

## Body metrics (the recovery-wearable side)

| Concept | What the reference products do | PulseTrail | How |
|---|---|---|---|
| **Day strain, 0–21** | Cardiovascular load across the whole day, on a 0–21 scale based on the Borg exertion scale. The scale is logarithmic, so high values get harder to reach | ✅ | `strainFromLoad = 21·(1 − e^(−load/130))`. Load = heart-rate TRIMP for workouts. Workouts without heart rate use Foster session-RPE (minutes × RPE / 5). Daily movement adds 2.5 per 1,000 steps |
| **Activity strain** | Strain for each workout | ✅ | The same curve applied to the workout's load. Shown on feed cards, the activity page and the Today page |
| **Strain target / coach** | A recommended strain range for the day, based on recovery | ✅ | Green 14–18, yellow 10–14, red 6–10. The coach also says how many minutes in zone 3 would reach the target |
| **Recovery, 0–100 %** | A morning score from HRV, resting HR, respiratory rate, sleep, skin temperature and SpO₂. Green ≥ 67, yellow 34–66, red ≤ 33 | ✅ | Logistic model of z-scores against your own 30-day baseline: `x = 0.55·z(HRV) − 0.35·z(RHR) + 2.5·(sleepPerf − 0.85) − 0.7·max(0, ΔRR − 0.5) − 1.0·max(0, ΔTemp − 0.3) + 0.55`. Each input's contribution in points is shown. Spread floor 5 %, z capped at ±3 |
| **Sleep need** | Changes daily with baseline need, strain, naps and sleep debt | ✅ | Baseline (your setting) + 4 min per strain point above 10 + half of carried debt, capped at 45 min. Debt carries forward at 50 % a night. Naps aren't modelled (◐) |
| **Sleep performance** | Hours asleep ÷ sleep need | ✅ | Capped at 100 % |
| **Sleep efficiency / consistency / restorative** | Separate sleep sub-scores | ✅ | Efficiency = asleep ÷ time in bed. Consistency = 100 − 0.9 × mean SD of bed and wake times over 4 nights (handles midnight wrap-around). Restorative = deep + REM share |
| **Sleep planner** | Bedtimes for Peak, Perform and Get By | ✅ | 100 %, 85 % and 70 % of tonight's need, divided by your recent sleep efficiency, counted back from your wake time |
| **Stress monitor** | Physiological stress through the day | ◐ | Live 0–3 score from heart rate above resting plus HRV suppression versus baseline. Shown only while you're not exercising and only with a live HR source. There's no all-day stress history yet |
| **Journal** | Daily yes/no behaviours, with their effect on recovery | ✅ | 12 behaviours, and you choose which to log. Insights compare mean next-day recovery on yes days with no days, which needs at least 3 of each. They're shown as associations, not causes |
| **Health monitor** | HRV, RHR, respiratory rate, SpO₂ and skin temperature compared with baseline | ✅ | Each metric compared with its 30-day average, colour-coded by direction |
| **Trends / reports** | Weekly and monthly comparisons | ✅ | Week, month and quarter compared with the previous period, plus 12 weeks of averages |
| **Healthspan / biological age** | A proprietary biological-age model | ◐ | Replaced with **fitness age** from estimated VO₂max against HUNT-study population norms. VO₂max comes from the 75th percentile of recent run estimates (ACSM running cost ÷ %HRR), or the Uth HRmax/HRrest ratio if there aren't enough runs |
| Menstrual-cycle insights, blood-pressure insights, coaching chat | Reference-product extras | ✗ | Need extra data sources or clinical validation |

## Training and community (the social-training side)

| Concept | What the reference products do | PulseTrail | How |
|---|---|---|---|
| **Activity recording** | GPS, pace, splits, auto-pause, audio cues | ✅ | Geolocation, or simulated GPS that follows a chosen route. 1 Hz sampling, auto-pause, spoken splits, a screen wake-lock and live day strain |
| **Activity analysis** | Map, pace/HR/elevation charts, splits, zones | ✅ | Map and charts are linked, so moving along a chart moves a marker on the map. Splits are 1 km/mi, or 5 km/mi for rides |
| **Grade-adjusted pace** | Pace corrected for hills | ✅ | Minetti (2002) energy cost of running over ≥ 40 m windows |
| **Relative effort** | HR-based effort score | ✅ | Banister TRIMP |
| **Perceived exertion** | RPE 1–10 slider | ✅ | Saved with the activity and used for load when there's no HR |
| **Segments** | User-created stretches, automatic matching, leaderboards, PR medals | ✅ | Create from any activity with two sliders. Matching: pass within 30 m of start and end, cover 80–130 % of the length, and pass 3 checkpoints within 50 m, so the wrong direction doesn't count. The leaderboard is your own efforts, with 🥇🥈🥉 for historical rank |
| **Live segments** | Real-time comparison with your PR during a ride or run | ✗ | Planned. It needs incremental matching in the recorder |
| **Best efforts** | Fastest 400 m to marathon within any run | ✅ | Interpolated sliding window. Shows PR, 2nd and 3rd medals at the time of the run |
| **Achievements** | PRs and top-3 medals on the activity | ✅ | Best efforts, segment efforts, longest activity, biggest climb |
| **Routes / route builder** | Plan routes on a map, follow them, export GPX | ◐ | Click to add points, close the loop, or mirror for out-and-back. Saved routes can be followed during recording, with distance remaining, and exported as GPX. **No road snapping**: that needs a routing service (OSRM, GraphHopper or Mapbox) |
| **Personal heatmap** | Everywhere you've been, as one map | ✅ | All tracks overlaid with additive opacity, filterable by sport |
| **Fitness & freshness** | CTL, ATL and TSB chart | ✅ | 42- and 7-day EWMA of TRIMP with a 126-day warm-up |
| **Training log** | Calendar of activity | ✅ | 20-week heatmap |
| **Goals** | Weekly, monthly and annual targets | ◐ | Weekly distance goal and daily step goal |
| **Challenges & trophy case** | Monthly challenges and badges | ✅ | 8 monthly challenges, recomputed from history, so past months earn trophies too |
| **Gear** | Shoe and bike mileage, retirement | ✅ | Defaults per sport, distance before PulseTrail, a replacement threshold with warnings, retire/unretire |
| **Streaks** | Consecutive active weeks | ✅ | Calculated with calendar arithmetic so DST changes don't break it |
| **Kudos** | Social reactions | ◐ | Local only |
| Followers, clubs, comments, global leaderboards, beacon / live location sharing, global heatmap | Social network features | ✗ | These need a multi-user backend with accounts, privacy zones and moderation. The data model is ready for one |

## Data sources

| Source | Status |
|---|---|
| Bluetooth Heart Rate Service (0x180D), any broadcasting wearable or strap | ✅ real-time HR, RR intervals and battery |
| Google Health API (Fitbit, including Fitbit Air) | ◐ client written. The endpoint paths and scopes need checking against Google's docs, and the OAuth client needs Google's restricted-scope review before launch |
| GPX import/export | ✅ |
| Health Connect (Android) / HealthKit (iOS) | ✗ these need a native wrapper such as Capacitor |

## Sources consulted

- WHOOP support: [Membership features](https://support.whoop.com/s/article/Membership-Features-Benefits?language=en_US), [WHOOP basics](https://support.whoop.com/s/article/WHOOP-Basics?language=en_US)
- Third-party explainers: [levlaenge.tech guide](https://levlaenge.tech/en/articles/whoop-review-strain-recovery-sleep-coach-guide/), [liveworksleep.com features](https://liveworksleep.com/whoop-app-features/), [zenhealthcare.co.uk scores](https://www.zenhealthcare.co.uk/whoop-scores-explained/)
- Strava support: [Subscription features](https://support.strava.com/hc/en-us/articles/216917657-Strava-Subscription-Features). Overviews: [BikeRadar guide](https://www.bikeradar.com/advice/fitness-and-training/strava-your-complete-guide), [the5krunner hub](https://the5krunner.com/strava/)
- Physiology: Banister TRIMP (1991). Foster session-RPE (2001). Minetti et al., *J Appl Physiol* 2002 (cost of running on gradients). Uth et al., *Eur J Appl Physiol* 2004 (HRmax/HRrest VO₂max). Swain & Leutholtz 1997 (%HRR ≈ %VO₂R). Nes et al., HUNT Fitness Study 2011 (VO₂max norms). Keytel et al. 2005 (HR-based energy expenditure). Tanaka et al. 2001 (HRmax)
