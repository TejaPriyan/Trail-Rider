// Headless tests for the pure game logic: node tests/sim.mjs  (no browser, no dependencies)
import assert from "node:assert/strict";
import { Track } from "../js/track.js";
import { derive, newSim, step, score } from "../js/physics.js";
import { sanitize, defaults, encodeGhost, decodeGhost } from "../js/save.js";
import { CFG, UPS, BIOMES, dailyMissions } from "../js/config.js";

/** A simple predictive bot: steers around rocks/boulders/rockslides, ducks arches, hops logs. `lazy` = never steers. */
function ride(seed, up = defaults().up, lazy = false, maxS = 2000, mode = "endless", clsId = "trail", mutId = "none") {
  const tr = new Track(seed), u = derive(up, clsId, mutId), s = newSim(tr, up, mode, 0, clsId, mutId);
  const inp = { left: 0, right: 0, steer: 0, brake: 0, pedal: 0, jb: 0, trick: 0, boost: 0, wheelie: 0, tuck: 0 };
  let helmets = 0, stumbles = 0, minV = 99, maxV = 0;
  for (let i = 0; i < 120 * 400 && s.dead < .9 && !s.won && s.s < maxS; i++) {
    const o = tr.obs.find(o => o.type !== "ramp" && o.s > s.s - 1 && o.s - s.s < 40);
    const eta = o ? Math.max(0, Math.min(.8, (o.s - s.s) / Math.max(s.v, 10))) : 0;
    const ou = o ? (o.type === "slider" ? Track.sliderU(o, s.t + eta) : o.u) : 0;
    let target = 0;
    if (!lazy && o && o.type === "arch" && Math.abs(ou - s.u) < 2.2) {
      target = ou; inp.tuck = o.s - s.s < 10 ? 1 : 0;
    } else {
      inp.tuck = 0;
      if (o && Math.abs(ou - s.u) < 2.7) target = Math.max(-2.7, Math.min(2.7, ou >= 0 ? ou - 2.7 : ou + 2.7));
      else if (o) target = s.u;
    }
    if (!lazy && o && o.type === "log" && o.s - s.s < 7 && Math.abs(ou - s.u) < 1.9) inp.jb = .14;
    if (!lazy) { const e = target - s.u; inp.right = e > .15 ? 1 : 0; inp.left = e < -.15 ? 1 : 0; }
    step(s, inp, CFG.STEP, tr, u);
    for (const e of s.ev) { if (e === "helmet") helmets++; if (e === "stumble") stumbles++; }
    s.ev.length = 0;
    tr.prune(s.s); if (!s.dead) { minV = Math.min(minV, s.v); maxV = Math.max(maxV, s.v); }
    assert.ok(Number.isFinite(s.s) && Number.isFinite(s.y) && Number.isFinite(s.u), "state went NaN");
  }
  return { s: s.s, dead: s.dead > 0, won: s.won, sprintTime: s.sprintTime, why: s.why, bolts: s.bolts, helmets, stumbles, minV, maxV, hel: s.hel, clears: s.clears, ducks: s.ducks, overtakes: s.overtakes };
}

// 1. Fair terrain: the steering bot gets far across 20 seeds.
const res = [...Array(20).keys()].map(i => ride(i + 1));
const far = res.filter(r => r.s >= 1500).length;
console.log("bot distances (m):", res.map(r => Math.round(r.s)).join(" "));
console.log("bot crashes:", res.filter(r => r.dead).map(r => r.why + " at " + Math.round(r.s) + " m").join("; ") || "none");
assert.ok(far >= 18, `bot should reach 1500 m on nearly all seeds (got ${far}/20)`);
assert.ok(res.every(r => r.minV >= 3 && r.maxV <= 40), "speed stays inside its limits");
assert.ok(res.some(r => r.bolts > 20), "bolts are collectible");

// 2. Determinism & 5 biomes (including Volcanic Caldera at 3000 m).
assert.equal(BIOMES.length, 5); assert.equal(BIOMES[4].name, "Volcanic Caldera");
const a = new Track(77), b = new Track(77); a.ensure(1200); b.ensure(1200);
assert.deepEqual(a.obs, b.obs); assert.deepEqual(a.feat, b.feat); assert.deepEqual(a.pick, b.pick);
assert.ok(a.feat.length > 0, "trail surface features generate deterministically");

