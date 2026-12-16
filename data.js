/* =====================================================================
   SOLO LEVELING — reference data
   Exercise library, strength standards and rank rules.
   Edit this file to add exercises or tune the rank system.
   ===================================================================== */

const BODY_PARTS = ['Chest', 'Back', 'Shoulders', 'Arms', 'Legs', 'Core', 'Full Body'];

/* Smallest weight jump available at your gym (kg). */
const WEIGHT_STEP = 2.5;

/* ---------- Main lifts used for RANK ----------
   coef = multiples of body weight (estimated 1-rep max) needed for
   tiers D, C, B, A, S. Below the D value = E.
   Values are approximations from published strength standards
   (Strength Level / ExRx) for an adult male lifter. Machine lifts vary
   between brands, so treat those tiers as a guide, not an exact score.
   Pull-up uses body weight + any added weight as the load. */
const RANK_LIFTS = {
  bench:   { label: 'Bench press',            coef: [0.60, 0.85, 1.15, 1.55, 2.05] },
  squat:   { label: 'Squat',                  coef: [0.75, 1.10, 1.50, 2.05, 2.65] },
  hamcurl: { label: 'Hamstring curl',         coef: [0.35, 0.55, 0.80, 1.10, 1.45] },
  mohp:    { label: 'Machine overhead press', coef: [0.40, 0.60, 0.85, 1.15, 1.50] },
  latpd:   { label: 'Lat pulldown',           coef: [0.50, 0.75, 1.00, 1.30, 1.65] },
  pullup:  { label: 'Pull-up',                coef: [1.00, 1.15, 1.40, 1.65, 1.95] },
  curl:    { label: 'Bicep curl',             coef: [0.20, 0.40, 0.60, 0.85, 1.15] }
};
/* Women's standards are roughly this fraction of men's. */
const FEMALE_SCALE = 0.65;

/* You need data on at least this many main lifts (last 28 days) to be ranked. */
const MIN_LIFTS_FOR_RANK = 4;

/* Rank ladder. minDays = minimum days you must hold the PREVIOUS rank
   before this one can be earned. */
const RANKS = [
  { id: 'E', title: 'E-Class Awakened',     minDays: 0,   color: '#7a8691' },
  { id: 'D', title: 'Active Hunter',        minDays: 14,  color: '#2bd977' },
  { id: 'C', title: 'Solid Tanker',         minDays: 42,  color: '#39ff88' },
  { id: 'B', title: 'High-Rank Striker',    minDays: 91,  color: '#33a8ff' },
  { id: 'A', title: 'Elite Raid Leader',    minDays: 182, color: '#00d4ff' },
  { id: 'S', title: 'National Level Hunter', minDays: 365, color: '#e6fbff' }
];
const CONFIRM_SESSIONS = 2;      // sessions that must meet the next tier
const CONFIRM_GAP_DAYS = 7;      // ...at least this many days apart
const INACTIVE_DAYS = 21;        // no training for this long = Inactive
const RANK_WINDOW_DAYS = 28;     // best lift in the last N days counts

/* ---------- Exercise library ----------
   range  = target rep range for the overload suggester
   rank   = which main lift it counts toward (optional)
   factor = multiplier before comparing to the standard (e.g. one dumbbell)
   bw     = body-weight exercise: weight field = ADDED weight */
