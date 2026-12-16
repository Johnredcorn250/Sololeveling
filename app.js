/* =====================================================================
   SOLO LEVELING v3 — app logic
   All data stays on this device (localStorage). Nothing is sent anywhere.
   ===================================================================== */
'use strict';

const APP_VERSION = '3.1.0';
const K = {
  profile: 'sl3_profile', sessions: 'sl3_sessions', current: 'sl3_current',
  checkins: 'sl3_checkins', bp: 'sl3_bp', goals: 'sl3_goals', customEx: 'sl3_custom_ex',
  exSettings: 'sl3_ex_settings', archive: 'sl3_archive', meta: 'sl3_meta'
};
const LEGACY_KEYS = ['gymlog_current', 'gymlog_history', 'gymlog_profile', 'gymlog_unit_prefs',
  'gymlog_pain_log', 'gymlog_test_results', 'gymlog_windmill_attempts'];

/* ---------------- Utilities ---------------- */
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = n => String(n).padStart(2, '0');
const ymd = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseYmd = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const daysBetween = (a, b) => Math.round((parseYmd(b) - parseYmd(a)) / 864e5);
const addDays = (s, n) => { const d = parseYmd(s); d.setDate(d.getDate() + n); return ymd(d); };
const today = () => ymd();
const fmtDate = s => parseYmd(s).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
const fmtShort = s => parseYmd(s).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
const r1 = n => Math.round(n * 10) / 10;
const roundStep = x => Math.max(0, Math.round(x / WEIGHT_STEP) * WEIGHT_STEP);
const avg = a => a.length ? a.reduce((s, x) => s + x, 0) / a.length : null;
const uid = () => Date.now() + Math.floor(Math.random() * 1000);
const mondayOf = s => { const d = parseYmd(s); const wd = (d.getDay() + 6) % 7; d.setDate(d.getDate() - wd); return ymd(d); };
const fmtDur = ms => { const s = Math.floor(ms / 1000); return `${pad(Math.floor(s / 3600))}:${pad(Math.floor(s % 3600 / 60))}:${pad(s % 60)}`; };

function load(key, fallback) {
  try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; } catch (e) { return fallback; }
}
function save(key, value) { localStorage.setItem(key, JSON.stringify(value)); }

/* ---------------- State ---------------- */
let profile, sessions, current, checkins, bpLog, goals, customEx, exSettings, archive, meta;
const charts = {};
let activeTab = 'today';
let timerHandle = null;
let historyLimit = 15;

function emptyCurrent() { return { date: today(), entries: [], activeExId: null, timerStart: null, elapsed: 0, running: false }; }

function loadAll() {
  profile = load(K.profile, null);
  sessions = load(K.sessions, []);
  current = load(K.current, null) || emptyCurrent();
  checkins = load(K.checkins, {});
  bpLog = load(K.bp, []);
  goals = load(K.goals, []);
  customEx = load(K.customEx, []);
  exSettings = load(K.exSettings, {});
  archive = load(K.archive, null);
  meta = load(K.meta, {});
}
function saveAll() {
  save(K.profile, profile); save(K.sessions, sessions); save(K.current, current); save(K.checkins, checkins);
  save(K.bp, bpLog); save(K.goals, goals); save(K.customEx, customEx); save(K.exSettings, exSettings);
  if (archive) save(K.archive, archive);
  save(K.meta, meta);
}

/* ---------------- Migration from GYMLOG v2 ----------------
   Reads the old keys and converts them. The old keys are NOT deleted,
   so nothing is lost if anything goes wrong. */
function matchLegacyExercise(name, bodyPart) {
  for (const [re, id] of LEGACY_NAME_MATCH) if (re.test(name || '')) return id;
  return null;
}
function migrateFromV2() {
  const oldHist = load('gymlog_history', []);
  const oldProf = load('gymlog_profile', {});
  const oldCur = load('gymlog_current', {});
  profile = {
    sex: oldProf.sex === 'female' ? 'female' : 'male',
    height: oldProf.height || null, age: oldProf.age || null,
    weight: oldProf.weight || null, bodyFat: oldProf.bodyFat || null,
    startDate: today(), lastPhysical: null
  };
  const convertEx = ex => {
    let exId = matchLegacyExercise(ex.name, ex.bodyPart);
    if (!exId) exId = ensureCustomExercise(ex.name, BODY_PARTS.includes(ex.bodyPart) ? ex.bodyPart : 'Full Body', [8, 12], false);
    const n = Math.max(1, parseInt(ex.sets) || 1);
    const w = r1(parseFloat(ex.weight) || 0), r = parseInt(ex.reps) || 0;
    return { exId, name: exById(exId).name, sets: Array.from({ length: n }, () => ({ w, r })), effort: null };
  };
  sessions = (Array.isArray(oldHist) ? oldHist : []).map(s => ({
    id: s.id || uid(),
    date: ymd(new Date(s.date)),
    duration: s.duration || 0,
    type: s.sessionType || '',
    pain: Math.max(s.kneePain || 0, s.backPain || 0),
    rpe: s.rpe || null,
    notes: s.notes || '',
    entries: (s.exercises || []).map(convertEx),
    legacy: true
  })).sort((a, b) => a.date.localeCompare(b.date));
  if (Array.isArray(oldCur.exercises) && oldCur.exercises.length) {
    current = emptyCurrent();
    current.entries = mergeEntries(oldCur.exercises.map(convertEx));
  }
  const tests = load('gymlog_test_results', []);
  (tests || []).forEach(t => {
    if (t.bodyweight && t.date) { checkins[t.date] = checkins[t.date] || {}; checkins[t.date].weight = t.bodyweight; }
  });
  archive = {
    painLog: load('gymlog_pain_log', []), testResults: tests || [],
    windmillAttempts: load('gymlog_windmill_attempts', []), importedAt: new Date().toISOString()
  };
  meta.migratedFromV2 = new Date().toISOString();
}
function mergeEntries(entries) {
  const out = [];
  entries.forEach(e => {
    const ex = out.find(o => o.exId === e.exId);
    if (ex) ex.sets.push(...e.sets); else out.push(e);
  });
  return out;
}

/* ---------------- Exercises ---------------- */
function allExercises() { return [...EXERCISES, ...customEx]; }
function exById(id) { return allExercises().find(e => e.id === id) || { id, name: id, part: 'Full Body', range: [8, 12] }; }
function exByName(name) { const n = (name || '').trim().toLowerCase(); return allExercises().find(e => e.name.toLowerCase() === n); }
function rangeFor(id) { return (exSettings[id] && exSettings[id].range) || exById(id).range || [8, 12]; }
function ensureCustomExercise(name, part, range, bw) {
  const existing = exByName(name);
  if (existing) return existing.id;
  const id = 'c_' + uid();
  customEx.push({ id, name: name.trim(), part, range, bw: !!bw, custom: true });
  return id;
}

/* ---------------- Body weight and strength maths ---------------- */
function bodyweightOn(date) {
  const dates = Object.keys(checkins).filter(d => checkins[d].weight).sort();
  let bw = null;
  for (const d of dates) { if (d <= date) bw = checkins[d].weight; else break; }
  if (bw == null && dates.length) bw = checkins[dates[0]].weight;
  return bw || profile.weight || (profile.sex === 'female' ? 60 : 75);
}
function latestWeight() {
  const dates = Object.keys(checkins).filter(d => checkins[d].weight).sort();
  return dates.length ? { date: dates[dates.length - 1], w: checkins[dates[dates.length - 1]].weight } : null;
}
/* Estimated 1-rep max (Epley). Reps above 15 are capped because the
   formula over-estimates at very high reps. */
function e1rm(set, ex, date) {
  if (!set || !(set.r > 0)) return 0;
  const load = (set.w || 0) + (ex.bw ? bodyweightOn(date) : 0);
  if (load <= 0) return 0;
  return set.r === 1 ? load : load * (1 + Math.min(set.r, 15) / 30);
}
function entryBestE1rm(entry, date) { const ex = exById(entry.exId); return Math.max(0, ...entry.sets.map(s => e1rm(s, ex, date))); }
function entryTopWeight(entry) { return Math.max(0, ...entry.sets.filter(s => s.r > 0).map(s => s.w || 0)); }
function entryVolume(entry) { return entry.sets.reduce((a, s) => a + (s.w || 0) * (s.r || 0), 0); }
function sessionVolume(s) { return s.entries.reduce((a, e) => a + entryVolume(e), 0); }
function sortedSessions(desc = false) { return [...sessions].sort((a, b) => desc ? b.date.localeCompare(a.date) || b.id - a.id : a.date.localeCompare(b.date) || a.id - b.id); }
function exerciseHistory(exId) {
  const out = [];
  sortedSessions(true).forEach(s => s.entries.forEach(e => { if (e.exId === exId && e.sets.some(x => x.r > 0)) out.push({ date: s.date, entry: e, session: s }); }));
  return out;
}

/* ---------------- Rank ---------------- */
function liftTier(key, best, bw) {
  const scale = profile.sex === 'female' ? FEMALE_SCALE : 1;
  const ratio = best / bw;
  return RANK_LIFTS[key].coef.filter(c => ratio >= c * scale).length; // 0 = E ... 5 = S
}
function strengthSnapshot(date) {
  const from = addDays(date, -RANK_WINDOW_DAYS);
  const lifts = {};
  sessions.forEach(s => {
    if (s.date <= from || s.date > date) return;
    s.entries.forEach(e => {
      const ex = exById(e.exId);
      if (!ex.rank) return;
      const best = entryBestE1rm(e, s.date) * (ex.factor || 1);
      if (!lifts[ex.rank] || best > lifts[ex.rank].best) lifts[ex.rank] = { best, date: s.date };
    });
  });
  const bw = bodyweightOn(date);
  Object.keys(lifts).forEach(k => { lifts[k].ratio = lifts[k].best / bw; lifts[k].tier = liftTier(k, lifts[k].best, bw); });
  const tiers = Object.values(lifts).map(l => l.tier);
  const qualifying = tiers.length >= MIN_LIFTS_FOR_RANK ? Math.floor(avg(tiers)) : null;
  return { lifts, qualifying, count: tiers.length, avgTier: tiers.length ? avg(tiers) : null };
}
/* Replays every session since the fresh-start date. Rank only moves up one
   tier at a time, after CONFIRM_SESSIONS qualifying sessions at least
   CONFIRM_GAP_DAYS apart AND the minimum time in the current rank. */
function computeRank() {
  const start = profile.startDate;
  const dates = [...new Set(sessions.filter(s => s.date >= start).map(s => s.date))].sort();
  let r = 0, since = start, confirms = [];
  const log = [];
  for (const d of dates) {
    if (r >= RANKS.length - 1) break;
    const q = strengthSnapshot(d).qualifying;
    if (q != null && q > r) confirms.push(d);
    const gateOk = daysBetween(since, d) >= RANKS[r + 1].minDays;
    if (confirms.length >= CONFIRM_SESSIONS && daysBetween(confirms[0], d) >= CONFIRM_GAP_DAYS && gateOk) {
      r += 1; since = d; log.push({ date: d, rank: RANKS[r].id });
      confirms = (q != null && q > r) ? [d] : [];
    }
  }
  const t = today();
  const lastSession = sessions.length ? sortedSessions(true)[0].date : null;
  const next = r < RANKS.length - 1 ? RANKS[r + 1] : null;
  return {
    idx: r, rank: RANKS[r], since, confirms, log, next,
    snapshot: strengthSnapshot(t),
    gateDaysLeft: next ? Math.max(0, next.minDays - daysBetween(since, t)) : 0,
    inactive: !lastSession || daysBetween(lastSession, t) > INACTIVE_DAYS,
    lastSession
  };
}

