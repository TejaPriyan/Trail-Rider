// Tunables and static game data. Units: metres, seconds.
import { hashStr, rng } from "./util.js";
export const CFG = {
  W: 3.4,            // trail half-width
  G: 18,             // gravity (arcade, a bit stronger than real)
  STEP: 1 / 120,     // fixed physics step
  VIEW: 185,         // draw distance along the trail
  CHUNK: 40,         // terrain chunk length
  MAXLV: 4, GOAL_BONUS: 15, MISSION_BONUS: 20, CHECKPOINT: 500, SPRINT_DIST: 1500,
  FLOW_COMBO: 10, MAX_RIVALS: 2,
  SAVE_KEY: "trail-rider-3d-v1", OLD_KEYS: ["trail-rider-v2", "trail-rider"],
};
export const MODES = {
  endless: { name: "Endless Trail", desc: "Ride as far as you can" },
  daily:   { name: "Daily Ride",    desc: "Today's shared mountain seed" },
  sprint:  { name: "1.5 km Sprint", desc: "Race the clock to 1,500 m" },
  zen:     { name: "Zen Free Ride", desc: "Stumble instead of crashing" },
};
export const CLASSES = [
  { id: "trail",  name: "Trail All-Rounder", cost: 0,   req: "Default",                    perk: "Balanced handling, speed & suspension",               ok: () => true },
  { id: "tank",   name: "Downhill Tank",     cost: 100, req: "600 m best or 100 bolts",    perk: "Smashes logs cleanly, +22% drop tol, -40% mud drag", ok: s => s.best >= 600 || !!s.unlockedClasses?.tank },
  { id: "jumper", name: "Dirt Jumper",       cost: 120, req: "15 tricks or 120 bolts",     perk: "3x Triple-Trick air chains, +22% spin speed, +10% pop", ok: s => s.stats.tricks >= 15 || !!s.unlockedClasses?.jumper },
  { id: "aero",   name: "Carbon Aero",       cost: 180, req: "1,500 m best or 180 bolts",  perk: "+10% top speed, +25% Turbo gain, razor carving",     ok: s => s.best >= 1500 || !!s.unlockedClasses?.aero },
];
export const MUTATORS = {
  none:  { id: "none",  name: "Standard",      desc: "Classic mountain physics" },
  moon:  { id: "moon",  name: "Moon Gravity",  desc: "0.68x gravity — huge hangtime & trick chains" },
  hyper: { id: "hyper", name: "Hyper Speed",   desc: "1.22x speed & 1.5x score multiplier" },
  pro:   { id: "pro",   name: "Pro Daredevil", desc: "2x bolts earned, zero helmets" },
};
export const upgradeCost = (up, lv) => Math.round(up.base * Math.pow(1.75, lv));
export const UPS = [
  { id: "tire",   cat: "Handling",   name: "Tires",        base: 10, fx: l => `+${l * 14}% grip, +${l * 12}% pedal power, -${l * 18}% mud drag` },
  { id: "gear",   cat: "Speed",      name: "Gears",        base: 12, fx: l => `+${l * 7}% top speed, +${l * 12}% downhill drive` },
  { id: "fork",   cat: "Suspension", name: "Fork",         base: 10, fx: l => `Safe landing ${(18.5 + 2 * l).toFixed(1)} m/s, +${l * 4}% jump pop` },
  { id: "frame",  cat: "Handling",   name: "Frame",        base: 10, fx: l => `+${l * 22}% air steering, -${l * 8}% air drag` },
  { id: "brake",  cat: "Handling",   name: "Disc Brakes",  base: 10, fx: l => `+${l * 18}% stopping power, +${l * 12}% brake-carving turn speed` },
  { id: "magnet", cat: "Utility",    name: "Magnet",       base: 10, fx: l => `Pickup radius ${(1.6 + .45 * l).toFixed(1)} m with active bolt pull` },
  { id: "boost",  cat: "Speed",      name: "Turbo Pack",   base: 12, fx: l => `${(4 + .9 * l).toFixed(1)} s boost, +${l * 5}% turbo speed, ${l ? `start w/ ${Math.min(100, 25 * l)}% charge` : "charge via stunts"}` },
  { id: "stunt",  cat: "Tricks",     name: "Stunt Pedals", base: 12, fx: l => `+${l * 20}% trick speed, +${l * 25}% trick pts, max x${(3 + .5 * l).toFixed(1)} combo` },
  { id: "dynamo", cat: "Utility",    name: "Hub Dynamo",   base: 14, fx: l => `${l * 15}% double-bolt chance, +${3 + l * 2} bolts per ${CFG.CHECKPOINT} m gate` },
  { id: "helmet", cat: "Safety",     name: "Helmet",       base: 18, max: 2, fx: l => l ? `Survives ${l} crash${l > 1 ? "es" : ""} per run${l > 1 ? " & keeps 50% combo" : ""}` : "No crash protection yet (shield pickups work)" },
];
export const SKINS = [
  { id: "orange",  name: "Trail Orange",   c: 0xE4572B, req: "Default",                    ok: () => true },
  { id: "green",   name: "Pine Green",     c: 0x2F8F5B, req: "Reach 300 m best",           ok: s => s.best >= 300 },
  { id: "blue",    name: "Glacier Blue",   c: 0x2E7DD1, req: "Reach 800 m best",           ok: s => s.best >= 800 },
  { id: "gold",    name: "Bolt Gold",      c: 0xE0A21B, req: "Collect 150 bolts in total", ok: s => s.stats.bolts >= 150 },
  { id: "crimson", name: "Canyon Crimson", c: 0xD6384B, req: "Reach 1,500 m best",         ok: s => s.best >= 1500 },
  { id: "neon",    name: "Twilight Cyan",  c: 0x16D6C6, req: "Land 20 tricks or 2,200 m",  ok: s => s.stats.tricks >= 20 || s.best >= 2200 },
  { id: "magma",   name: "Volcanic Magma", c: 0xFF451A, req: "Reach 2,800 m best",         ok: s => s.best >= 2800 },
];
export const GOALS = [
  { id: "d500",   name: "Ride 500 m in one run",               ok: r => r.dist >= 500 },
  { id: "d1000",  name: "Ride 1,000 m in one run",             ok: r => r.dist >= 1000 },
  { id: "d2000",  name: "Ride 2,000 m in one run",             ok: r => r.dist >= 2000 },
  { id: "d3000",  name: "Reach Volcanic Caldera (3,000 m)",    ok: r => r.dist >= 3000 },
  { id: "b25",    name: "Collect 25 bolts in one run",         ok: r => r.bolts >= 25 },
  { id: "c5",     name: "Land 5 clean jumps in one run",       ok: r => r.clean >= 5 },
  { id: "gold",   name: "Grab a golden bolt",                  ok: r => r.golds >= 1 },
  { id: "trick3", name: "Land 3 mid-air tricks in one run",    ok: r => r.tricks >= 3 },
  { id: "clear3", name: "Hop over 3 obstacles in one run",     ok: r => r.clears >= 3 },
  { id: "turbo3", name: "Trigger Turbo 3 times in one run",    ok: r => r.turbos >= 3 },
  { id: "pass3",  name: "Overtake 3 rival bikers in one run",  ok: r => r.overtakes >= 3 },
  { id: "duck2",  name: "Duck under 2 fallen arches in a run", ok: r => r.ducks >= 2 },
];
export const MISSION_POOL = [
  { id: "m_trick3",  name: "Land 3 tricks in one run",             ok: r => r.tricks >= 3 },
  { id: "m_flip1",   name: "Land a Backflip off a ramp",           ok: r => r.flips >= 1 },
  { id: "m_near3",   name: "Pull off 3 Near Misses in one run",    ok: r => r.nears >= 3 },
  { id: "m_clear4",  name: "Hop over 4 obstacles in one run",      ok: r => r.clears >= 4 },
  { id: "m_nobrake", name: "Reach 700 m without braking",          ok: r => r.dist >= 700 && r.brakes === 0 },
  { id: "m_speed",   name: "Hit 110 km/h top speed",               ok: r => r.maxV * 3.6 >= 110 },
  { id: "m_bridge2", name: "Cross 2 timber bridges cleanly",       ok: r => r.bridges >= 2 },
  { id: "m_combo",   name: "Reach a x3.0 combo streak",            ok: r => r.maxCombo >= 8 },
  { id: "m_gold2",   name: "Grab 2 golden bolts in one run",       ok: r => r.golds >= 2 },
  { id: "m_wheelie", name: "Hold 3 s of Wheelie in one run",       ok: r => r.wheelieT >= 3 },
  { id: "m_duck2",   name: "Duck under 2 low tree arches",         ok: r => r.ducks >= 2 },
  { id: "m_pass2",   name: "Overtake 2 rival bikers",              ok: r => r.overtakes >= 2 },
  { id: "m_flow",    name: "Ignite HYPER-FLOW state (x3.5+)",      ok: r => r.maxCombo >= CFG.FLOW_COMBO },
];
/** Deterministically picks 3 distinct daily missions for YYYY-MM-DD. */
export function dailyMissions(dateStr) {
  const pool = [...MISSION_POOL], r = rng(hashStr("missions-" + dateStr)), out = [];
  for (let i = 0; i < 3 && pool.length; i++) {
    const idx = Math.floor(r() * pool.length);
    out.push(pool.splice(idx, 1)[0]);
  }
  return out;
}
// Scenery by distance (m): Pine Forest, Alpine Ridge, Canyon Sunset, Twilight Peak, Volcanic Caldera.
export const BIOMES = [
  { at: 0,    name: "Pine Forest",      sky: 0x8EC5D8, skyTop: 0x3D88B8, skyBot: 0xD8EFE3, fog: 0xCFE3D6, ground: 0x3F6B4F, trail: 0xC9A96B, tree: 0x2C5A44, rock: 0x7C8B8E, sun: 0xFFE9A8, dark: 0,   aurora: 0, weather: "leaf" },
  { at: 600,  name: "Alpine Ridge",     sky: 0x9DBBE0, skyTop: 0x3669A8, skyBot: 0xE6F1FA, fog: 0xDCE8F2, ground: 0x7C8E9C, trail: 0xE6D3A8, tree: 0x4A6B7A, rock: 0x9AA9B8, sun: 0xFFF4D0, dark: 0,   aurora: 0, weather: "snow" },
  { at: 1400, name: "Canyon Sunset",    sky: 0xF08A4B, skyTop: 0x5D356A, skyBot: 0xFFAE68, fog: 0xF6C79A, ground: 0x8B5A47, trail: 0xE8A559, tree: 0x6B3A3A, rock: 0xA65A52, sun: 0xFF9A55, dark: .22, aurora: 0, weather: "dust" },
  { at: 2200, name: "Twilight Peak",    sky: 0x1A223D, skyTop: 0x0A1026, skyBot: 0x2F416D, fog: 0x2B385C, ground: 0x253045, trail: 0x837C98, tree: 0x192E3A, rock: 0x65708B, sun: 0xD2E4FF, dark: .86, aurora: 1, weather: "firefly" },
  { at: 3000, name: "Volcanic Caldera", sky: 0x2A1416, skyTop: 0x170A0D, skyBot: 0x7A2A1A, fog: 0x5A231B, ground: 0x2B2428, trail: 0x61504B, tree: 0x3D2622, rock: 0x43383C, sun: 0xFF5A1F, dark: .72, aurora: 0, weather: "ember" },
];