const EXERCISES = [
  // Chest
  { id: 'bench',        name: 'Bench press',              part: 'Chest',     range: [8, 12], rank: 'bench' },
  { id: 'incline_db',   name: 'Incline dumbbell press',   part: 'Chest',     range: [8, 12] },
  { id: 'chest_fly',    name: 'Machine chest fly',        part: 'Chest',     range: [8, 12] },
  { id: 'dips',         name: 'Dips',                     part: 'Chest',     range: [8, 12], bw: true },
  { id: 'pushup',       name: 'Push-up',                  part: 'Chest',     range: [8, 12], bw: true },
  // Back
  { id: 'latpd',        name: 'Lat pulldown',             part: 'Back',      range: [8, 12], rank: 'latpd' },
  { id: 'pullup',       name: 'Pull-up',                  part: 'Back',      range: [8, 12], rank: 'pullup', bw: true },
  { id: 'cable_row',    name: 'Seated cable row',         part: 'Back',      range: [8, 12] },
  { id: 'bb_row',       name: 'Barbell row',              part: 'Back',      range: [8, 12] },
  { id: 'deadlift',     name: 'Deadlift',                 part: 'Back',      range: [8, 12] },
  { id: 'shrug',        name: 'Shrugs',                   part: 'Back',      range: [15, 25] },
  // Shoulders
  { id: 'mohp',         name: 'Machine overhead press',   part: 'Shoulders', range: [8, 12], rank: 'mohp' },
  { id: 'db_ohp',       name: 'Dumbbell shoulder press',  part: 'Shoulders', range: [8, 12] },
  { id: 'lat_raise',    name: 'Lateral raise',            part: 'Shoulders', range: [8, 12] },
  { id: 'rear_delt',    name: 'Rear delt fly',            part: 'Shoulders', range: [8, 12] },
  // Arms
  { id: 'curl_bb',      name: 'Barbell or EZ-bar curl',   part: 'Arms',      range: [8, 12], rank: 'curl' },
  { id: 'curl_db',      name: 'Dumbbell curl (per hand)', part: 'Arms',      range: [8, 12], rank: 'curl', factor: 1.7 },
  { id: 'hammer',       name: 'Hammer curl',              part: 'Arms',      range: [8, 12] },
  { id: 'tri_push',     name: 'Triceps pushdown',         part: 'Arms',      range: [8, 12] },
  { id: 'skull',        name: 'Skull crusher',            part: 'Arms',      range: [8, 12] },
  { id: 'wrist_curl',   name: 'Wrist curl',               part: 'Arms',      range: [15, 25] },
  { id: 'rev_wrist',    name: 'Reverse wrist curl',       part: 'Arms',      range: [15, 25] },
  // Legs
  { id: 'squat',        name: 'Squat',                    part: 'Legs',      range: [8, 12], rank: 'squat' },
  { id: 'leg_press',    name: 'Leg press',                part: 'Legs',      range: [8, 12] },
  { id: 'rdl',          name: 'Romanian deadlift',        part: 'Legs',      range: [8, 12] },
  { id: 'hamcurl',      name: 'Hamstring curl (machine)', part: 'Legs',      range: [8, 12], rank: 'hamcurl' },
  { id: 'leg_ext',      name: 'Leg extension',            part: 'Legs',      range: [8, 12] },
  { id: 'calf',         name: 'Calf raise',               part: 'Legs',      range: [8, 12] },
  { id: 'lunge',        name: 'Walking lunge',            part: 'Legs',      range: [8, 12] },
  // Core
  { id: 'cable_crunch', name: 'Cable crunch',             part: 'Core',      range: [8, 12] },
  { id: 'leg_raise',    name: 'Hanging leg raise',        part: 'Core',      range: [8, 12], bw: true }
];

/* Used to match exercise names from the old GYMLOG history to the library. */
const LEGACY_NAME_MATCH = [
  [/incline/i, 'incline_db'],
  [/bench/i, 'bench'],
  [/romanian|rdl/i, 'rdl'],
  [/dead\s?lift/i, 'deadlift'],
  [/leg\s?press/i, 'leg_press'],
  [/squat/i, 'squat'],
  [/ham(string)?\s?curl|leg\s?curl/i, 'hamcurl'],
  [/leg\s?ext/i, 'leg_ext'],
  [/calf/i, 'calf'],
  [/lunge/i, 'lunge'],
  [/(machine|shoulder|overhead|military)\s?press|ohp/i, 'mohp'],
  [/lat(eral)?\s?raise/i, 'lat_raise'],
  [/rear\s?delt/i, 'rear_delt'],
  [/pull\s?-?\s?down|pulldown/i, 'latpd'],
  [/pull\s?-?\s?up|chin\s?-?\s?up/i, 'pullup'],
  [/cable\s?row|seated\s?row/i, 'cable_row'],
  [/row/i, 'bb_row'],
  [/shrug/i, 'shrug'],
  [/reverse\s?wrist/i, 'rev_wrist'],
  [/wrist|forearm/i, 'wrist_curl'],
  [/hammer/i, 'hammer'],
  [/dumbbell\s?curl|db\s?curl/i, 'curl_db'],
  [/curl/i, 'curl_bb'],
  [/push\s?down|tricep/i, 'tri_push'],
  [/skull/i, 'skull'],
  [/dip/i, 'dips'],
  [/push\s?-?\s?up/i, 'pushup'],
  [/fly|pec\s?deck/i, 'chest_fly'],
  [/crunch/i, 'cable_crunch'],
  [/leg\s?raise/i, 'leg_raise']
];

/* Daily check-in fields (no medical equipment needed). */
const CHECKIN_FIELDS = [
  { key: 'pulse',    label: 'Resting pulse',  unit: 'bpm',    type: 'number', min: 30, max: 130, step: 1, hint: 'Count your wrist pulse for 60 s after waking' },
  { key: 'sleepH',   label: 'Sleep',          unit: 'h',      type: 'number', min: 0, max: 16, step: 0.5 },
  { key: 'sleepQ',   label: 'Sleep quality',  unit: '/5',     type: 'scale',  min: 1, max: 5 },
  { key: 'energy',   label: 'Energy / mood',  unit: '/5',     type: 'scale',  min: 1, max: 5 },
  { key: 'stress',   label: 'Stress',         unit: '/5',     type: 'scale',  min: 1, max: 5 },
  { key: 'water',    label: 'Water',          unit: 'glasses', type: 'stepper', min: 0, max: 30 },
  { key: 'steps',    label: 'Steps',          unit: '',       type: 'number', min: 0, max: 80000, step: 1, hint: 'From your phone health app' },
  { key: 'soreness', label: 'Soreness / pain', unit: '/10',   type: 'number', min: 0, max: 10, step: 1 },
  { key: 'weight',   label: 'Body weight',    unit: 'kg',     type: 'number', min: 30, max: 250, step: 0.1, hint: 'Optional — 2-3 times a week' }
];