/* ---------------- Level (effort and consistency) ---------------- */
function computeLevel() {
  const start = profile.startDate;
  const sessDays = [...new Set(sessions.filter(s => s.date >= start).map(s => s.date))];
  const ciDays = Object.keys(checkins).filter(d => d >= start && Object.keys(checkins[d]).length > 1);
  const weeks = {};
  sessDays.forEach(d => { const w = mondayOf(d); weeks[w] = (weeks[w] || 0) + 1; });
  const goodWeeks = Object.values(weeks).filter(n => n >= 3).length;
  const bpCount = bpLog.filter(b => b.date >= start).length;
  const xp = sessDays.length * 10 + ciDays.length * 2 + goodWeeks * 15 + bpCount * 5;
  let L = 1; while (50 * (L + 1) * L <= xp) L++;
  const floor = 50 * L * (L - 1), ceil = 50 * (L + 1) * L;
  return { level: L, xp, floor, ceil, pct: (xp - floor) / (ceil - floor) * 100, sessDays: sessDays.length, ciDays: ciDays.length, goodWeeks };
}

/* ---------------- Recent pain ---------------- */
function recentPain(days) {
  const from = addDays(today(), -days);
  const ci = Object.keys(checkins).some(d => d >= from && (checkins[d].soreness || 0) >= 5);
  const ss = sessions.some(s => s.date >= from && (s.pain || 0) >= 5);
  return ci || ss;
}

/* ---------------- Progressive overload suggester ---------------- */
function fmtLoad(ex, w) { return ex.bw ? (w > 0 ? `BW + ${r1(w)} kg` : 'Body weight') : `${r1(w)} kg`; }
function suggest(exId) {
  const ex = exById(exId);
  const [lo, hi] = rangeFor(exId);
  const h = exerciseHistory(exId);
  if (!h.length) return { kind: 'new', label: 'First session', value: `${lo}–${hi} reps`, reason: `Choose a weight you can lift for ${lo}–${hi} clean reps on every set. Suggestions start after this session.` };
  const last = h[0];
  const W = entryTopWeight(last.entry);
  const topReps = last.entry.sets.filter(s => s.w === W && s.r > 0).map(s => s.r);
  const minR = Math.min(...topReps);
  const nSets = Math.max(2, last.entry.sets.filter(s => s.r > 0).length);
  const gap = daysBetween(last.date, today());
  const pain = recentPain(3);
  const lastTxt = `Last (${fmtShort(last.date)}): ${fmtLoad(ex, W)} × ${topReps.join(', ')}`;

  if (gap > 10) {
    const w = roundStep(W * 0.9);
    return { kind: 'hold', label: 'Return', w, reps: lo, sets: nSets, value: `${fmtLoad(ex, w)} × ${lo}`, reason: `${gap} days since you last trained this. Restart at about 90% and build back up. ${lastTxt}` };
  }
  // Stall: no improvement in estimated max across the last 3 sessions
  if (h.length >= 4) {
    const e = h.slice(0, 4).map(x => entryBestE1rm(x.entry, x.date));
    if (e[0] <= e[3] && e[1] <= e[3] && e[2] <= e[3]) {
      const w = roundStep(W * 0.9);
      return { kind: 'reduce', label: 'Deload', w, reps: lo, sets: Math.max(2, nSets - 1), value: `${fmtLoad(ex, w)} × ${lo}, ${Math.max(2, nSets - 1)} sets`, reason: `No progress over your last 3 sessions. Take one lighter session to recover, then build again. ${lastTxt}` };
    }
  }
  // Planned deload after ~7 weeks of continuous work on this lift
  let blockStart = h[h.length - 1].date;
  for (let i = 0; i < h.length - 1; i++) {
    const a = entryTopWeight(h[i].entry), b = entryTopWeight(h[i + 1].entry);
    // A lighter session (8%+ drop) or a break of 10+ days counts as recovery
    if ((b > 0 && a <= b * 0.92) || daysBetween(h[i + 1].date, h[i].date) > 10) { blockStart = h[i].date; break; }
  }
  if (daysBetween(blockStart, today()) >= 49 && h.length >= 8) {
    const w = roundStep(W * 0.9);
    return { kind: 'reduce', label: 'Planned deload', w, reps: lo, sets: Math.max(2, nSets - 1), value: `${fmtLoad(ex, w)} × ${lo}, ${Math.max(2, nSets - 1)} sets`, reason: `About 7 weeks of steady work on this lift. One lighter session now lowers injury risk. ${lastTxt}` };
  }
  if (minR >= hi) {
    if (pain) return { kind: 'hold', label: 'Hold', w: W, reps: hi, sets: nSets, value: `${fmtLoad(ex, W)} × ${hi}`, reason: `You hit the top of the range, but pain of 5+ was logged in the last 3 days. Hold the weight until it settles. ${lastTxt}` };
    if (last.entry.effort === 'hard') return { kind: 'hold', label: 'Repeat', w: W, reps: hi, sets: nSets, value: `${fmtLoad(ex, W)} × ${hi}`, reason: `Top of the range, but it felt hard. Repeat it once at "Good" effort before adding weight. ${lastTxt}` };
    const w = W + WEIGHT_STEP;
    return { kind: 'up', label: 'Level up', w, reps: lo, sets: nSets, value: `${fmtLoad(ex, w)} × ${lo}+`, reason: `All sets reached ${hi} reps. Add ${WEIGHT_STEP} kg and work back up from ${lo}. ${lastTxt}` };
  }
  if (minR >= lo) {
    const target = Math.min(hi, minR + 1);
    return { kind: 'up', label: 'Add a rep', w: W, reps: target, sets: nSets, value: `${fmtLoad(ex, W)} × ${target}`, reason: `Same weight. Aim for ${target} reps on every set. ${lastTxt}` };
  }
  const prev = h[1];
  const prevMissed = prev && entryTopWeight(prev.entry) === W && Math.min(...prev.entry.sets.filter(s => s.w === W && s.r > 0).map(s => s.r)) < lo;
  if (prevMissed) {
    const w = roundStep(W * 0.9);
    return { kind: 'reduce', label: 'Reset', w, reps: lo, sets: nSets, value: `${fmtLoad(ex, w)} × ${lo}`, reason: `Below ${lo} reps two sessions in a row. Drop about 10% and rebuild with clean reps. ${lastTxt}` };
  }
  return { kind: 'hold', label: 'Hold', w: W, reps: lo, sets: nSets, value: `${fmtLoad(ex, W)} × ${lo}`, reason: `Last session fell below ${lo} reps. Keep the weight and aim for ${lo} on every set. ${lastTxt}` };
}
/* Projection: at your current training frequency, how the working weight
   should climb over the next 8 weeks with double progression. */
function projection(exId) {
  const h = exerciseHistory(exId);
  if (!h.length) return null;
  const [lo, hi] = rangeFor(exId);
  const from = addDays(today(), -28);
  const f = Math.max(0.25, h.filter(x => x.date > from).length / 4);
  const sessionsPerStep = hi - lo + 1;
  const weeksPerStep = sessionsPerStep / f;
  const W = entryTopWeight(h[0].entry);
  const pts = [];
  for (let wk = 0; wk <= 8; wk++) pts.push({ date: addDays(today(), wk * 7), w: W + WEIGHT_STEP * Math.floor(wk / weeksPerStep) });
  return { f, weeksPerStep, pts, start: W, end: pts[pts.length - 1].w };
}
function questHTML(exId) {
  const s = suggest(exId);
  const cls = s.kind === 'reduce' ? 'quest reduce' : s.kind === 'hold' ? 'quest hold' : 'quest';
  return `<div class="${cls}"><div class="qh">Quest · ${esc(s.label)}</div><div class="qv">${esc(s.value)}</div><div class="qr">${esc(s.reason)}</div></div>`;
}

/* ---------------- Goals ---------------- */
function goalCurrent(g) {
  if (g.type === 'lift') { const h = exerciseHistory(g.exId); return h.length ? entryTopWeight(h[0].entry) : null; }
  if (g.type === 'bodyweight') { const lw = latestWeight(); return lw ? lw.w : null; }
  if (g.type === 'sessions') { const from = addDays(today(), -28); return new Set(sessions.filter(s => s.date > from).map(s => s.date)).size / 4; }
  if (g.type === 'sleep') { const from = addDays(today(), -30); const v = Object.keys(checkins).filter(d => d > from && checkins[d].sleepH != null).map(d => checkins[d].sleepH); return v.length ? avg(v) : null; }
  return null;
}
function goalLabel(g) {
  if (g.type === 'lift') return `${exById(g.exId).name}: ${g.target} kg working weight`;
  if (g.type === 'bodyweight') return `Body weight: ${g.target} kg`;
  if (g.type === 'sessions') return `Train ${g.target}× per week (4-week average)`;
  if (g.type === 'sleep') return `Sleep average ${g.target} h (30 days)`;
  return 'Goal';
}

/* ---------------- Rendering helpers ---------------- */
function chart(id, config) {
  if (charts[id]) charts[id].destroy();
  const el = document.getElementById(id);
  if (!el || typeof Chart === 'undefined') return;
  Chart.defaults.color = '#7f95a6';
  Chart.defaults.borderColor = 'rgba(0,212,255,0.08)';
  charts[id] = new Chart(el, config);
}
function lineDataset(label, data, color, dashed) {
  return { label, data, borderColor: color, backgroundColor: color, borderWidth: 2, pointRadius: 2, tension: 0.25, spanGaps: true, borderDash: dashed ? [6, 5] : [] };
}
function chartOptions(yLabel) {
  return { responsive: true, maintainAspectRatio: false, animation: false,
    plugins: { legend: { labels: { boxWidth: 10, font: { size: 11 } } } },
    scales: { x: { ticks: { maxTicksLimit: 6, font: { size: 10 } } }, y: { title: { display: !!yLabel, text: yLabel, font: { size: 10 } }, ticks: { font: { size: 10 } } } } };
}
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.remove('hidden');
  clearTimeout(toast._h); toast._h = setTimeout(() => t.classList.add('hidden'), 2600);
}
function openSheet(html) { $('#sheet').innerHTML = html; $('#sheet').classList.remove('hidden'); $('#overlay').classList.remove('hidden'); $('#sheet').scrollTop = 0; }
function closeSheet() { $('#sheet').classList.add('hidden'); $('#overlay').classList.add('hidden'); $('#sheet').innerHTML = ''; }
function rankColor(id) { return (RANKS.find(r => r.id === id) || RANKS[0]).color; }

function renderHeader() {
  const rk = computeRank(), lv = computeLevel();
  const h = $('#headRank');
  h.textContent = rk.inactive && sessions.length ? `${rk.rank.id} · Inactive` : `${rk.rank.id}-Rank`;
  h.style.color = rankColor(rk.rank.id); h.style.borderColor = rankColor(rk.rank.id);
  $('#headLevel').textContent = `Lv ${lv.level}`;
}
function render() {
  renderHeader();
  ({ today: renderToday, health: renderHealth, goals: renderGoals, progress: renderProgress, recovery: renderRecovery })[activeTab]();
}


/* ================= HOLOGRAM BODY MAP =================
   Anatomical model: vendor/body-model.js (react-muscle-highlighter, MIT).
   Modes: raid = sets this raid, week = sets in the last 7 days,
   recovery = days since each muscle was last trained. */
const BM = { mode: {}, sel: {}, inst: {}, pulse: null };
const BM_LABEL = { raid: 'This raid', week: 'Last 7 days', recovery: 'Recovery' };
const BM_COL = { raid: ['#0f5c3a', '#1fbf6a', '#39ff88'], week: ['#0a5a7a', '#0aa4d8', '#00d4ff'], recovery: { r: '#ff4d6d', a: '#ffc94d', g: '#2bd977' } };
const BM_SHORT = { chest: 'CHEST', delts: 'DELTS', reardelts: 'REAR DELTS', traps: 'TRAPS', lats: 'LATS', lowerback: 'LOWER BACK', biceps: 'BICEPS', triceps: 'TRICEPS', forearms: 'FOREARMS', abs: 'ABS', obliques: 'OBLIQUES', quads: 'QUADS', hamstrings: 'HAMSTRINGS', glutes: 'GLUTES', adductors: 'ADDUCTORS', calves: 'CALVES' };
const SVGNS = 'http://www.w3.org/2000/svg';