// 3. Fair spacing: gaps >= 28 m, opening empty, rocks/boulders only after 320 m.
const t = new Track(5); t.ensure(3000);
assert.ok(t.obs.every(o => o.s >= 170), "no obstacles in the opening");
for (let i = 1; i < t.obs.length; i++) { assert.ok(t.obs[i].s - t.obs[i - 1].s >= 28 - 1e-9, "gap too small"); }
assert.ok(t.obs.every(o => (o.type !== "rock" && o.type !== "boulder") || o.s >= 320), "rocks/boulders only after 320 m");
const slider = t.obs.find(o => o.type === "slider");
assert.ok(slider, "rolling rockslide generates on long trail");
for (let sec = 0; sec < 10; sec += .5) {
  const su = Track.sliderU(slider, sec);
  assert.ok(Math.abs(su) <= CFG.W - 1.1, "rockslide stays within trail walls");
}

// 4. Helmet saves crashes; Zen mode stumbles without dying; Sprint mode wins at 1500 m.
const noHelmet = ride(3, { ...defaults().up, helmet: 0 }, true), withHelmet = ride(3, { ...defaults().up, helmet: 2 }, true);
console.log("lazy rider:", Math.round(noHelmet.s), "m without helmet,", Math.round(withHelmet.s), "m with helmet (", withHelmet.helmets, "saves )");
assert.ok(withHelmet.helmets >= 1 && withHelmet.s > noHelmet.s, "helmet should save at least one crash");

const zenRun = ride(3, { ...defaults().up, helmet: 0 }, true, 900, "zen");
assert.ok(!zenRun.dead && zenRun.stumbles >= 1 && zenRun.s >= 900, "Zen mode stumbles instead of ending run");

const sprintRun = ride(2, defaults().up, false, 2000, "sprint");
assert.ok(sprintRun.won && sprintRun.sprintTime > 20 && sprintRun.s >= CFG.SPRINT_DIST, "Sprint mode completes cleanly at 1500 m");

// 5. All 10 upgrades improve gameplay metrics monotonically.
const baseUp = defaults().up;
const d0 = derive(baseUp);
const maxUp = Object.fromEntries(UPS.map(x => [x.id, x.max || CFG.MAXLV]));
const dMax = derive(maxUp);
assert.ok(dMax.steer > d0.steer && dMax.acc > d0.acc && dMax.bermKeep < d0.bermKeep && dMax.mudDrag < d0.mudDrag, "Tires improve handling, grip & mud resistance");
assert.ok(dMax.vmax > d0.vmax && dMax.gearAcc > d0.gearAcc, "Gears improve speed & accel");
assert.ok(dMax.tol > d0.tol && dMax.clean > d0.clean && dMax.jumpPop > d0.jumpPop, "Fork improves landing & pop");
assert.ok(dMax.air > d0.air && dMax.airDrag < d0.airDrag, "Frame improves air control & drag");
assert.ok(dMax.brakeF > d0.brakeF && dMax.brakeCarve > d0.brakeCarve, "Disc Brakes improve braking & carving");
assert.ok(dMax.mag > d0.mag && dMax.magPull > d0.magPull, "Magnet expands pickup & pull range");
assert.ok(dMax.boostDur > d0.boostDur && dMax.boostMul > d0.boostMul && dMax.boostStart > d0.boostStart, "Turbo Pack improves boosts");
assert.ok(dMax.trickSpd > d0.trickSpd && dMax.trickPts > d0.trickPts && dMax.maxCombo > d0.maxCombo, "Stunt Pedals improve tricks & combo");
assert.ok(dMax.dblBolt > d0.dblBolt && dMax.gateBolts > d0.gateBolts, "Hub Dynamo improves bolt yield");
assert.ok(dMax.helMax > d0.helMax && dMax.keepCombo, "Helmet improves survival & combo retention");

