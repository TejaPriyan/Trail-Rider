// Versioned, validated save data with migration from 2D saves + shareable Ghost Challenge code codecs.
import { CFG, UPS, SKINS, GOALS, MODES, CLASSES, MUTATORS } from "./config.js";
export const defaults = () => ({
  v: 1, skin: "orange", bikeClass: "trail", unlockedClasses: { trail: true }, mutator: "none",
  bolts: 0, best: 0, bestScore: 0, bestSprint: 0,
  up: Object.fromEntries(UPS.map(u => [u.id, 0])),
  stats: { runs: 0, dist: 0, bolts: 0, clean: 0, tricks: 0, clears: 0, flips: 0, nears: 0, overtakes: 0, ducks: 0 },
  goals: {},
  daily: { date: "", best: 0 },
  missions: { date: "", done: {} },
  runs: [],
  ghost: [],
  ghostSeed: 0,
  set: { sound: true, music: true, volume: .8, haptics: true, autoPedal: null, touchMode: "drag", leftHand: false, slowMo: true, reduce: false, quality: "high", cam: "chase" },
});
const ci = (x, m) => { x = Math.floor(+x); return isFinite(x) && x > 0 ? Math.min(m, x) : 0; };
const cf = (x, lo, hi, fb) => { x = +x; return isFinite(x) ? Math.min(hi, Math.max(lo, x)) : fb; };
const read = k => { try { const t = localStorage.getItem(k); return t ? JSON.parse(t) : null; } catch (e) { return null; } };
const cleanGhost = arr => Array.isArray(arr)
  ? arr.slice(0, 260)
      .filter(pt => Array.isArray(pt) && pt.length === 4 && pt.every(n => typeof n === "number" && isFinite(n)))
      .map(pt => pt.map(n => Math.round(n * 100) / 100))
  : [];

/** Validates each field on its own so one bad value never wipes the rest. migrate=true copies only bolts, upgrades and bike color. */
export function sanitize(o, migrate) {
  const d = defaults(); if (!o || typeof o !== "object") return d;
  d.bolts = ci(o.bolts, 1e9);
  const u = o.up && typeof o.up === "object" ? o.up : {};
  UPS.forEach(x => d.up[x.id] = Math.min(ci(u[x.id], CFG.MAXLV), x.max || CFG.MAXLV));
  if (SKINS.some(x => x.id === o.skin)) d.skin = o.skin;
  if (migrate) return d;
  if (CLASSES.some(c => c.id === o.bikeClass)) d.bikeClass = o.bikeClass;
  if (o.unlockedClasses && typeof o.unlockedClasses === "object") {
    CLASSES.forEach(c => { if (o.unlockedClasses[c.id] === true) d.unlockedClasses[c.id] = true; });
  }
  if (MUTATORS[o.mutator]) d.mutator = o.mutator;
  d.best = ci(o.best, 1e7); d.bestScore = ci(o.bestScore, 1e9);
  d.bestSprint = cf(o.bestSprint, 0, 9999, 0);
  const st = o.stats && typeof o.stats === "object" ? o.stats : {};
  for (const k in d.stats) d.stats[k] = ci(st[k], 1e9);
  const g = o.goals && typeof o.goals === "object" ? o.goals : {};
  GOALS.forEach(x => d.goals[x.id] = g[x.id] === true);
  if (o.daily && typeof o.daily.date === "string") { d.daily.date = o.daily.date.slice(0, 10); d.daily.best = ci(o.daily.best, 1e9); }
  if (o.missions && typeof o.missions.date === "string") {
    d.missions.date = o.missions.date.slice(0, 10);
    if (o.missions.done && typeof o.missions.done === "object") {
      for (const k of Object.keys(o.missions.done)) if (o.missions.done[k] === true) d.missions.done[k] = true;
    }
  }
  if (Array.isArray(o.runs)) {
    d.runs = o.runs.slice(0, 5).filter(r => r && typeof r === "object").map(r => ({
      dist: ci(r.dist, 1e7), score: ci(r.score, 1e9),
      mode: MODES[r.mode] ? r.mode : "endless",
      biome: typeof r.biome === "string" ? r.biome.slice(0, 24) : "Pine Forest",
      date: typeof r.date === "string" ? r.date.slice(0, 10) : "",
    }));
  }
  d.ghost = cleanGhost(o.ghost);
  d.ghostSeed = ci(o.ghostSeed, 2147483647);
  const s = o.set && typeof o.set === "object" ? o.set : {};
  d.set.sound = s.sound !== false;
  d.set.music = s.music !== false;
  d.set.volume = cf(s.volume, 0, 1, .8);
  d.set.haptics = s.haptics !== false;
  d.set.autoPedal = typeof s.autoPedal === "boolean" ? s.autoPedal : null;
  d.set.touchMode = s.touchMode === "gyro" || s.touchMode === "pads" ? s.touchMode : "drag";
  d.set.leftHand = s.leftHand === true;
  d.set.slowMo = s.slowMo !== false;
  d.set.reduce = s.reduce === true;
  d.set.quality = s.quality === "low" ? "low" : "high";
  d.set.cam = s.cam === "action" || s.cam === "helmet" ? s.cam : "chase";
  return d;
}

const toB64 = str => typeof btoa === "function" ? btoa(str) : Buffer.from(str, "utf8").toString("base64");
const fromB64 = str => typeof atob === "function" ? atob(str) : Buffer.from(str, "base64").toString("utf8");

/** Encodes a trail seed + ghost sample array into a compact shareable TRG1:... code. */
export function encodeGhost(seed, ghost) {
  const g = cleanGhost(ghost).slice(0, 200).map(p => [Math.round(p[0] * 10), Math.round(p[1] * 10), Math.round(p[2] * 10), Math.round(p[3] * 10)]);
  if (g.length < 3) return "";
  return "TRG1:" + toB64(JSON.stringify({ s: ci(seed, 2147483647) || 1, g }));
}
/** Decodes a TRG1:... Ghost Challenge code safely; returns null on malformed input. */
export function decodeGhost(code) {
  if (typeof code !== "string") return null;
  const trimmed = code.trim();
  if (!trimmed.startsWith("TRG1:") || trimmed.length > 16000) return null;
  try {
    const obj = JSON.parse(fromB64(trimmed.slice(5)));
    if (!obj || typeof obj !== "object" || !Array.isArray(obj.g)) return null;
    const ghost = cleanGhost(obj.g.map(p => Array.isArray(p) && p.length === 4 ? p.map(v => +v / 10) : null));
    if (ghost.length < 3) return null;
    return { seed: ci(obj.s, 2147483647) || 1, ghost };
  } catch (e) { return null; }
}

export function load() {
  const own = read(CFG.SAVE_KEY);
  if (own && own.v === 1) return sanitize(own);
  for (const k of CFG.OLD_KEYS) { const old = read(k); if (old) return sanitize(old, true); } // old saves are read, never deleted
  return defaults();
}
export function store(save) { try { localStorage.setItem(CFG.SAVE_KEY, JSON.stringify(save)); } catch (e) {} }