function musclesFor(exId) { const ex = exById(exId); return ex.muscles || MUSCLE_MAP[exId] || PART_MUSCLES[ex.part] || { p: [], s: [] }; }
function addEntryMuscles(acc, entry, names) {
  const n = entry.sets.filter(s => s.r > 0).length;
  if (!n) return;
  const m = musclesFor(entry.exId);
  m.p.forEach(g => { acc[g] = (acc[g] || 0) + n; if (names) (names[g] = names[g] || new Set()).add(exById(entry.exId).name); });
  m.s.forEach(g => { acc[g] = (acc[g] || 0) + n * 0.5; if (names) (names[g] = names[g] || new Set()).add(exById(entry.exId).name); });
}
function muscleData(mode) {
  const acc = {}, names = {};
  if (mode === 'raid') { current.entries.forEach(e => addEntryMuscles(acc, e, names)); return { acc, names }; }
  if (mode === 'week') {
    const from = addDays(today(), -7);
    sessions.filter(s => s.date > from).forEach(s => s.entries.forEach(e => addEntryMuscles(acc, e, names)));
    if (current.date > from) current.entries.forEach(e => addEntryMuscles(acc, e, names));
    return { acc, names };
  }
  const last = {};
  const mark = (date, entry) => { if (!entry.sets.some(x => x.r > 0)) return; const m = musclesFor(entry.exId); [...m.p, ...m.s].forEach(g => { if (!last[g] || date > last[g]) last[g] = date; }); };
  sessions.forEach(s => s.entries.forEach(e => mark(s.date, e)));
  current.entries.forEach(e => mark(current.date, e));
  Object.keys(last).forEach(g => { acc[g] = daysBetween(last[g], today()); });
  return { acc, names, last };
}
function bmLevel(mode, v) {
  if (mode === 'recovery') { if (v == null) return null; return v <= 1 ? 'r' : v <= 2 ? 'a' : 'g'; }
  if (!v) return 0;
  if (mode === 'raid') return v <= 2 ? 1 : v <= 5 ? 2 : 3;
  return v <= 4 ? 1 : v <= 9 ? 2 : 3;
}
function bodyMapCard(key, modes, defMode) {
  const mode = BM.mode[key] && modes.includes(BM.mode[key]) ? BM.mode[key] : defMode;
  BM.mode[key] = mode;
  const rk = computeRank();
  return `<div class="card glow holo" data-bm="${key}">
    ${modes.length > 1 ? `<div class="seg bm-modes">${modes.map(m => `<button data-act="bmMode" data-k="${key}" data-m="${m}" class="${m === mode ? 'on' : ''}">${BM_LABEL[m]}</button>`).join('')}</div>` : ''}
    <svg class="bm-svg" viewBox="0 0 440 470" role="img" aria-label="Muscle map, front and back">
      <defs><clipPath id="bmcF_${key}"></clipPath><clipPath id="bmcB_${key}"></clipPath></defs>
      <text x="6" y="16" class="bm-t muted">BIOSCAN · HUNTER ${rk.rank.id}</text>
      <text x="6" y="34" class="bm-t green" id="bmSync_${key}"></text>
      <circle cx="398" cy="12" r="3.5" fill="#00d4ff" class="blink"/><text x="434" y="16" class="bm-t blue" text-anchor="end">LIVE</text>
      <svg id="bmF_${key}" x="8" y="42" width="206" height="412" viewBox="0 0 724 1448"></svg>
      <svg id="bmB_${key}" x="226" y="42" width="206" height="412" viewBox="724 0 724 1448"></svg>
      <text x="111" y="466" class="bm-t muted" text-anchor="middle">FRONT</text>
      <text x="329" y="466" class="bm-t muted" text-anchor="middle">BACK</text>
      <g id="bmDots_${key}"></g>
    </svg>
    <div class="bm-hud" id="bmHud_${key}"></div>
    <div class="bm-info" id="bmInfo_${key}"></div>
    <div class="bm-leg" id="bmLeg_${key}"></div>
  </div>`;
}
function mountBodyMap(key) {
  if (typeof BODY_FRONT === 'undefined') return;
  const parts = [];
  const build = (view, list) => {
    const svg = document.getElementById(`bm${view}_${key}`), clip = document.getElementById(`bmc${view}_${key}`);
    if (!svg) return;
    const g = document.createElementNS(SVGNS, 'g'); svg.appendChild(g);
    list.forEach(p => {
      const grp = MODEL_GROUPS[view][p.slug] || null;
      [...(p.path.left || []), ...(p.path.right || []), ...(p.path.common || [])].forEach(d => {
        const c = document.createElementNS(SVGNS, 'path'); c.setAttribute('d', d); clip.appendChild(c);
        const base = document.createElementNS(SVGNS, 'path'); base.setAttribute('d', d); base.setAttribute('class', grp ? 'bm-part' : 'bm-neutral');
        if (grp) { base.dataset.g = grp; base.dataset.k = key; }
        g.appendChild(base);
        const hex = document.createElementNS(SVGNS, 'path'); hex.setAttribute('d', d); hex.setAttribute('fill', 'url(#hxHex)'); hex.setAttribute('pointer-events', 'none'); hex.setAttribute('opacity', '0');
        g.appendChild(hex);
        parts.push({ view, grp, base, hex, svg });
      });
    });
    const x0 = view === 'F' ? 0 : 724;
    const ov = document.createElementNS(SVGNS, 'g'); ov.setAttribute('clip-path', `url(#bmc${view}_${key})`); ov.setAttribute('pointer-events', 'none');
    ov.innerHTML = `<rect x="${x0}" y="0" width="724" height="1448" fill="url(#hxLines)"/><rect x="${x0}" y="0" width="724" height="120" fill="url(#hxScan)" class="scanbar"/>`;
    svg.appendChild(ov);
    const fx = document.createElementNS(SVGNS, 'g'); fx.setAttribute('pointer-events', 'none'); svg.appendChild(fx); svg._fx = fx;
  };
  build('F', BODY_FRONT); build('B', BODY_BACK);
  BM.inst[key] = { parts };
  paintBodyMap(key);
  if (BM.pulse) {
    const groups = BM.pulse; BM.pulse = null;
    parts.filter(p => groups.includes(p.grp)).forEach(p => {
      const r = document.createElementNS(SVGNS, 'path'); r.setAttribute('d', p.base.getAttribute('d')); r.setAttribute('class', 'bm-pulse');
      p.svg._fx.appendChild(r); setTimeout(() => r.remove(), 1100);
    });
  }
}
function bmCentre(p) {
  const b = p.base.getBBox(); const vbx = p.view === 'F' ? 0 : 724; const ox = p.view === 'F' ? 8 : 226; const sc = 206 / 724;
  return { x: ox + (b.x + b.width / 2 - vbx) * sc, y: 42 + (b.y + b.height / 2) * sc };
}
function paintBodyMap(key) {
  const inst = BM.inst[key]; if (!inst) return;
  const mode = BM.mode[key], sel = BM.sel[key];
  const { acc, names, last } = muscleData(mode);
  inst.parts.forEach(p => {
    const L = p.grp ? bmLevel(mode, acc[p.grp]) : 0;
    let fill = '#00d4ff', fo = 0.05, hex = 0, glow = false;
    if (L) { fill = mode === 'recovery' ? BM_COL.recovery[L] : BM_COL[mode][L - 1]; fo = mode === 'recovery' ? 0.45 : [0, 0.22, 0.38, 0.55][L]; hex = mode === 'recovery' ? 0 : [0, 0.45, 0.7, 1][L]; glow = L === 3 || L === 'r'; }
    p.base.style.fill = fill; p.base.style.fillOpacity = fo; p.hex.setAttribute('opacity', hex);
    if (glow) p.base.setAttribute('filter', 'url(#hxGlow)'); else p.base.removeAttribute('filter');
    p.base.classList.toggle('sel', !!p.grp && p.grp === sel);
  });
  const groups = Object.keys(MUSCLE_NAMES);
  const sync = document.getElementById('bmSync_' + key);
  if (mode === 'recovery') sync.textContent = 'RECOVERY MAP · ' + groups.filter(g => acc[g] != null && acc[g] >= 3).length + ' READY';
  else { const t = groups.filter(g => acc[g]); sync.textContent = `SYNC ${Math.round(t.length / groups.length * 100)}% · ${r1(t.reduce((a, g) => a + acc[g], 0))} SETS`; }
  // Readout: top muscles with a dot on the figure
  const dots = document.getElementById('bmDots_' + key); dots.innerHTML = '';
  const hud = document.getElementById('bmHud_' + key);
  if (mode === 'recovery') {
    const fresh = groups.filter(g => acc[g] != null && acc[g] <= 1);
    hud.innerHTML = fresh.length ? fresh.map(g => `<span class="bm-chip red">${BM_SHORT[g]} · REST</span>`).join('') : '<span class="bm-chip">ALL MUSCLES RECOVERING OR READY</span>';
  } else {
    const top = groups.filter(g => acc[g]).sort((a, b) => acc[b] - acc[a]).slice(0, 4);
    top.forEach(g => { const p = inst.parts.find(x => x.grp === g); if (!p) return; const c = bmCentre(p); dots.innerHTML += `<circle cx="${c.x}" cy="${c.y}" r="3.2" fill="#39ff88" class="blink"/>`; });
    hud.innerHTML = top.length ? top.map(g => `<span class="bm-chip">${BM_SHORT[g]} · ${r1(acc[g])} SETS</span>`).join('') : `<span class="bm-chip">${mode === 'raid' ? 'LOG A SET TO START THE SCAN' : 'NO SETS IN THE LAST 7 DAYS'}</span>`;
  }
  const items = mode === 'raid' ? [[BM_COL.raid[0], '1–2 sets'], [BM_COL.raid[1], '3–5 sets'], [BM_COL.raid[2], '6+ sets']]
    : mode === 'week' ? [[BM_COL.week[0], '1–4 sets'], [BM_COL.week[1], '5–9 sets'], [BM_COL.week[2], '10+ sets (target)']]
    : [[BM_COL.recovery.r, 'Trained 0–1 days ago'], [BM_COL.recovery.a, '2 days, recovering'], [BM_COL.recovery.g, 'Ready (3+ days)']];
  document.getElementById('bmLeg_' + key).innerHTML = items.map(([c, t]) => `<span><i style="background:${c}"></i>${t}</span>`).join('');
  const info = document.getElementById('bmInfo_' + key);
  if (!sel) { info.textContent = mode === 'recovery' ? 'Tap a muscle to see when it was last trained.' : 'Tap a muscle to see its sets and exercises.'; return; }
  const v = acc[sel];
  let t;
  if (mode === 'recovery') t = v == null ? 'Not trained yet' : v === 0 ? 'Trained today — let it recover' : v === 1 ? 'Trained yesterday — let it recover' : v === 2 ? 'Trained 2 days ago — recovering' : `Last trained ${v} days ago — ready`;
  else t = `${r1(v || 0)} sets ${mode === 'raid' ? 'this raid' : 'in the last 7 days'}`;
  const exList = names[sel] ? [...names[sel]] : allExercises().filter(e => (musclesFor(e.id).p || []).includes(sel)).slice(0, 3).map(e => e.name);
  info.innerHTML = `<span class="blue-t">${esc(MUSCLE_NAMES[sel])}</span> · ${esc(t)}<br><span class="muted-t">${esc(exList.join(' · '))}</span>`;
}

/* ================= TODAY ================= */
function currentElapsed() { return current.elapsed + (current.running ? Date.now() - current.timerStart : 0); }
function tickTimer() { const el = $('#timer'); if (el) el.textContent = fmtDur(currentElapsed()); }
function startTimer() { if (!current.running) { current.timerStart = Date.now(); current.running = true; save(K.current, current); } }
function ensureTicking() { clearInterval(timerHandle); if (current.running) timerHandle = setInterval(tickTimer, 1000); }