// 6. Bike Classes & Mutators (Tank log smash, Jumper 3x triple trick, Aero speed, Moon gravity, Pro daredevil).
{
  const dTank = derive(baseUp, "tank"), dJump = derive(baseUp, "jumper"), dAero = derive(baseUp, "aero");
  assert.ok(dTank.logSmash && dTank.tol > d0.tol && dTank.mudDrag < d0.mudDrag, "Downhill Tank stats");
  assert.ok(dJump.maxAirTricks === 3 && dJump.trickSpd > d0.trickSpd && dJump.jumpPop > d0.jumpPop, "Dirt Jumper stats");
  assert.ok(dAero.vmax > d0.vmax && dAero.turboGain > 1, "Carbon Aero stats");

  const dMoon = derive(baseUp, "trail", "moon"), dHyper = derive(baseUp, "trail", "hyper"), dPro = derive({ ...baseUp, helmet: 2 }, "trail", "pro");
  assert.ok(dMoon.grav < CFG.G * .75, "Moon Gravity lowers gravity");
  assert.ok(dHyper.scoreMul === 1.5 && dHyper.maxSpeed > 40, "Hyper Speed raises score & speed cap");
  assert.ok(dPro.noHelmet && dPro.helMax === 0 && dPro.boltMul === 2, "Pro Daredevil removes helmets and doubles bolts");

  // Tank smashes a log cleanly without dying
  const trL = new Track(1); trL.ensure(400);
  const log = trL.obs.find(o => o.type === "log");
  assert.ok(log, "track has a log");
  const sT = newSim(trL, baseUp, "endless", 0, "tank");
  sT.s = log.s - .2; sT.u = log.u; sT.y = trL.surfaceY(sT.s, sT.u); sT.v = 18;
  const inp = { left: 0, right: 0, steer: 0, brake: 0, pedal: 0, jb: 0, trick: 0, boost: 0, wheelie: 0, tuck: 0 };
  let evs = [];
  for (let i = 0; i < 6; i++) { step(sT, inp, CFG.STEP, trL, dTank); evs.push(...sT.ev); sT.ev.length = 0; }
  assert.ok(!sT.dead && evs.includes("smash"), "Downhill Tank smashes logs without crashing");

  // Dirt Jumper chains a 3x Triple-Trick in Moon Gravity
  const trJ = new Track(2), uJM = derive({ ...baseUp, stunt: 3 }, "jumper", "moon"), sJ = newSim(trJ, { ...baseUp, stunt: 3 }, "endless", 0, "jumper", "moon");
  sJ.air = true; sJ.vy = 11.5; sJ.y = trJ.surfaceY(0, 0) + 1.2; sJ.airT = .15;
  const jInp = { left: 0, right: 0, steer: 0, brake: 0, pedal: 0, jb: 0, trick: 1, boost: 0, wheelie: 0, tuck: 0 };
  let chains = 0; evs = [];
  for (let i = 0; i < 900 && (sJ.air || i < 5); i++) {
    if (sJ.trickDone && chains < 2) { jInp.trick = 3; chains++; }
    step(sJ, jInp, CFG.STEP, trJ, uJM); evs.push(...sJ.ev); sJ.ev.length = 0;
  }
  assert.ok(evs.includes("tripleTrick") && sJ.tricks === 3, "Dirt Jumper completes 3x Triple-Trick chain");
}