/* ---------- Muscle map (hologram body) ----------
   p = primary muscles (1 set counts as 1), s = helper muscles (counts as 0.5).
   Muscle groups: chest, delts, reardelts, traps, lats, lowerback, biceps,
   triceps, forearms, abs, obliques, quads, hamstrings, glutes, adductors, calves */
const MUSCLE_MAP = {
  bench:        { p: ['chest'], s: ['delts', 'triceps'] },
  incline_db:   { p: ['chest'], s: ['delts', 'triceps'] },
  chest_fly:    { p: ['chest'], s: ['delts'] },
  dips:         { p: ['chest', 'triceps'], s: ['delts'] },
  pushup:       { p: ['chest'], s: ['delts', 'triceps', 'abs'] },
  latpd:        { p: ['lats'], s: ['biceps', 'reardelts', 'forearms'] },
  pullup:       { p: ['lats'], s: ['biceps', 'reardelts', 'forearms'] },
  cable_row:    { p: ['lats'], s: ['biceps', 'reardelts', 'traps'] },
  bb_row:       { p: ['lats'], s: ['biceps', 'reardelts', 'lowerback'] },
  deadlift:     { p: ['hamstrings', 'glutes', 'lowerback'], s: ['traps', 'forearms', 'quads', 'lats'] },
  shrug:        { p: ['traps'], s: ['forearms'] },
  mohp:         { p: ['delts'], s: ['triceps', 'traps'] },
  db_ohp:       { p: ['delts'], s: ['triceps', 'traps'] },
  lat_raise:    { p: ['delts'], s: ['traps'] },
  rear_delt:    { p: ['reardelts'], s: ['traps', 'lats'] },
  curl_bb:      { p: ['biceps'], s: ['forearms'] },
  curl_db:      { p: ['biceps'], s: ['forearms'] },
  hammer:       { p: ['biceps', 'forearms'], s: [] },
  tri_push:     { p: ['triceps'], s: [] },
  skull:        { p: ['triceps'], s: [] },
  wrist_curl:   { p: ['forearms'], s: [] },
  rev_wrist:    { p: ['forearms'], s: [] },
  squat:        { p: ['quads', 'glutes'], s: ['adductors', 'hamstrings', 'lowerback'] },
  leg_press:    { p: ['quads', 'glutes'], s: ['adductors', 'hamstrings'] },
  rdl:          { p: ['hamstrings', 'glutes'], s: ['lowerback', 'forearms'] },
  hamcurl:      { p: ['hamstrings'], s: ['calves'] },
  leg_ext:      { p: ['quads'], s: [] },
  calf:         { p: ['calves'], s: [] },
  lunge:        { p: ['quads', 'glutes'], s: ['hamstrings', 'adductors'] },
  cable_crunch: { p: ['abs'], s: ['obliques'] },
  leg_raise:    { p: ['abs'], s: ['obliques', 'forearms'] }
};
/* Used for your own custom exercises, based on the body part you chose. */
const PART_MUSCLES = {
  Chest: { p: ['chest'], s: ['delts', 'triceps'] },
  Back: { p: ['lats'], s: ['biceps', 'reardelts'] },
  Shoulders: { p: ['delts'], s: [] },
  Arms: { p: [], s: ['biceps', 'triceps'] },
  Legs: { p: ['quads'], s: ['hamstrings', 'glutes'] },
  Core: { p: ['abs'], s: ['obliques'] },
  'Full Body': { p: [], s: ['quads', 'lats', 'chest'] }
};
const MUSCLE_NAMES = {
  chest: 'Chest', delts: 'Front and side delts', reardelts: 'Rear delts', traps: 'Traps',
  lats: 'Lats and upper back', lowerback: 'Lower back', biceps: 'Biceps', triceps: 'Triceps',
  forearms: 'Forearms', abs: 'Abs', obliques: 'Obliques', quads: 'Quads', hamstrings: 'Hamstrings',
  glutes: 'Glutes', adductors: 'Adductors', calves: 'Calves'
};
/* Which parts of the body model belong to which muscle group. */
const MODEL_GROUPS = {
  F: { chest: 'chest', obliques: 'obliques', abs: 'abs', biceps: 'biceps', triceps: 'triceps', trapezius: 'traps', deltoids: 'delts', adductors: 'adductors', quadriceps: 'quads', tibialis: 'calves', calves: 'calves', forearm: 'forearms' },
  B: { trapezius: 'traps', deltoids: 'reardelts', 'upper-back': 'lats', triceps: 'triceps', 'lower-back': 'lowerback', forearm: 'forearms', gluteal: 'glutes', adductors: 'adductors', hamstring: 'hamstrings', calves: 'calves' }
};