function checkinSummaryHTML(d) {
  const c = checkins[d];
  if (!c || Object.keys(c).length === 0) return `<p class="note">Takes under 30 seconds: pulse, sleep, energy, stress, water, steps, soreness.</p><button class="primary block" data-act="checkin" data-date="${d}">Start daily check-in</button>`;
  const unitStr = f => f.unit === 'glasses' ? ' glasses' : f.unit.startsWith('/') ? f.unit : f.unit ? ' ' + f.unit : '';
  const bits = CHECKIN_FIELDS.filter(f => c[f.key] != null).map(f => `<span class="tag g">${esc(f.label)}: ${esc(c[f.key])}${esc(unitStr(f))}</span>`);
  return `<div style="display:flex;flex-wrap:wrap;gap:6px">${bits.join('')}</div><button class="link" data-act="checkin" data-date="${d}" style="margin-top:8px">Edit check-in</button>`;
}

function renderToday() {
  const v = $('#view-today');
  const d = today();
  const active = current.activeExId ? exById(current.activeExId) : null;
  const activeEntry = active ? current.entries.find(e => e.exId === active.id) : null;
  const sug = active ? suggest(active.id) : null;
  const [lo, hi] = active ? rangeFor(active.id) : [8, 12];
  const backdated = current.date !== d;

  v.innerHTML = `
  ${bodyMapCard('today', ['raid', 'week', 'recovery'], current.entries.length ? 'raid' : 'week')}

  <div class="card ${checkins[d] ? 'green' : 'glow'}">
    <div class="card-title">Daily check-in <span class="sub">${fmtDate(d)}</span></div>
    ${checkinSummaryHTML(d)}
  </div>

  <div class="card glow">
    <div class="card-title">Raid <span class="sub">${backdated ? 'Past session · ' + fmtDate(current.date) : 'Today'}</span></div>
    <div class="timer" id="timer">${fmtDur(currentElapsed())}</div>
    <div class="row">
      ${current.running ? `<button data-act="pause">Pause</button>` : `<button data-act="resume">${currentElapsed() ? 'Resume' : 'Start timer'}</button>`}
      <button data-act="setdate">Session date</button>
    </div>
    <p class="note">The timer starts by itself when you log your first set.</p>
  </div>

  <div class="card">
    <div class="card-title">Exercise</div>
    <div class="row">
      <input id="exInput" list="exList" placeholder="Bench press" autocomplete="off" value="${active ? esc(active.name) : ''}">
      <button class="primary" data-act="pickEx" style="flex:0 0 auto">Select</button>
    </div>
    <datalist id="exList">${allExercises().map(e => `<option value="${esc(e.name)}">`).join('')}</datalist>
    <div id="exErr" class="err"></div>
    ${active ? `
      <div style="margin-top:10px" class="ex-head"><span class="ex-name">${esc(active.name)}</span>
        <span class="tag">${esc(active.part)} · ${lo}–${hi} reps${active.rank ? ' · rank lift' : ''}</span></div>
      ${questHTML(active.id)}
      <div class="grid2">
        <div><label class="f">${active.bw ? 'Added weight (kg)' : 'Weight (kg)'}</label>
          <input id="setW" type="number" inputmode="decimal" step="${WEIGHT_STEP}" min="0" value="${sug && sug.w != null ? sug.w : ''}"></div>
        <div><label class="f">Reps</label>
          <input id="setR" type="number" inputmode="numeric" step="1" min="1" value="${sug && sug.reps ? sug.reps : ''}"></div>
      </div>
      <div id="setErr" class="err"></div>
      <button class="go block" data-act="addSet" style="margin-top:10px">Log set ${activeEntry ? activeEntry.sets.length + 1 : 1}</button>
      ${activeEntry && activeEntry.sets.length ? `
        <div class="set-list">${activeEntry.sets.map((s, i) => `<div class="set"><span>Set ${i + 1}</span><span>${fmtLoad(active, s.w)} × ${s.r}</span><button class="link" data-act="delSet" data-ex="${active.id}" data-i="${i}">Remove</button></div>`).join('')}</div>
        <label class="f">How did this exercise feel?</label>
        <div class="seg effort">${['easy', 'good', 'hard'].map(x => `<button data-act="effort" data-v="${x}" class="${activeEntry.effort === x ? 'on' : ''}">${x[0].toUpperCase() + x.slice(1)}</button>`).join('')}</div>
        <button class="block" data-act="doneEx" style="margin-top:10px">Next exercise</button>` : ''}
    ` : `<p class="note">Pick from the list or type a new name to add your own exercise.</p>`}
  </div>

  ${current.entries.length ? `
  <div class="card">
    <div class="card-title">Logged this raid <span class="sub">${current.entries.reduce((a, e) => a + e.sets.length, 0)} sets</span></div>
    <div>
      <div>${current.entries.map(e => { const ex = exById(e.exId); return `
        <div class="list-item"><div class="li-head"><button class="link" data-act="openEx" data-ex="${e.exId}" style="padding:0;font-size:15px;color:var(--text);font-weight:600">${esc(ex.name)}</button>${e.effort ? `<span class="tag ${e.effort === 'easy' ? 'g' : e.effort === 'hard' ? 'r' : ''}">${e.effort}</span>` : ''}</div>
        <div class="li-sub">${e.sets.map(s => `${ex.bw ? (s.w ? '+' + r1(s.w) : 'BW') : r1(s.w)}×${s.r}`).join(' · ')}</div></div>`; }).join('')}</div>
    </div>
    <div class="row" style="margin-top:12px">
      <button class="danger" data-act="discard">Discard</button>
      <button class="primary" data-act="endRaid">End raid</button>
    </div>
  </div>` : ''}
  `;
  mountBodyMap('today');
  ensureTicking();
}