// 7. Low Tree Archway (crash upright vs. lowPass when tucked), AI Rivals (drafting + overtake), and HYPER-FLOW state.
{
  const tr = new Track(6); tr.ensure(1800);
  const arch = tr.obs.find(o => o.type === "arch");
  assert.ok(arch, "track contains a low tree archway");
  const u = derive(baseUp);
  // Upright hits arch
  const sUp = newSim(tr, baseUp);
  sUp.s = arch.s - .3; sUp.u = arch.u; sUp.y = tr.surfaceY(sUp.s, sUp.u); sUp.v = 18;
  const inp = { left: 0, right: 0, steer: 0, brake: 0, pedal: 0, jb: 0, trick: 0, boost: 0, wheelie: 0, tuck: 0 };
  for (let i = 0; i < 10 && !sUp.dead; i++) step(sUp, inp, CFG.STEP, tr, u);
  assert.ok(sUp.dead > 0 && sUp.why === "Hit a low tree arch", "upright rider hits low tree arch");

  // Tucked clears arch with lowPass
  const sDk = newSim(tr, baseUp);
  sDk.s = arch.s - .6; sDk.u = arch.u; sDk.y = tr.surfaceY(sDk.s, sDk.u); sDk.v = 20;
  const dkInp = { left: 0, right: 0, steer: 0, brake: 0, pedal: 0, jb: 0, trick: 0, boost: 0, wheelie: 0, tuck: 1 };
  let evs = [];
  for (let i = 0; i < 35; i++) { step(sDk, dkInp, CFG.STEP, tr, u); evs.push(...sDk.ev); sDk.ev.length = 0; }
  assert.ok(!sDk.dead && sDk.ducks === 1 && evs.includes("lowPass"), "tucked rider ducks under arch cleanly for lowPass bonus");

  // AI Rival slipstream drafting + overtake + Hyper-Flow trigger
  const sRv = newSim(tr, baseUp);
  sRv.rivals[0].s = 25; sRv.rivals[0].u = 0; sRv.rivals[0].v = 12; sRv.rivals[0].passed = false;
  sRv.s = 18; sRv.u = 0; sRv.v = 26; sRv.y = tr.surfaceY(18, 0); sRv.combo = CFG.FLOW_COMBO;
  let sawDraft = false, sawPass = false, sawFlow = false;
  for (let i = 0; i < 200; i++) {
    step(sRv, inp, CFG.STEP, tr, u);
    if (sRv.drafting) sawDraft = true;
    if (sRv.ev.includes("overtake")) sawPass = true;
    if (sRv.ev.includes("flow")) sawFlow = true;
    sRv.ev.length = 0;
  }
  assert.ok(sawDraft, "trailing a rival triggers slipstream drafting");
  assert.ok(sawPass && sRv.overtakes >= 1, "passing a rival triggers overtake bonus");
  assert.ok(sawFlow && sRv.flow, "high combo triggers HYPER-FLOW state");
}

// 8. Multi-tricks, Wheelie, Perfect Ramp Launch, Bridge Deck Lift, Double-Trick & Bail Crash.
{
  const tr = new Track(10), up = { ...baseUp, boost: 2, stunt: 2, dynamo: 2 }, u = derive(up);
  const s = newSim(tr, up), inp = { left: 0, right: 0, steer: 0, brake: 0, pedal: 1, jb: 0, trick: 0, boost: 1, wheelie: 0, tuck: 0 };
  step(s, inp, CFG.STEP, tr, u);
  assert.ok(s.ev.includes("turbo") && s.boost > 0 && s.turbos === 1, "manual turbo activates when charged >= 40%");
  inp.boost = 0; s.ev.length = 0;

  // Tailwhip -> Backflip -> Tabletop -> Double-Trick
  for (const [tk, evName] of [[1, "trick"], [2, "flip"], [3, "table"]]) {
    s.air = true; s.vy = 11.2; s.y = tr.surfaceY(s.s, s.u) + 1.2; s.airT = .15; inp.trick = tk;
    const evs = [];
    for (let i = 0; i < 400 && (s.air || i < 5); i++) { step(s, inp, CFG.STEP, tr, u); evs.push(...s.ev); s.ev.length = 0; }
    assert.ok(evs.includes(evName), `trick type ${evName} lands cleanly`);
  }
  s.air = true; s.vy = 11.2; s.y = tr.surfaceY(s.s, s.u) + 1.1; s.airT = .15; inp.trick = 1;
  let chained = false, dEvs = [];
  for (let i = 0; i < 600 && (s.air || i < 5); i++) {
    if (s.trickDone && !chained) { inp.trick = 3; chained = true; }
    step(s, inp, CFG.STEP, tr, u); dEvs.push(...s.ev); s.ev.length = 0;
  }
  assert.ok(dEvs.includes("doubleTrick") && s.tricks === 5, "chaining two mid-air tricks triggers doubleTrick");

  // Perfect Ramp Launch & Bridge elevation
  const pTr = new Track(12); pTr.ensure(1200);
  const ramp = pTr.obs.find(o => o.type === "ramp");
  const pS = newSim(pTr, baseUp), pU = derive(baseUp);
  pS.s = ramp.s + .2; pS.u = ramp.u; pS.y = pTr.surfaceY(pS.s, pS.u); pS.v = 20;
  step(pS, { left: 0, right: 0, steer: 0, brake: 0, pedal: 0, jb: .14, trick: 0, boost: 0, wheelie: 0, tuck: 0 }, CFG.STEP, pTr, pU);
  assert.ok(pS.ev.includes("perfectRamp") && pS.air && pS.bonus >= 45, "timing jump on ramp lip triggers perfectRamp");

  const br = pTr.feat.find(f => f.type === "bridge");
  const brS = newSim(pTr, baseUp);
  brS.s = br.s; brS.u = br.u; brS.y = pTr.surfaceY(br.s, br.u); brS.v = 18;
  step(brS, { left: 0, right: 0, steer: 0, brake: 0, pedal: 0, jb: 0, trick: 0, boost: 0, wheelie: 0, tuck: 0 }, CFG.STEP, pTr, pU);
  assert.ok(brS.onBridge && brS.y > pTr.surfaceY(brS.s, brS.u) + .18, "bike rides cleanly atop elevated bridge planks");
}

