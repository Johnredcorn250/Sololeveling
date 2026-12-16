# Solo Leveling

Personal gym progress and health tracker. Installable on your phone, works offline, and keeps all data on the device. No account, no server.

## What it does
- **Today**: hologram muscle map (this raid, last 7 days, recovery), daily health check-in, raid timer, per-set logging (weight × reps), an effort tap (Easy / Good / Hard) and a Quest card with the next-session target for each exercise.
- **Health**: check-ins for any date, 7-day averages, trend charts, a monthly self-check card with a blood pressure log, and the annual physical reminder.
- **Goals**: progressive overload Quests for every exercise trained in the last 6 weeks, an 8-week projection, your own goals with deadlines, and the read-only 2026 Windmill Dunk Study archive.
- **Progress**: strength-based Hunter rank, consistency Level, main-lift table, weekly comparison, lift charts, full history with edit and delete, past-session logging, backup export and import.
- **Recovery**: stretches for the muscles you trained.

## Files
| File | Purpose |
|---|---|
| `index.html` | Page structure |
| `styles.css` | Look and colours |
| `app.js` | All app logic |
| `data.js` | Exercise library, strength standards, rank rules, check-in fields |
| `data-legacy.js` | Stretch library and body map carried over from GYMLOG v2 |
| `vendor/chart.umd.min.js` | Chart.js 4.4.7, stored locally so charts work offline |
| `vendor/body-model.js` | Anatomical body model for the hologram muscle map |
| `sw.js` | Offline cache |
| `manifest.webmanifest`, `icon*.png`, `icon.svg`, `apple-touch-icon.png` | Install and home-screen icon |

## How rank works
Rank (E → S) measures strength. For each main lift (bench press, squat, hamstring curl, machine overhead press, lat pulldown, pull-up, bicep curl) the app takes your best estimated one-rep max from the last 28 days, divides it by your body weight on that date and compares it to published strength standards. At least 4 main lifts must be logged. To move up one rank you must:
1. average the next tier across your main lifts,
2. confirm it in 2 sessions at least 7 days apart, and
3. have held your current rank for the minimum time (D 2 weeks, C 6 weeks, B 3 months, A 6 months, S 1 year).

Level is separate and rewards consistency: training day 10 XP, check-in 2 XP, week with 3+ sessions 15 XP, blood pressure check 5 XP.

## Progressive overload rules (double progression)
- All sets at the top of the rep range and effort not Hard → add 2.5 kg.
- Sets inside the range → same weight, aim for one more rep.
- Below the range once → hold. Twice in a row → drop about 10%.
- More than 10 days since the last session → restart at about 90%.
- No progress over 3 sessions, or about 7 weeks of steady work → one deload session.
- Pain of 5+ logged in the last 3 days → no weight increases.

## Updating the app
1. Edit the files and **change `CACHE` in `sw.js`** (for example `sololeveling-3.0.1`). Without this, phones keep showing the old version.
2. Upload the changed files to GitHub. GitHub Pages republishes within about a minute.
3. Close and reopen the app on your phone. It reloads itself once when the new version takes over.

## Customising
- Add or change exercises, rep ranges and rank lifts: `data.js` → `EXERCISES`.
- Change rank difficulty: `data.js` → `RANKS` (minimum days), `CONFIRM_SESSIONS`, `CONFIRM_GAP_DAYS`, `RANK_LIFTS` (standards).
- Change the smallest weight jump: `data.js` → `WEIGHT_STEP`.
- Which muscles an exercise works: `data.js` → `MUSCLE_MAP`.
- Colours: `styles.css` → `:root`.

## Data
Stored in the browser's `localStorage` under keys starting with `sl3_`. Old GYMLOG keys (`gymlog_*`) are kept untouched after the one-time conversion. Data does not sync between devices. Use **Progress → Export backup** monthly. **Import backup** accepts Solo Leveling backups and old GYMLOG backups.

## Credits
- Body model: [react-muscle-highlighter](https://www.npmjs.com/package/react-muscle-highlighter), MIT licence. The full licence text is at the top of `vendor/body-model.js`.
- Charts: [Chart.js](https://www.chartjs.org), MIT licence.