/* ================= HEALTH ================= */
let healthMetric = 'pulse', healthRange = 28;
function monthSummary(y, m) {
  const pre = `${y}-${pad(m + 1)}`;
  const days = Object.keys(checkins).filter(d => d.startsWith(pre)).sort();
  const vals = k => days.map(d => checkins[d][k]).filter(v => v != null);
  const ws = days.filter(d => checkins[d].weight != null);
  return {
    label: new Date(y, m, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' }), pre,
    checkinDays: days.length,
    pulse: avg(vals('pulse')), sleep: avg(vals('sleepH')), energy: avg(vals('energy')), stress: avg(vals('stress')),
    steps: avg(vals('steps')), water: avg(vals('water')),
    weightChange: ws.length >= 2 ? checkins[ws[ws.length - 1]].weight - checkins[ws[0]].weight : null,
    sessions: new Set(sessions.filter(s => s.date.startsWith(pre)).map(s => s.date)).size,
    painDays: days.filter(d => (checkins[d].soreness || 0) >= 5).length + sessions.filter(s => s.date.startsWith(pre) && (s.pain || 0) >= 5).length,
    bp: bpLog.filter(b => b.date.startsWith(pre))
  };
}
function monthlyFocus() {
  const t = parseYmd(today());
  const last = new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate();
  if (t.getDate() >= last - 2) return { y: t.getFullYear(), m: t.getMonth(), due: true };
  if (t.getDate() <= 3) { const p = new Date(t.getFullYear(), t.getMonth() - 1, 1); return { y: p.getFullYear(), m: p.getMonth(), due: true }; }
  return { y: t.getFullYear(), m: t.getMonth(), due: false };
}
let monthView = null;
function renderHealth() {
  const v = $('#view-health');
  const d = today();
  const last7 = k => avg(Object.keys(checkins).filter(x => x > addDays(d, -7) && checkins[x][k] != null).map(x => checkins[x][k]));
  const fmt = (x, n = 1) => x == null ? '—' : r1(x).toFixed(n);
  const focus = monthlyFocus();
  const mv = monthView || focus;
  const ms = monthSummary(mv.y, mv.m);
  const lw = latestWeight();
  const lastPhys = profile.lastPhysical;
  const physDue = !lastPhys || daysBetween(lastPhys, d) >= 335;
  const inDec = parseYmd(d).getMonth() === 11;

  v.innerHTML = `
  <div class="card glow">
    <div class="card-title">Check-in <span class="sub">any date</span></div>
    <div class="row"><input type="date" id="ciDate" value="${d}" max="${d}"><button class="primary" data-act="checkinPick" style="flex:0 0 auto">Open</button></div>
  </div>

  <h2 class="section">Last 7 days</h2>
  <div class="metrics">
    <div class="metric"><div class="k">Resting pulse</div><div class="v">${fmt(last7('pulse'), 0)}</div><div class="d">bpm average</div></div>
    <div class="metric"><div class="k">Sleep</div><div class="v">${fmt(last7('sleepH'))}</div><div class="d">hours average</div></div>
    <div class="metric"><div class="k">Energy</div><div class="v">${fmt(last7('energy'))}</div><div class="d">out of 5</div></div>
    <div class="metric"><div class="k">Stress</div><div class="v">${fmt(last7('stress'))}</div><div class="d">out of 5</div></div>
    <div class="metric"><div class="k">Steps</div><div class="v">${last7('steps') == null ? '—' : Math.round(last7('steps')).toLocaleString()}</div><div class="d">daily average</div></div>
    <div class="metric"><div class="k">Body weight</div><div class="v">${lw ? r1(lw.w) : '—'}</div><div class="d">${lw ? 'kg · ' + fmtShort(lw.date) : 'kg'}</div></div>
  </div>

  <div class="card" style="margin-top:14px">
    <div class="card-title">Trend</div>
    <div class="row">
      <select data-change="healthMetric">${CHECKIN_FIELDS.map(f => `<option value="${f.key}" ${f.key === healthMetric ? 'selected' : ''}>${esc(f.label)}</option>`).join('')}<option value="bp" ${healthMetric === 'bp' ? 'selected' : ''}>Blood pressure</option></select>
      <select data-change="healthRange">${[[28, '4 weeks'], [91, '3 months'], [365, '1 year']].map(([n, l]) => `<option value="${n}" ${n === healthRange ? 'selected' : ''}>${l}</option>`).join('')}</select>
    </div>
    <div class="chart-box"><canvas id="healthChart"></canvas></div>
  </div>

  <div class="card ${mv.due ? 'warn' : ''}">
    <div class="card-title">Monthly check-up <span class="sub">${esc(ms.label)}</span></div>
    ${mv.due ? `<p class="note warn-t">Self-check is due. Review the month and get your blood pressure taken at a pharmacy or health centre.</p>` : ''}
    <div class="metrics">
      <div class="metric"><div class="k">Check-ins</div><div class="v">${ms.checkinDays}</div></div>
      <div class="metric"><div class="k">Training days</div><div class="v">${ms.sessions}</div></div>
      <div class="metric"><div class="k">Pulse avg</div><div class="v">${fmt(ms.pulse, 0)}</div></div>
      <div class="metric"><div class="k">Sleep avg</div><div class="v">${fmt(ms.sleep)}</div></div>
      <div class="metric"><div class="k">Weight change</div><div class="v">${ms.weightChange == null ? '—' : (ms.weightChange > 0 ? '+' : '') + r1(ms.weightChange)}</div></div>
      <div class="metric"><div class="k">Pain flags (5+)</div><div class="v ${ms.painDays ? 'warn-t' : ''}">${ms.painDays}</div></div>
    </div>
    <ul class="checklist">
      <li><span class="${ms.checkinDays >= 15 ? 'ok' : 'no'}">${ms.checkinDays >= 15 ? '✓' : '○'}</span>Check-ins on at least half the days</li>
      <li><span class="${ms.bp.length ? 'ok' : 'no'}">${ms.bp.length ? '✓' : '○'}</span>Blood pressure measured this month${ms.bp.length ? ': ' + ms.bp.map(b => `${b.sys}/${b.dia}`).join(', ') : ''}</li>
      <li><span class="${ms.painDays ? 'no' : 'ok'}">${ms.painDays ? '!' : '✓'}</span>${ms.painDays ? 'Pain of 5+ logged — mention it to a doctor if it keeps coming back' : 'No high pain logged'}</li>
    </ul>
    <div class="row" style="margin-top:10px">
      <button data-act="monthPrev">Previous month</button>
      <button class="primary" data-act="bpAdd">Log blood pressure</button>
    </div>
  </div>

  <div class="card ${physDue && inDec ? 'warn' : ''}">
    <div class="card-title">Annual physical</div>
    <p class="note">${lastPhys ? `Last physical: ${fmtDate(lastPhys)}. Next due around ${fmtDate(addDays(lastPhys, 365))}.` : 'No physical recorded yet. Your calendar reminder is set for 28 December each year.'}</p>
    ${physDue && inDec ? '<p class="note warn-t">Due now — book a full check-up with a doctor.</p>' : ''}
    <button class="block" data-act="physDone">Mark physical done</button>
  </div>

  ${bpLog.length ? `<div class="card"><div class="card-title">Blood pressure log</div>
    <table class="t"><tr><th>Date</th><th>Reading</th><th>Where</th><th></th></tr>
    ${[...bpLog].sort((a, b) => b.date.localeCompare(a.date)).map(b => `<tr><td>${fmtShort(b.date)}</td><td>${b.sys}/${b.dia}</td><td style="font-family:var(--sans)">${esc(b.where || '')}</td><td><button class="link" data-act="bpDel" data-id="${b.id}">Remove</button></td></tr>`).join('')}
    </table></div>` : ''}
  `;
  drawHealthChart();
}
function drawHealthChart() {
  const from = addDays(today(), -healthRange);
  if (healthMetric === 'bp') {
    const pts = bpLog.filter(b => b.date > from).sort((a, b) => a.date.localeCompare(b.date));
    chart('healthChart', { type: 'line', data: { labels: pts.map(p => fmtShort(p.date)), datasets: [lineDataset('Systolic', pts.map(p => p.sys), '#00d4ff'), lineDataset('Diastolic', pts.map(p => p.dia), '#39ff88')] }, options: chartOptions('mmHg') });
    return;
  }
  const f = CHECKIN_FIELDS.find(x => x.key === healthMetric);
  const days = Object.keys(checkins).filter(d => d > from && checkins[d][healthMetric] != null).sort();
  const data = days.map(d => checkins[d][healthMetric]);
  const rolling = data.map((_, i) => r1(avg(data.slice(Math.max(0, i - 6), i + 1))));
  chart('healthChart', { type: 'line', data: { labels: days.map(fmtShort), datasets: [lineDataset(f.label, data, '#00d4ff'), lineDataset('7-entry average', rolling, '#39ff88', true)] }, options: chartOptions(f.unit) });
}

/* ================= GOALS ================= */
let projEx = null;
function renderGoals() {
  const v = $('#view-goals');
  const from = addDays(today(), -42);
  const recentIds = [];
  sortedSessions(true).filter(s => s.date > from).forEach(s => s.entries.forEach(e => { if (!recentIds.includes(e.exId)) recentIds.push(e.exId); }));
  if (!projEx || !recentIds.includes(projEx)) projEx = recentIds[0] || null;
  const proj = projEx ? projection(projEx) : null;

  v.innerHTML = `
  <h2 class="section" style="margin-top:4px">Quests — progressive overload</h2>
  ${recentIds.length ? recentIds.map(id => { const ex = exById(id); const [lo, hi] = rangeFor(id); return `
    <div class="card">
      <div class="ex-head"><span class="ex-name">${esc(ex.name)}</span><button class="link" data-act="editRange" data-ex="${id}">${lo}–${hi} reps</button></div>
      ${questHTML(id)}
    </div>`; }).join('') : '<div class="card"><p class="note">Log a few sessions and your next-session targets appear here for each exercise.</p></div>'}

  ${proj ? `
  <div class="card glow">
    <div class="card-title">8-week projection</div>
    <select data-change="projEx">${recentIds.map(id => `<option value="${id}" ${id === projEx ? 'selected' : ''}>${esc(exById(id).name)}</option>`).join('')}</select>
    <p class="note">At your current pace of ${r1(proj.f)} sessions a week, you add ${WEIGHT_STEP} kg about every ${r1(proj.weeksPerStep)} weeks. Projected working weight in 8 weeks: <span class="green-t">${fmtLoad(exById(projEx), proj.end)}</span>. Train it more often and the line gets steeper.</p>
    <div class="chart-box"><canvas id="projChart"></canvas></div>
  </div>` : ''}

  <h2 class="section">Your goals</h2>
  <div class="card">
    ${goals.length ? goals.map(g => {
      const cur = goalCurrent(g);
      const up = g.target >= g.start;
      let pct = 0;
      if (cur != null) pct = g.target === g.start ? (cur >= g.target ? 100 : 0) : ((cur - g.start) / (g.target - g.start)) * 100;
      pct = Math.max(0, Math.min(100, pct));
      const done = cur != null && (up ? cur >= g.target : cur <= g.target);
      const left = daysBetween(today(), g.deadline);
      return `<div class="list-item"><div class="li-head"><span>${esc(goalLabel(g))}</span>${done ? '<span class="tag g">Done</span>' : `<span class="tag ${left < 0 ? 'r' : ''}">${left < 0 ? 'Overdue' : left + ' days'}</span>`}</div>
        <div class="bar"><div style="width:${pct}%"></div></div>
        <div class="li-sub">Now: ${cur == null ? 'no data yet' : r1(cur)} · Start: ${r1(g.start)} · Target: ${g.target} by ${fmtDate(g.deadline)} <button class="link" data-act="goalDel" data-id="${g.id}">Remove</button></div></div>`;
    }).join('') : '<p class="note">No goals yet. Add one below — progress fills in automatically from what you log.</p>'}
    <button class="primary block" data-act="goalNew" style="margin-top:10px">New goal</button>
  </div>

  ${archive && (archive.testResults.length || archive.painLog.length || archive.windmillAttempts.length) ? `
  <h2 class="section">Archive</h2>
  <div class="card">
    <div class="card-title">Windmill Dunk Study 2026 <span class="sub">read-only</span></div>
    <p class="note">${archive.testResults.length} re-tests · ${archive.painLog.length} pain/RPE entries · ${archive.windmillAttempts.length} dunk attempts (${archive.windmillAttempts.filter(a => a.result === 'pass').length} passed).</p>
    <button class="block" data-act="archiveView">View study data</button>
  </div>` : ''}
  `;
  if (proj) {
    const h = exerciseHistory(projEx).slice(0, 20).reverse();
    const labels = [...h.map(x => fmtShort(x.date)), ...proj.pts.slice(1).map(p => fmtShort(p.date))];
    const actual = [...h.map(x => entryTopWeight(x.entry)), ...proj.pts.slice(1).map(() => null)];
    const future = [...h.map((_, i) => i === h.length - 1 ? entryTopWeight(h[i].entry) : null), ...proj.pts.slice(1).map(p => p.w)];
    chart('projChart', { type: 'line', data: { labels, datasets: [lineDataset('Logged', actual, '#00d4ff'), lineDataset('Projected', future, '#39ff88', true)] }, options: chartOptions('kg') });
  }
}

/* ================= PROGRESS ================= */
let liftEx = null, liftRange = 91;
function renderProgress() {
  const v = $('#view-progress');
  const rk = computeRank(), lv = computeLevel();
  const snap = rk.snapshot;
  const next = rk.next;
  const qNow = snap.qualifying;
  const confirmOk = rk.confirms.length;
  const trained = [...new Set(sortedSessions(true).flatMap(s => s.entries.map(e => e.exId)))];
  if (!liftEx || !trained.includes(liftEx)) liftEx = trained[0] || null;
  const wk = mondayOf(today()), prevWk = addDays(wk, -7);
  const weekStats = (a, b) => {
    const ss = sessions.filter(s => s.date >= a && s.date < b);
    const sl = Object.keys(checkins).filter(d => d >= a && d < b && checkins[d].sleepH != null).map(d => checkins[d].sleepH);
    return { n: new Set(ss.map(s => s.date)).size, vol: ss.reduce((x, s) => x + sessionVolume(s), 0), sleep: avg(sl) };
  };
  const tw = weekStats(wk, addDays(wk, 7)), lw = weekStats(prevWk, wk);
  const hist = sortedSessions(true);

  v.innerHTML = `
  <div class="card glow">
    <div class="card-title">Hunter rank <span class="sub">strength-based</span></div>
    <div class="rank-wrap">
      <div class="rank-letter" style="color:${rk.rank.color};text-shadow:0 0 22px ${rk.rank.color}88">${rk.rank.id}</div>
      <div class="rank-meta">
        <div style="font-weight:600">${esc(rk.rank.title)}${rk.inactive && sessions.length ? ' <span class="tag r">Inactive</span>' : ''}</div>
        <div class="note">Held since ${fmtDate(rk.since)}</div>
        ${next ? `<ul class="checklist">
          <li><span class="${qNow != null && qNow > rk.idx ? 'ok' : 'no'}">${qNow != null && qNow > rk.idx ? '✓' : '○'}</span>Lifts at ${next.id}-tier on average ${snap.count < MIN_LIFTS_FOR_RANK ? `(need ${MIN_LIFTS_FOR_RANK} main lifts logged, have ${snap.count})` : `(now ${RANKS[Math.min(5, qNow)].id}, avg ${r1(snap.avgTier)})`}</li>
          <li><span class="${confirmOk >= CONFIRM_SESSIONS ? 'ok' : 'no'}">${confirmOk >= CONFIRM_SESSIONS ? '✓' : '○'}</span>Confirmed in ${CONFIRM_SESSIONS} sessions ${CONFIRM_GAP_DAYS}+ days apart (${Math.min(confirmOk, CONFIRM_SESSIONS)}/${CONFIRM_SESSIONS})</li>
          <li><span class="${rk.gateDaysLeft === 0 ? 'ok' : 'no'}">${rk.gateDaysLeft === 0 ? '✓' : '○'}</span>Time in rank: ${rk.gateDaysLeft === 0 ? 'met' : rk.gateDaysLeft + ' days to go'}</li>
        </ul>` : '<p class="note green-t">Maximum rank.</p>'}
      </div>
    </div>
    <button class="link" data-act="rankHelp" style="margin-top:6px">How rank works</button>
  </div>

  <div class="card">
    <div class="card-title">Level ${lv.level} <span class="sub">${lv.xp} XP · consistency</span></div>
    <div class="bar blue"><div style="width:${lv.pct}%"></div></div>
    <p class="note">${lv.ceil - lv.xp} XP to level ${lv.level + 1}. Earn XP by training (10), daily check-ins (2), weeks with 3+ sessions (15) and blood pressure checks (5).</p>
  </div>

  <div class="card">
    <div class="card-title">Main lifts <span class="sub">best in last ${RANK_WINDOW_DAYS} days</span></div>
    <table class="t"><tr><th>Lift</th><th>Est. max</th><th>× BW</th><th>Tier</th></tr>
    ${Object.keys(RANK_LIFTS).map(k => { const l = snap.lifts[k]; const id = l ? RANKS[l.tier].id : '—'; return `<tr><td style="font-family:var(--sans)">${RANK_LIFTS[k].label}</td><td>${l ? r1(l.best) + ' kg' : '—'}</td><td>${l ? l.ratio.toFixed(2) : '—'}</td><td style="color:${l ? rankColor(id) : 'inherit'}">${id}</td></tr>`; }).join('')}
    </table>
    <p class="note">Body weight used: ${r1(bodyweightOn(today()))} kg (latest check-in). Est. max = estimated one-rep max from your best set.</p>
  </div>

  <div class="card">
    <div class="card-title">This week vs last</div>
    <table class="t"><tr><th></th><th>This week</th><th>Last week</th></tr>
      <tr><td style="font-family:var(--sans)">Training days</td><td>${tw.n}</td><td>${lw.n}</td></tr>
      <tr><td style="font-family:var(--sans)">Volume (kg)</td><td>${Math.round(tw.vol).toLocaleString()}</td><td>${Math.round(lw.vol).toLocaleString()}</td></tr>
      <tr><td style="font-family:var(--sans)">Sleep avg (h)</td><td>${tw.sleep == null ? '—' : r1(tw.sleep)}</td><td>${lw.sleep == null ? '—' : r1(lw.sleep)}</td></tr>
    </table>
  </div>

  ${liftEx ? `<div class="card">
    <div class="card-title">Lift progress</div>
    <div class="row">
      <select data-change="liftEx">${trained.map(id => `<option value="${id}" ${id === liftEx ? 'selected' : ''}>${esc(exById(id).name)}</option>`).join('')}</select>
      <select data-change="liftRange">${[[28, '4 weeks'], [91, '3 months'], [365, '1 year'], [3650, 'All']].map(([n, l]) => `<option value="${n}" ${n === liftRange ? 'selected' : ''}>${l}</option>`).join('')}</select>
    </div>
    <div class="chart-box"><canvas id="liftChart"></canvas></div>
  </div>` : ''}

  <h2 class="section">History</h2>
  <div class="card">
    <button class="block" data-act="pastSession">Log a past session</button>
    ${hist.length ? hist.slice(0, historyLimit).map(s => `
      <div class="list-item">
        <div class="li-head"><span style="font-weight:600">${fmtDate(s.date)}</span><span class="muted-t" style="font-size:12px">${s.duration ? Math.round(s.duration / 60000) + ' min' : ''}${s.legacy ? ' · v2' : ''}</span></div>
        <div class="li-sub">${s.type ? esc(s.type) + ' · ' : ''}${s.pain != null ? 'Pain ' + s.pain + '/10 · ' : ''}${s.rpe ? 'RPE ' + s.rpe : ''}</div>
        <div class="li-sub">${s.entries.map(e => { const ex = exById(e.exId); return `<b style="color:var(--text);font-weight:500">${esc(ex.name)}</b> ${e.sets.map(x => `${ex.bw ? (x.w ? '+' + r1(x.w) : 'BW') : r1(x.w)}×${x.r}`).join(', ')}`; }).join('<br>')}</div>
        <button class="link" data-act="editSession" data-id="${s.id}">Edit</button>
      </div>`).join('') : '<p class="note">No sessions yet.</p>'}
    ${hist.length > historyLimit ? `<button class="block" data-act="moreHistory" style="margin-top:8px">Show more</button>` : ''}
  </div>

  <h2 class="section">Data and profile</h2>
  <div class="card">
    <p class="note">Everything is stored on this phone only. Export a backup at least once a month (it's on your monthly calendar checklist). Last backup: ${meta.lastBackup ? fmtDate(meta.lastBackup.slice(0, 10)) : 'never'}.</p>
    <div class="row"><button class="primary" data-act="export">Export backup</button><button data-act="import">Import backup</button></div>
    <input type="file" id="importFile" accept="application/json,.json" class="hidden">
    <button class="block" data-act="profile" style="margin-top:10px">Profile and settings</button>
    <p class="note" style="margin-top:10px">Version ${APP_VERSION}</p>
  </div>
  `;
  if (liftEx) {
    const ex = exById(liftEx);
    const from = addDays(today(), -liftRange);
    const h = exerciseHistory(liftEx).filter(x => x.date > from).reverse();
    chart('liftChart', { type: 'line', data: { labels: h.map(x => fmtShort(x.date)), datasets: [
      lineDataset('Est. max', h.map(x => r1(entryBestE1rm(x.entry, x.date))), '#39ff88'),
      lineDataset(ex.bw ? 'Top added weight' : 'Top weight', h.map(x => entryTopWeight(x.entry)), '#00d4ff')] }, options: chartOptions('kg') });
  }
}

/* ================= RECOVERY ================= */
function renderRecovery() {
  const v = $('#view-recovery');
  let src = current.entries;
  let label = 'this raid';
  if (!src.length && sessions.length) { const l = sortedSessions(true)[0]; src = l.entries; label = 'your last session (' + fmtShort(l.date) + ')'; }
  const zones = [...new Set(src.map(e => exById(e.exId).part))];
  let list = zones.length ? STRETCH_LIBRARY.filter(s => s.targets.some(t => zones.includes(t))) : STRETCH_LIBRARY.filter(s => s.targets.includes('Full Body'));
  list = list.sort((a, b) => b.targets.filter(t => zones.includes(t)).length - a.targets.filter(t => zones.includes(t)).length).slice(0, 8);
  v.innerHTML = `${bodyMapCard('rec', ['recovery', 'week'], 'recovery')}<div class="card glow"><div class="card-title">Recovery plan</div>
    <p class="note">${zones.length ? `Targeting ${zones.join(', ')} from ${label}.` : 'Full-body routine. Log a session to get stretches for the muscles you trained.'}</p>
    ${list.map(s => `<div class="stretch"><div class="stretch-ill">${s.illustration}</div><div><div style="font-weight:600">${esc(s.name)} <span class="tag">${esc(s.duration)}</span></div><div class="note">${esc(s.instructions || '')}</div></div></div>`).join('')}
  </div>`;
  mountBodyMap('rec');
}

/* ================= SHEETS ================= */
function checkinSheet(date) {
  const c = checkins[date] || {};
  const field = f => {
    const val = c[f.key];
    if (f.type === 'scale') return `<label class="f">${esc(f.label)}</label><div class="seg" data-scale="${f.key}">${Array.from({ length: f.max - f.min + 1 }, (_, i) => f.min + i).map(n => `<button data-act="scale" data-v="${n}" class="${val === n ? 'on' : ''}">${n}</button>`).join('')}</div>`;
    if (f.type === 'stepper') return `<label class="f">${esc(f.label)}</label><div class="stepper" data-stepper="${f.key}"><button data-act="step" data-d="-1">−</button><span class="val">${val ?? 0}</span><button data-act="step" data-d="1">+</button><span class="note">${f.unit}</span></div>`;
    return `<label class="f">${esc(f.label)}${f.unit ? ' (' + f.unit + ')' : ''}${f.hint ? ` <span style="opacity:.7">· ${esc(f.hint)}</span>` : ''}</label><input type="number" inputmode="decimal" data-ci="${f.key}" min="${f.min}" max="${f.max}" step="${f.step}" value="${val ?? ''}">`;
  };
  openSheet(`<h3>Daily check-in</h3><p class="note">${fmtDate(date)} · leave anything blank you didn't measure.</p>
    ${CHECKIN_FIELDS.map(field).join('')}
    <div id="ciErr" class="err"></div>
    <div class="row" style="margin-top:14px"><button data-act="close">Cancel</button><button class="go" data-act="saveCheckin" data-date="${date}">Save</button></div>`);
}
function saveCheckin(date) {
  const out = {};
  let err = '';
  CHECKIN_FIELDS.forEach(f => {
    if (f.type === 'scale') { const on = $(`#sheet [data-scale="${f.key}"] .on`); if (on) out[f.key] = Number(on.dataset.v); return; }
    if (f.type === 'stepper') { const n = Number($(`#sheet [data-stepper="${f.key}"] .val`).textContent); if (n > 0) out[f.key] = n; return; }
    const raw = $(`#sheet [data-ci="${f.key}"]`).value.trim();
    if (raw === '') return;
    const n = Number(raw);
    if (isNaN(n) || n < f.min || n > f.max) { err = err || `${f.label} must be between ${f.min} and ${f.max}.`; return; }
    out[f.key] = f.step === 1 ? Math.round(n) : r1(n);
  });
  if (err) { $('#ciErr').textContent = err; return; }
  if (!Object.keys(out).length) { $('#ciErr').textContent = 'Fill in at least one field.'; return; }
  checkins[date] = out;
  save(K.checkins, checkins); closeSheet(); toast('Check-in saved'); render();
}

function confirmSheet(title, body, okAct, okLabel, extra = '') {
  openSheet(`<h3>${esc(title)}</h3><p class="note">${body}</p><div class="row" style="margin-top:14px"><button data-act="close">Go back</button><button class="primary" data-act="${okAct}" ${extra}>${esc(okLabel)}</button></div>`);
}

let pendingSet = null;
function addSet(force) {
  const ex = exById(current.activeExId);
  const w = Number($('#setW').value), r = Number($('#setR').value);
  const err = $('#setErr');
  if ($('#setW').value.trim() === '' && !ex.bw) { err.textContent = 'Enter the weight.'; return; }
  if (isNaN(w) || w < 0 || w > 500) { err.textContent = 'Weight must be between 0 and 500 kg.'; return; }
  if (!Number.isInteger(r) || r < 1 || r > 100) { err.textContent = 'Reps must be a whole number from 1 to 100.'; return; }
  const set = { w: r1(w || 0), r };
  if (!force) {
    const h = exerciseHistory(ex.id);
    if (h.length) {
      const prev = entryBestE1rm(h[0].entry, h[0].date);
      const now = e1rm(set, ex, current.date);
      if (prev > 0 && now > prev * 1.15) {
        pendingSet = set;
        confirmSheet('Check this entry', `${esc(fmtLoad(ex, set.w))} × ${r} is ${Math.round((now / prev - 1) * 100)}% stronger than your last session (${fmtShort(h[0].date)}). Is it correct, or a typo?`, 'confirmSet', 'Yes, log it');
        return;
      }
    }
  }
  pushSet(set);
}
function pushSet(set) {
  let entry = current.entries.find(e => e.exId === current.activeExId);
  if (!entry) { entry = { exId: current.activeExId, name: exById(current.activeExId).name, sets: [], effort: null }; current.entries.push(entry); }
  entry.sets.push(set);
  BM.pulse = musclesFor(current.activeExId).p;
  if (BM.mode.today !== 'raid') BM.mode.today = 'raid';
  if (!current.running && current.elapsed === 0) startTimer();
  save(K.current, current);
  toast(`Set ${entry.sets.length} logged`);
  render();
}

function endRaidSheet() {
  const types = ['', 'Push', 'Pull', 'Legs', 'Upper body', 'Lower body', 'Full body', 'Arms and shoulders', 'Basketball', 'Other'];
  openSheet(`<h3>End raid</h3>
    <label class="f">Session type (optional)</label><select id="endType">${types.map(t => `<option value="${t}">${t || '—'}</option>`).join('')}</select>
    <label class="f">Pain during session (0–10): <b id="painV">0</b></label><input type="range" id="endPain" min="0" max="10" step="1" value="0" data-input="painV">
    <label class="f">Session effort, RPE (1–10): <b id="rpeV">7</b></label><input type="range" id="endRpe" min="1" max="10" step="1" value="7" data-input="rpeV">
    <label class="f">Notes</label><textarea id="endNotes" placeholder="Anything worth remembering"></textarea>
    <p class="note">Pain of 5 or more holds weight increases for 3 days.</p>
    <div class="row" style="margin-top:14px"><button data-act="close">Cancel</button><button class="go" data-act="saveRaid">Save raid</button></div>`);
}
function saveRaid() {
  const entries = current.entries.filter(e => e.sets.length);
  if (!entries.length) { closeSheet(); return; }
  sessions.push({ id: uid(), date: current.date, duration: currentElapsed(), type: $('#endType').value, pain: Number($('#endPain').value), rpe: Number($('#endRpe').value), notes: $('#endNotes').value.trim(), entries });
  const before = computeRank().idx;
  current = emptyCurrent();
  clearInterval(timerHandle);
  save(K.sessions, sessions); save(K.current, current); save(K.customEx, customEx);
  closeSheet();
  const after = computeRank();
  toast(after.idx > before ? `RANK UP — ${after.rank.id}-Rank` : 'Raid saved');
  render();
}

function customExSheet(name) {
  openSheet(`<h3>New exercise</h3>
    <label class="f">Name</label><input id="cxName" value="${esc(name)}">
    <label class="f">Body part</label><select id="cxPart">${BODY_PARTS.map(p => `<option>${p}</option>`).join('')}</select>
    <div class="grid2"><div><label class="f">Rep range from</label><input id="cxLo" type="number" value="8" min="1" max="50"></div><div><label class="f">to</label><input id="cxHi" type="number" value="12" min="1" max="60"></div></div>
    <label class="f"><input type="checkbox" id="cxBw" style="width:auto"> Body-weight exercise (weight field = added weight)</label>
    <div id="cxErr" class="err"></div>
    <div class="row" style="margin-top:14px"><button data-act="close">Cancel</button><button class="primary" data-act="saveCustomEx">Add exercise</button></div>`);
}

function editSessionSheet(id) {
  const s = sessions.find(x => x.id === id);
  if (!s) return;
  openSheet(`<h3>Edit session</h3>
    <label class="f">Date</label><input type="date" id="esDate" value="${s.date}" max="${today()}">
    ${s.entries.map((e, ei) => { const ex = exById(e.exId); return `
      <div class="ex-block" data-ei="${ei}"><div class="ex-head"><span class="ex-name">${esc(ex.name)}</span><button class="link" data-act="esDelEntry" data-ei="${ei}">Remove exercise</button></div>
      ${e.sets.map((x, si) => `<div class="row es-row" style="margin-top:6px;align-items:center" data-row="${si}"><input type="number" step="0.5" min="0" class="esW" value="${x.w}" aria-label="Weight"><input type="number" step="1" min="0" class="esR" value="${x.r}" aria-label="Reps"><button class="link" data-act="esDelSet" data-ei="${ei}" data-si="${si}" style="flex:0 0 auto">Remove</button></div>`).join('')}
      <button class="small" data-act="esAddSet" data-ei="${ei}" style="margin-top:6px">Add set</button></div>`; }).join('')}
    <div class="grid2"><div><label class="f">Pain (0–10)</label><input type="number" id="esPain" min="0" max="10" value="${s.pain ?? ''}"></div><div><label class="f">RPE (1–10)</label><input type="number" id="esRpe" min="1" max="10" value="${s.rpe ?? ''}"></div></div>
    <label class="f">Notes</label><textarea id="esNotes">${esc(s.notes || '')}</textarea>
    <div id="esErr" class="err"></div>
    <div class="row" style="margin-top:14px"><button class="danger" data-act="esDelete" data-id="${s.id}">Delete session</button><button class="primary" data-act="esSave" data-id="${s.id}">Save</button></div>
    <button class="block" data-act="close" style="margin-top:8px">Cancel</button>`);
  editSessionSheet.draft = JSON.parse(JSON.stringify(s));
}
function readSessionDraft() {
  const d = editSessionSheet.draft;
  $$('#sheet .ex-block').forEach(b => {
    const ei = Number(b.dataset.ei);
    $$('.es-row', b).forEach(row => { const si = Number(row.dataset.row); d.entries[ei].sets[si] = { w: Number($('.esW', row).value) || 0, r: Number($('.esR', row).value) || 0 }; });
  });
  d.date = $('#esDate').value || d.date;
  d.pain = $('#esPain').value === '' ? null : Number($('#esPain').value);
  d.rpe = $('#esRpe').value === '' ? null : Number($('#esRpe').value);
  d.notes = $('#esNotes').value.trim();
  return d;
}
function reopenDraft(d) {
  const idx = sessions.findIndex(x => x.id === d.id);
  const saved = sessions[idx]; sessions[idx] = d; editSessionSheet(d.id); sessions[idx] = saved;
  editSessionSheet.draft = d;
}

function goalSheet() {
  const exs = [...new Set(sessions.flatMap(s => s.entries.map(e => e.exId)))];
  openSheet(`<h3>New goal</h3>
    <label class="f">Type</label>
    <select id="gType" data-change="gType"><option value="lift">Lift working weight</option><option value="bodyweight">Body weight</option><option value="sessions">Sessions per week</option><option value="sleep">Sleep average</option></select>
    <div id="gExWrap"><label class="f">Exercise</label><select id="gEx">${(exs.length ? exs : EXERCISES.map(e => e.id)).map(id => `<option value="${id}">${esc(exById(id).name)}</option>`).join('')}</select></div>
    <label class="f">Target</label><input id="gTarget" type="number" inputmode="decimal" step="0.5">
    <label class="f">Deadline</label><input id="gDeadline" type="date" value="${addDays(today(), 84)}" min="${addDays(today(), 1)}">
    <div id="gErr" class="err"></div>
    <div class="row" style="margin-top:14px"><button data-act="close">Cancel</button><button class="primary" data-act="goalSave">Add goal</button></div>`);
}

function profileSheet() {
  openSheet(`<h3>Profile and settings</h3>
    <label class="f">Sex (sets strength standards)</label><select id="pSex"><option value="male" ${profile.sex !== 'female' ? 'selected' : ''}>Male</option><option value="female" ${profile.sex === 'female' ? 'selected' : ''}>Female</option></select>
    <div class="grid2"><div><label class="f">Height (cm)</label><input id="pHeight" type="number" value="${profile.height ?? ''}"></div><div><label class="f">Age</label><input id="pAge" type="number" value="${profile.age ?? ''}"></div></div>
    <label class="f">Baseline body weight (kg) — used until you log weight in a check-in</label><input id="pWeight" type="number" step="0.1" value="${profile.weight ?? ''}">
    <label class="f"><input type="checkbox" id="pStill" style="width:auto" ${profile.reduceMotion ? 'checked' : ''}> Reduce motion (stops the scan beam and glow pulses, saves battery)</label>
    <label class="f">Fresh-start date — rank and level count from here</label><input id="pStart" type="date" value="${profile.startDate}" max="${today()}">
    <div id="pErr" class="err"></div>
    <div class="row" style="margin-top:14px"><button data-act="close">Cancel</button><button class="primary" data-act="profileSave">Save</button></div>`);
}

function archiveSheet() {
  const a = archive;
  openSheet(`<h3>Windmill Dunk Study 2026</h3><p class="note">Read-only record from GYMLOG v2.</p>
    <div class="card-title" style="margin-top:12px">Re-tests</div>
    <table class="t"><tr><th>Date</th><th>Stand vert</th><th>Run vert</th><th>BW</th></tr>${a.testResults.map(t => `<tr><td>${esc(t.date)}</td><td>${t.standingVertical ?? '—'}</td><td>${t.runningVertical ?? '—'}</td><td>${t.bodyweight ?? '—'}</td></tr>`).join('') || '<tr><td colspan="4">None</td></tr>'}</table>
    <div class="card-title" style="margin-top:14px">Dunk attempts</div>
    <table class="t"><tr><th>Date</th><th>Result</th><th>Notes</th></tr>${a.windmillAttempts.map(w => `<tr><td>${esc(w.date)}</td><td>${esc(w.result)}</td><td style="font-family:var(--sans)">${esc(w.notes || '')}</td></tr>`).join('') || '<tr><td colspan="3">None</td></tr>'}</table>
    <div class="card-title" style="margin-top:14px">Pain / RPE</div>
    <table class="t"><tr><th>Date</th><th>Knee</th><th>Back</th><th>RPE</th></tr>${a.painLog.map(p => `<tr><td>${esc(p.date)}</td><td>${p.kneePain ?? '—'}</td><td>${p.backPain ?? '—'}</td><td>${p.rpe ?? '—'}</td></tr>`).join('') || '<tr><td colspan="4">None</td></tr>'}</table>
    <button class="block" data-act="close" style="margin-top:14px">Close</button>`);
}

function rankHelpSheet() {
  openSheet(`<h3>How rank works</h3>
    <p class="note"><b>Rank (E → S) measures real strength.</b> For each main lift the app takes your best estimated one-rep max from the last ${RANK_WINDOW_DAYS} days, divides it by your body weight on that date, and compares it with published strength standards.</p>
    <p class="note">Main lifts: ${Object.values(RANK_LIFTS).map(l => l.label).join(', ')}. You need at least ${MIN_LIFTS_FOR_RANK} of them logged. Your rank tier is the average across them, rounded down.</p>
    <p class="note"><b>To rank up</b>, all three must be true: your average reaches the next tier; it is confirmed in ${CONFIRM_SESSIONS} sessions at least ${CONFIRM_GAP_DAYS} days apart; and you have held your current rank for the minimum time (D 2 weeks, C 6 weeks, B 3 months, A 6 months, S 1 year). You move up one rank at a time.</p>
    <p class="note">After ${INACTIVE_DAYS} days without training your rank shows Inactive until you train again.</p>
    <p class="note"><b>Level</b> is separate: it rewards consistency, not strength.</p>
    <button class="block" data-act="close" style="margin-top:12px">Got it</button>`);
}

/* ---------------- Backup ---------------- */
function exportData() {
  const data = {};
  Object.values(K).forEach(k => { data[k] = load(k, null); });
  const legacy = {};
  LEGACY_KEYS.forEach(k => { const v = localStorage.getItem(k); if (v) legacy[k] = v; });
  const payload = { app: 'SoloLeveling', version: 3, exportedAt: new Date().toISOString(), sessionCount: sessions.length, data, legacy };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = `solo-leveling-backup-${today()}.json`;
  document.body.appendChild(a); a.click(); a.remove();
  meta.lastBackup = new Date().toISOString(); save(K.meta, meta);
  toast(`Backup saved · ${sessions.length} sessions`); render();
}
let pendingImport = null;
function handleImportFile(file) {
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const p = JSON.parse(reader.result);
      if (p.app === 'SoloLeveling' && p.data) { pendingImport = p; confirmSheet('Replace all data?', `This backup has ${p.sessionCount ?? '?'} sessions from ${esc((p.exportedAt || '').slice(0, 10))}. Everything currently in the app will be replaced. Export first if unsure.`, 'importConfirm', 'Replace'); }
      else if (p.app === 'GYMLOG' && p.data) { pendingImport = p; confirmSheet('Import old GYMLOG backup?', `This converts a v2 backup (${p.workoutCount ?? '?'} workouts). Current Solo Leveling data will be replaced.`, 'importConfirm', 'Import'); }
      else toast('That file is not a Solo Leveling or GYMLOG backup.');
    } catch (e) { toast('Could not read that file.'); }
  };
  reader.readAsText(file);
}
function applyImport() {
  const p = pendingImport; pendingImport = null;
  if (p.app === 'SoloLeveling') {
    Object.entries(p.data).forEach(([k, v]) => { if (v != null) save(k, v); else localStorage.removeItem(k); });
    if (p.legacy) Object.entries(p.legacy).forEach(([k, v]) => localStorage.setItem(k, v));
    loadAll();
  } else {
    const map = { current: 'gymlog_current', history: 'gymlog_history', profile: 'gymlog_profile', unitPrefs: 'gymlog_unit_prefs', painLog: 'gymlog_pain_log', testResults: 'gymlog_test_results', windmillAttempts: 'gymlog_windmill_attempts' };
    Object.entries(map).forEach(([a, k]) => { if (p.data[a]) localStorage.setItem(k, p.data[a]); });
    Object.values(K).forEach(k => localStorage.removeItem(k));
    loadAll(); init(true);
  }
  closeSheet(); toast('Backup restored'); render();
}