// 9. Daily missions & Ghost Challenge TRG1 codec & Save sanitization.
const dm1 = dailyMissions("2026-12-18"), dm2 = dailyMissions("2026-12-18");
assert.equal(dm1.length, 3); assert.deepEqual(dm1.map(x => x.id), dm2.map(x => x.id));
assert.equal(new Set(dm1.map(x => x.id)).size, 3);

const gCode = encodeGhost(4242, [[0, 0, 0, 0], [.5, 10.2, .3, -.7], [1.0, 22.8, -.4, -1.5]]);
assert.ok(gCode.startsWith("TRG1:"));
const gDec = decodeGhost(gCode);
assert.equal(gDec.seed, 4242); assert.equal(gDec.ghost.length, 3);
assert.equal(decodeGhost("garbage"), null); assert.equal(decodeGhost("TRG1:notbase64!"), null);

// 200-sample (~90 s) Ghost codec round-trip stays cleanly under the 16,000-char limit.
const longGhost = Array.from({ length: 220 }, (_, i) => [+(i * .45).toFixed(2), +(i * 8.1).toFixed(2), +Math.sin(i * .2).toFixed(2), +(-i * .4).toFixed(2)]);
const longCode = encodeGhost(9090, longGhost);
assert.ok(longCode.length < 16000, `long ghost code should fit decode limit (got ${longCode.length})`);
const longDec = decodeGhost(longCode);
assert.equal(longDec.seed, 9090); assert.equal(longDec.ghost.length, 200);

// Holding wheelie must immediately yield to tuck/brake so low arches can always be ducked.
{
  const trW = new Track(6); trW.ensure(1800);
  const archW = trW.obs.find(o => o.type === "arch");
  const sW = newSim(trW, baseUp), uW = derive(baseUp);
  sW.s = archW.s - 3; sW.u = archW.u; sW.y = trW.surfaceY(sW.s, sW.u); sW.v = 18;
  const wInp = { left: 0, right: 0, steer: 0, brake: 0, pedal: 0, jb: 0, trick: 0, boost: 0, wheelie: 1, tuck: 0 };
  step(sW, wInp, CFG.STEP, trW, uW);
  assert.ok(sW.wheelie && !sW.tuck, "wheelie engages on clear ground");
  wInp.tuck = 1;
  step(sW, wInp, CFG.STEP, trW, uW);
  assert.ok(!sW.wheelie && sW.tuck, "tuck overrides wheelie on the exact same frame");
  for (let i = 0; i < 45; i++) step(sW, wInp, CFG.STEP, trW, uW);
  assert.ok(!sW.dead && sW.ducks === 1, "ducking while holding wheelie clears the low arch");
}

assert.deepEqual(sanitize(null), defaults()); assert.deepEqual(sanitize("junk"), defaults());
const m = sanitize({ bolts: 30, best: 500, up: { tire: 2, gear: 1, fork: 3, helmet: 9 }, skin: "nope" }, true);
assert.equal(m.bolts, 30); assert.equal(m.up.tire, 2); assert.equal(m.up.helmet, 2); assert.equal(m.best, 0); assert.equal(m.skin, "orange");
const sv = sanitize({ bikeClass: "aero", mutator: "moon", set: { touchMode: "gyro", music: false, slowMo: false } });
assert.equal(sv.bikeClass, "aero"); assert.equal(sv.mutator, "moon"); assert.equal(sv.set.touchMode, "gyro"); assert.equal(sv.set.music, false);

console.log("all tests passed");
