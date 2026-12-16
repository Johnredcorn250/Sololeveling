# Changelog

## 3.0.0 — 2026-12-16 (trial build)
### Renamed and redesigned
- App renamed from GYMLOG to Solo Leveling.
- New colours: black background, neon blue and neon green.
- New icon (diamond, upward chevron, dumbbell), with PNG versions so it shows correctly on iPhone home screens.
- Tabs moved to a bottom bar: Today, Health, Goals, Progress, Recovery.
- Larger buttons and number fields for logging between sets.

### Training
- Logging is now per set (each set's own weight and reps) instead of one sets × reps entry.
- Fixed exercise list with autocomplete (31 exercises), plus your own custom exercises.
- Effort tap (Easy / Good / Hard) after each exercise.
- Unusual-entry check: a set more than 15% stronger than last session asks you to confirm.
- Sessions can be logged on a past date, and any past session can be edited or deleted.

### Progressive overload suggester (new)
- A Quest card shows the next target for every exercise, using double progression with 2.5 kg steps.
- Rep ranges: 8–12 by default, 15–25 for shrugs and wrist curls. Editable per exercise.
- Holds increases after recent pain of 5+, restarts at about 90% after 10+ days off, and suggests deloads after stalls or about 7 weeks of steady work.
- 8-week projection chart based on how often you train each lift.

### Health (new)
- Daily check-in: resting pulse, sleep hours and quality, energy, stress, water, steps, soreness and body weight. No medical equipment needed.
- 7-day averages and trend charts (4 weeks, 3 months, 1 year).
- Monthly self-check card with a month summary, checklist and blood pressure log.
- Annual physical card, matching the 28 December calendar reminder.
- Waist measurement deliberately left out until after the trial.

### Rank and level (rebuilt)
- Rank is now based on real strength (estimated one-rep max ÷ body weight on the day) across 7 main lifts, with confirmation sessions and minimum time in each rank. The old points system that allowed B-rank in under a month is removed.
- Rank starts fresh from the first day you open this version. You can change the fresh-start date in Profile and settings.
- New Level system rewards consistency separately.
- Rank shows Inactive after 21 days without training.

### Goals
- Study tab replaced by Goals: lift working weight, body weight, sessions per week or sleep average, each with a deadline and automatic progress.
- 2026 Windmill Dunk Study data kept as a read-only archive.

### Fixes
- Charts now work offline (Chart.js stored in the app instead of loaded from the internet, version pinned).
- Offline cache now includes every file the app needs.
- Removed unused files: old `app.js` and `styles.css` prototypes and `Downloadable history` (an old copy of the app).

### Data
- One-time automatic conversion of GYMLOG v2 history, profile, study logs and in-progress workout. Old data keys are kept untouched as a safety copy.
- New backup format. Import accepts both new and old backups.