/* ================= EVENTS ================= */
const ACT = {
  close: closeSheet,
  bmMode: el => { BM.mode[el.dataset.k] = el.dataset.m; $$('button', el.parentElement).forEach(b => b.classList.toggle('on', b === el)); paintBodyMap(el.dataset.k); },
  checkin: el => checkinSheet(el.dataset.date),
  checkinPick: () => { const d = $('#ciDate').value; if (d && d <= today()) checkinSheet(d); },
  scale: el => { const wasOn = el.classList.contains('on'); $$('button', el.parentElement).forEach(b => b.classList.remove('on')); if (!wasOn) el.classList.add('on'); },
  step: el => { const v = $('.val', el.parentElement); v.textContent = Math.max(0, Math.min(30, Number(v.textContent) + Number(el.dataset.d))); },
  saveCheckin: el => saveCheckin(el.dataset.date),
  pause: () => { current.elapsed = currentElapsed(); current.running = false; save(K.current, current); clearInterval(timerHandle); render(); },
  resume: () => { startTimer(); render(); },
  setdate: () => openSheet(`<h3>Session date</h3><p class="note">Change this to record a missed session on its real date.</p><input type="date" id="sdDate" value="${current.date}" max="${today()}"><div class="row" style="margin-top:14px"><button data-act="close">Cancel</button><button class="primary" data-act="sdSave">Save</button></div>`),
  sdSave: () => { const d = $('#sdDate').value; if (d && d <= today()) { current.date = d; save(K.current, current); } closeSheet(); render(); },
  pastSession: () => { activeTab = 'today'; showTab(); ACT.setdate(); },
  pickEx: () => {
    const name = $('#exInput').value.trim();
    if (!name) { $('#exErr').textContent = 'Type or pick an exercise.'; return; }
    const ex = exByName(name);
    if (!ex) { customExSheet(name); return; }
    current.activeExId = ex.id; save(K.current, current); render();
  },
  openEx: el => { current.activeExId = el.dataset.ex; save(K.current, current); render(); window.scrollTo({ top: 0, behavior: 'smooth' }); },
  saveCustomEx: () => {
    const name = $('#cxName').value.trim(), lo = Number($('#cxLo').value), hi = Number($('#cxHi').value);
    if (!name) { $('#cxErr').textContent = 'Enter a name.'; return; }
    if (exByName(name)) { $('#cxErr').textContent = 'That exercise already exists — pick it from the list.'; return; }
    if (!(lo >= 1 && hi >= lo && hi <= 60)) { $('#cxErr').textContent = 'Check the rep range.'; return; }
    const id = ensureCustomExercise(name, $('#cxPart').value, [lo, hi], $('#cxBw').checked);
    save(K.customEx, customEx); current.activeExId = id; save(K.current, current); closeSheet(); render();
  },
  addSet: () => addSet(false),
  confirmSet: () => { closeSheet(); if (pendingSet) pushSet(pendingSet); pendingSet = null; },
  delSet: el => { const e = current.entries.find(x => x.exId === el.dataset.ex); e.sets.splice(Number(el.dataset.i), 1); if (!e.sets.length) current.entries = current.entries.filter(x => x !== e); save(K.current, current); render(); },
  effort: el => { const e = current.entries.find(x => x.exId === current.activeExId); if (e) { e.effort = el.dataset.v; save(K.current, current); render(); } },
  doneEx: () => { current.activeExId = null; save(K.current, current); render(); },
  discard: () => confirmSheet('Discard this raid?', 'All sets logged in this raid will be deleted.', 'discardYes', 'Discard'),
  discardYes: () => { current = emptyCurrent(); clearInterval(timerHandle); save(K.current, current); closeSheet(); render(); },
  endRaid: endRaidSheet,
  saveRaid,
  monthPrev: () => { const mv = monthView || monthlyFocus(); const d = new Date(mv.y, mv.m - 1, 1); monthView = { y: d.getFullYear(), m: d.getMonth(), due: false }; render(); },
  bpAdd: () => openSheet(`<h3>Blood pressure</h3><p class="note">Measured at a pharmacy, health centre or clinic.</p>
    <label class="f">Date</label><input type="date" id="bpDate" value="${today()}" max="${today()}">
    <div class="grid2"><div><label class="f">Systolic (top)</label><input id="bpSys" type="number" inputmode="numeric" placeholder="120"></div><div><label class="f">Diastolic (bottom)</label><input id="bpDia" type="number" inputmode="numeric" placeholder="80"></div></div>
    <label class="f">Where</label><input id="bpWhere" placeholder="Pharmacy">
    <div id="bpErr" class="err"></div>
    <div class="row" style="margin-top:14px"><button data-act="close">Cancel</button><button class="primary" data-act="bpSave">Save</button></div>`),
  bpSave: () => {
    const sys = Number($('#bpSys').value), dia = Number($('#bpDia').value);
    if (!(sys >= 70 && sys <= 250 && dia >= 40 && dia <= 150 && sys > dia)) { $('#bpErr').textContent = 'Check the numbers: top 70–250, bottom 40–150, top higher than bottom.'; return; }
    bpLog.push({ id: uid(), date: $('#bpDate').value || today(), sys, dia, where: $('#bpWhere').value.trim() });
    save(K.bp, bpLog); closeSheet();
    toast(sys >= 140 || dia >= 90 ? 'Saved. This reading is high — recheck and talk to a doctor if it stays high.' : 'Blood pressure saved');
    render();
  },
  bpDel: el => { bpLog = bpLog.filter(b => String(b.id) !== el.dataset.id); save(K.bp, bpLog); render(); },
  physDone: () => openSheet(`<h3>Annual physical</h3><label class="f">Date of the physical</label><input type="date" id="phDate" value="${today()}" max="${today()}"><div class="row" style="margin-top:14px"><button data-act="close">Cancel</button><button class="primary" data-act="physSave">Save</button></div>`),
  physSave: () => { profile.lastPhysical = $('#phDate').value || today(); save(K.profile, profile); closeSheet(); toast('Physical recorded'); render(); },
  editRange: el => { const id = el.dataset.ex; const [lo, hi] = rangeFor(id); openSheet(`<h3>Rep range</h3><p class="note">${esc(exById(id).name)}</p><div class="grid2"><div><label class="f">From</label><input id="rrLo" type="number" value="${lo}"></div><div><label class="f">To</label><input id="rrHi" type="number" value="${hi}"></div></div><div id="rrErr" class="err"></div><div class="row" style="margin-top:14px"><button data-act="close">Cancel</button><button class="primary" data-act="rangeSave" data-ex="${id}">Save</button></div>`); },
  rangeSave: el => { const lo = Number($('#rrLo').value), hi = Number($('#rrHi').value); if (!(lo >= 1 && hi >= lo && hi <= 60)) { $('#rrErr').textContent = 'Check the range.'; return; } exSettings[el.dataset.ex] = { range: [lo, hi] }; save(K.exSettings, exSettings); closeSheet(); render(); },
  goalNew: goalSheet,
  goalSave: () => {
    const type = $('#gType').value, target = Number($('#gTarget').value), deadline = $('#gDeadline').value;
    if (!(target > 0)) { $('#gErr').textContent = 'Enter a target number.'; return; }
    if (!deadline || deadline <= today()) { $('#gErr').textContent = 'Pick a deadline in the future.'; return; }
    const g = { id: uid(), type, target, deadline, created: today() };
    if (type === 'lift') g.exId = $('#gEx').value;
    const cur = goalCurrent(g);
    g.start = cur == null ? 0 : r1(cur);
    goals.push(g); save(K.goals, goals); closeSheet(); toast('Goal added'); render();
  },
  goalDel: el => { goals = goals.filter(g => String(g.id) !== el.dataset.id); save(K.goals, goals); render(); },
  archiveView: archiveSheet,
  rankHelp: rankHelpSheet,
  editSession: el => editSessionSheet(Number(el.dataset.id)),
  esDelSet: el => { const d = readSessionDraft(); d.entries[el.dataset.ei].sets.splice(Number(el.dataset.si), 1); reopenDraft(d); },
  esAddSet: el => { const d = readSessionDraft(); const s = d.entries[el.dataset.ei].sets; s.push({ ...(s[s.length - 1] || { w: 0, r: 0 }) }); reopenDraft(d); },
  esDelEntry: el => { const d = readSessionDraft(); d.entries.splice(Number(el.dataset.ei), 1); reopenDraft(d); },
  esSave: () => {
    const d = readSessionDraft();
    d.entries = d.entries.map(e => ({ ...e, sets: e.sets.filter(s => s.r > 0) })).filter(e => e.sets.length);
    if (d.entries.some(e => e.sets.some(s => s.w < 0 || s.w > 500 || s.r > 100 || !Number.isInteger(s.r)))) { $('#esErr').textContent = 'Weights must be 0–500 kg and reps whole numbers up to 100.'; return; }
    if (d.date > today()) { $('#esErr').textContent = 'The date cannot be in the future.'; return; }
    if (!d.entries.length) { $('#esErr').textContent = 'A session needs at least one set. Use Delete session instead.'; return; }
    sessions[sessions.findIndex(x => x.id === d.id)] = d; save(K.sessions, sessions); closeSheet(); toast('Session updated'); render();
  },
  esDelete: el => confirmSheet('Delete this session?', 'This cannot be undone (unless you restore a backup).', 'esDeleteYes', 'Delete', `data-id="${el.dataset.id}"`),
  esDeleteYes: el => { sessions = sessions.filter(s => String(s.id) !== el.dataset.id); save(K.sessions, sessions); closeSheet(); toast('Session deleted'); render(); },
  moreHistory: () => { historyLimit += 20; render(); },
  export: exportData,
  import: () => $('#importFile').click(),
  importConfirm: applyImport,
  profile: profileSheet,
  profileSave: () => {
    const w = $('#pWeight').value === '' ? null : Number($('#pWeight').value);
    if (w != null && !(w >= 30 && w <= 250)) { $('#pErr').textContent = 'Body weight must be 30–250 kg.'; return; }
    profile.sex = $('#pSex').value; profile.height = Number($('#pHeight').value) || null; profile.age = Number($('#pAge').value) || null; profile.weight = w;
    const st = $('#pStart').value; if (st && st <= today()) profile.startDate = st;
    profile.reduceMotion = $('#pStill').checked; document.body.classList.toggle('still', !!profile.reduceMotion);
    save(K.profile, profile); closeSheet(); toast('Profile saved'); render();
  }
};
const CHANGE = {
  healthMetric: el => { healthMetric = el.value; drawHealthChart(); },
  healthRange: el => { healthRange = Number(el.value); drawHealthChart(); },
  projEx: el => { projEx = el.value; render(); },
  liftEx: el => { liftEx = el.value; render(); },
  liftRange: el => { liftRange = Number(el.value); render(); },
  gType: el => { $('#gExWrap').classList.toggle('hidden', el.value !== 'lift'); }
};

function showTab() {
  $$('nav.tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === activeTab));
  ['today', 'health', 'goals', 'progress', 'recovery'].forEach(t => $('#view-' + t).classList.toggle('hidden', t !== activeTab));
  monthView = null;
  render();
  window.scrollTo(0, 0);
}

document.addEventListener('click', e => {
  const tab = e.target.closest('nav.tabs button');
  if (tab) { activeTab = tab.dataset.tab; showTab(); return; }
  const part = e.target.closest('.bm-part');
  if (part) { const k = part.dataset.k; BM.sel[k] = BM.sel[k] === part.dataset.g ? null : part.dataset.g; paintBodyMap(k); return; }
  const el = e.target.closest('[data-act]');
  if (el && ACT[el.dataset.act]) { e.preventDefault(); ACT[el.dataset.act](el, e); }
});
document.addEventListener('change', e => {
  const el = e.target.closest('[data-change]');
  if (el && CHANGE[el.dataset.change]) CHANGE[el.dataset.change](el);
  if (e.target.id === 'importFile' && e.target.files[0]) handleImportFile(e.target.files[0]);
});
document.addEventListener('input', e => { if (e.target.dataset.input) $('#' + e.target.dataset.input).textContent = e.target.value; });
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'exInput') ACT.pickEx(); });
$('#overlay').addEventListener('click', closeSheet);
document.addEventListener('visibilitychange', () => { if (!document.hidden) { tickTimer(); renderHeader(); } });

/* ================= INIT ================= */
function init(forceMigrate) {
  loadAll();
  if (!profile || forceMigrate) {
    sessions = []; checkins = {}; customEx = []; current = emptyCurrent();
    if (localStorage.getItem('gymlog_history') || localStorage.getItem('gymlog_profile')) migrateFromV2();
    else profile = { sex: 'male', height: null, age: null, weight: null, startDate: today(), lastPhysical: null };
    meta.version = APP_VERSION; meta.installed = meta.installed || new Date().toISOString();
    saveAll();
    if (meta.migratedFromV2 && !forceMigrate) setTimeout(() => toast(`Imported ${sessions.length} sessions from GYMLOG. Rank starts fresh today.`), 400);
  }
}
init(false);
document.body.classList.toggle('still', !!profile.reduceMotion);
showTab();

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
  /* Reload once when an updated version takes over, so the new files are used. */
  const hadController = !!navigator.serviceWorker.controller;
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController && !reloaded) { reloaded = true; location.reload(); } });
}
