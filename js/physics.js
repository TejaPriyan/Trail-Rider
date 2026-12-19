// Pure simulation of the rider, bike classes, mutators, AI rivals, slipstream drafting & Flow state. No DOM, no Three.js.
import { CFG } from "./config.js";
import { Track } from "./track.js";
import { lerp, clamp } from "./util.js";
const JUMP = 6.9, RAMP = 9.6;

/** Turns upgrade levels, bike class and mutator into real gameplay numbers. */
export const derive = (up, clsId = "trail", mutId = "none") => {
  const tank = clsId === "tank", jumper = clsId === "jumper", aero = clsId === "aero";
  const moon = mutId === "moon", hyper = mutId === "hyper", pro = mutId === "pro";
  return {
    cls: clsId, mut: mutId,
    acc: 4.2 * (1 + .12 * up.tire + .08 * up.gear) * (aero ? 1.08 : 1),
    steer: 6.6 * (1 + .14 * up.tire) * (tank ? .94 : aero ? 1.1 : 1),
    mudDrag: 2.4 * Math.max(.25, 1 - .18 * up.tire) * (tank ? .6 : 1),
    brakeF: 14 * (1 + .18 * up.brake),
    brakeCarve: 1 + .12 * up.brake,
    bermKeep: Math.max(.15, .6 - .1 * up.tire),
    vmax: (1 + .07 * up.gear) * (aero ? 1.1 : 1) * (hyper ? 1.22 : 1),
    maxSpeed: hyper ? 46 : 40,
    gearAcc: 1 + .12 * up.gear,
    grav: CFG.G * (moon ? .68 : 1),
    jumpPop: (1 + .04 * up.fork + .02 * up.frame) * (jumper ? 1.1 : 1),
    clean: (12.2 + .8 * up.fork) * (tank ? 1.15 : 1),
    tol: (18.5 + 2 * up.fork) * (tank ? 1.22 : 1),
    fork: up.fork,
    mag: 1.6 + .45 * up.magnet,
    magPull: up.magnet > 0 ? 1.6 + .45 * up.magnet + 2.2 : 0,
    air: (1 + .22 * up.frame) * (jumper ? 1.1 : 1),
    airDrag: 1 - .08 * up.frame,
    boostDur: 4 + .9 * up.boost,
    boostMul: 1.3 + .05 * up.boost,
    boostStart: Math.min(100, 25 * up.boost),
    turboGain: aero ? 1.25 : 1,
    trickSpd: (1 + .2 * up.stunt) * (jumper ? 1.22 : 1),
    trickPts: 1 + .25 * up.stunt,
    maxAirTricks: jumper ? 3 : 2,
    maxCombo: 8 + 2 * up.stunt,
    dblBolt: .15 * up.dynamo,
    gateBolts: 3 + 2 * up.dynamo,
    helMax: pro ? 0 : up.helmet,
    noHelmet: pro,
    keepCombo: !pro && up.helmet >= 2,
    logSmash: tank,
    boltMul: pro ? 2 : 1,
    scoreMul: hyper ? 1.5 : 1,
  };
};

const RIVAL_COLS = [0x3b82f6, 0xec4899, 0x22c55e, 0xf59e0b];
function makeRivals(tr, seed) {
  return Array.from({ length: CFG.MAX_RIVALS }, (_, i) => ({
    id: i, s: 125 + i * 165, u: i % 2 === 0 ? -1.4 : 1.4, uv: 0,
    v: 14.5 + i * 1.4, y: tr.height(125 + i * 165), passed: false,
    color: RIVAL_COLS[(seed + i) % RIVAL_COLS.length],
  }));
}

export const newSim = (tr, up, mode = "endless", prevBest = 0, clsId = "trail", mutId = "none") => {
  const u = derive(up, clsId, mutId);
  return {
    mode, daily: mode === "daily", won: false, sprintTime: 0,
    s: 0, u: 0, uv: 0, v: 12, y: tr.surfaceY(0, 0), vy: 0, air: false, airT: 0,
    onRamp: false, onBridge: false, onSkinny: false, inMud: false, inWater: false,
    wheelie: false, wheelieT: 0, _whTick: 0, tuck: false,
    boost: 0, turbo: u.boostStart, hel: u.helMax, inv: 0, dead: 0, why: "", tip: "",
    bolts: 0, golds: 0, bonus: 0, combo: 0, maxCombo: 0, clean: 0,
    flow: false, timeScale: 1, drafting: false, draftT: 0, lastPan: 0,
    tricks: 0, flips: 0, clears: 0, nears: 0, bridges: 0, skinnies: 0, ducks: 0, overtakes: 0, turbos: 0, shields: 0,
    airTrick: 0, trickType: "", trickT: 0, trickDone: false, airTricks: 0, airTrickList: [], landDip: 0,
    maxV: 12, maxAir: 0, maxJumpDist: 0, _jumpS: 0, brakeT: 0, brakes: 0,
    prevBest, beatBest: false, nextGate: CFG.CHECKPOINT, seq: 0, t: 0,
    rivals: makeRivals(tr, tr.seed || 1),
    ghost: [[0, 0, 0, tr.height(0)]], _ghostT: 0,
    picked: new Set(), used: new Set(), cleared: new Set(), ev: [], _u: u,
  };
};
export const mult = s => 1 + .25 * Math.min(s.combo, s._u ? s._u.maxCombo : 8);
export const dist = s => Math.max(0, Math.floor(s.s));
export const score = s => Math.round((dist(s) + s.bonus) * (s._u ? s._u.scoreMul : 1));
const bonus = (s, n) => { s.bonus += Math.round(n * mult(s) * (s.flow ? 1.15 : 1)); };
const addTurbo = (s, amt) => { s.turbo = Math.min(100, s.turbo + amt * (s._u ? s._u.turboGain : 1)); };
const bumpCombo = s => { s.combo++; if (s.combo > s.maxCombo) s.maxCombo = s.combo; };

/** A hit. Helmet absorbs it; Zen mode stumbles instead of ending the run; otherwise the run ends. */
function hit(s, why, tip, u) {
  if (s.hel > 0) {
    s.hel--; s.inv = 1.6; s.v = Math.max(8, s.v * .72);
    s.combo = u.keepCombo ? Math.floor(s.combo * .5) : 0;
    s.airTrick = 0; s.trickType = ""; s.trickT = 0; s.trickDone = false; s.airTricks = 0; s.airTrickList.length = 0; s.wheelie = false;
    s.flow = s.combo >= CFG.FLOW_COMBO;
    s.ev.push("helmet"); return false;
  }
  if (s.mode === "zen") {
    s.inv = 1.6; s.v = Math.max(8, s.v * .65); s.combo = 0; s.flow = false;
    s.airTrick = 0; s.trickType = ""; s.trickT = 0; s.trickDone = false; s.airTricks = 0; s.airTrickList.length = 0; s.wheelie = false;
    s.ev.push("stumble"); return false;
  }
  s.dead = .001; s.why = why; s.tip = tip; s.wheelie = false; s.flow = false; s.timeScale = 1; s.ev.push("crash"); return true;
}

/** Updates AI Rival Downhill Bikers and checks slipstream drafting & overtakes. */
function stepRivals(s, dt, tr) {
  s.drafting = false;
  const lim = CFG.W - .85;
  for (const rv of s.rivals) {
    // Recycle rivals far behind or far ahead so races stay lively all run
    if (rv.s < s.s - 28 || rv.s > s.s + 260) {
      rv.s = s.s + 135 + ((rv.id * 73 + s.seq) % 85);
      rv.u = rv.id % 2 === 0 ? -1.4 : 1.4; rv.uv = 0; rv.passed = false;
    }
    const hard = Math.min(1, rv.s / 2000);
    const vGoal = lerp(14.8, 22.8, hard) + (rv.id % 2) * 1.6;
    rv.v += (vGoal - rv.v) * Math.min(1, dt * 1.5);
    // Simple obstacle avoidance for rival AI
    let tgt = Math.sin(rv.s / 48 + rv.id * 2.1) * 1.6;
    for (const o of tr.obs) {
      if (o.s > rv.s - 1 && o.s - rv.s < 26 && o.type !== "ramp") {
        const ou = o.type === "slider" ? Track.sliderU(o, s.t) : o.u;
        if (Math.abs(ou - rv.u) < 2.2) { tgt = clamp(ou >= 0 ? ou - 2.4 : ou + 2.4, -lim, lim); break; }
      }
    }
    rv.uv += ((tgt - rv.u) * 3.5 - rv.uv) * Math.min(1, dt * 5);
    rv.u = clamp(rv.u + rv.uv * dt, -lim, lim);
    rv.s += rv.v * dt;
    rv.y = tr.surfaceY(rv.s, rv.u);

    // Slipstream drafting directly behind a rival
    const gap = rv.s - s.s, du = Math.abs(rv.u - s.u);
    if (!s.air && gap > 1.8 && gap < 15 && du < 1.35) {
      s.drafting = true; s.draftT += dt;
      addTurbo(s, 14 * dt);
    }
    // Overtake bonus when slingshotting past a rival!
    if (!rv.passed && s.s > rv.s + 1.2 && s.s - rv.s < 14) {
      rv.passed = true; s.overtakes++; bumpCombo(s); bonus(s, 80); addTurbo(s, 22);
      s.lastPan = clamp((rv.u - s.u) / 3, -1, 1);
      s.ev.push("overtake");
    }
  }
}

/** Advances one fixed step. `inp` = {left,right,steer,brake,pedal,jb,trick,boost,wheelie,tuck}. Events go to s.ev. */
export function step(s, inp, dt, tr, u) {
  s._u = u; s.seq++; s.t += dt;
  inp.jb = Math.max(0, inp.jb - dt);
  s.inv = Math.max(0, s.inv - dt); s.boost = Math.max(0, s.boost - dt); s.landDip = Math.max(0, s.landDip - dt * 4);
  if (s.dead || s.won) {
    if (s.dead) s.dead += dt;
    s.timeScale = 1;
    s.v *= 1 - 3 * dt; s.s += s.v * dt; s.y = Math.max(s.y - 9 * dt, tr.surfaceY(s.s, s.u)); return;
  }

  // Track deliberate braking (ignore sub-0.25s taps for no-brake mission)
  if (inp.brake) { s.brakeT += dt; if (s.brakeT >= .25) s.brakes++; } else s.brakeT = 0;

  // Aero Tuck (dedicated tuck OR holding Brake on ground lets players duck cleanly under low arches, overriding wheelie immediately)
  if (inp.tuck || inp.brake) s.wheelie = false;
  s.tuck = !s.air && !!(inp.tuck || inp.brake);

  if (inp.boost && s.turbo >= 40 && s.boost <= .1) {
    s.boost = u.boostDur * (.55 + .45 * (s.turbo - 40) / 60); s.turbo = 0; s.turbos++; s.ev.push("turbo");
  }

  // HYPER-FLOW state activation check
  const wasFlow = s.flow;
  s.flow = s.combo >= CFG.FLOW_COMBO;
  if (s.flow && !wasFlow) s.ev.push("flow");

  const b = s.boost > 0, vT = lerp(16, 26, Math.min(1, s.s / 2500)) * u.vmax * (b ? u.boostMul : 1), sl = tr.slope(s.s);
  let a = -9.8 * sl * .8 + clamp((vT - s.v) * .8 * u.gearAcc, 0, 3.6 * u.gearAcc) + (inp.pedal ? u.acc : 0) + (b ? 6 : 0) - (inp.brake ? u.brakeF : 0) - .0009 * u.airDrag * (s.tuck && !inp.brake ? .7 : 1) * s.v * s.v;
  if (s.onBridge || s.onSkinny) a += 1.6;
  if (s.drafting) a += 2.8;
  if (s.inMud) a -= u.mudDrag * (s.v * .14);
  if (s.inWater) a -= 3.2 * (s.v * .16);
  if (s.v > vT * 1.25) a -= (s.v - vT * 1.25) * 1.5;
  s.v = clamp(s.v + a * dt, inp.brake ? 3 : 6, u.maxSpeed);
  if (s.v > s.maxV) s.maxV = s.v;

  // Analog or digital lateral steering inside the banked trail walls.
  const lim = CFG.W - .5;
  const steerIn = typeof inp.steer === "number" && inp.steer !== 0 ? clamp(inp.steer, -1, 1) : (inp.right - inp.left);
  const k = s.air ? u.air * .52 : inp.brake ? u.brakeCarve : s.wheelie ? .78 : 1;
  s.uv += (steerIn * u.steer * k - s.uv) * Math.min(1, dt * 9); s.u += s.uv * dt;
  if (Math.abs(s.u) > lim) { s.u = clamp(s.u, -lim, lim); s.uv = 0; s.v *= 1 - u.bermKeep * dt; }
  s.s += s.v * dt; tr.ensure(s.s + CFG.VIEW + 60);
  const gy = tr.surfaceY(s.s, s.u), slp = tr.slope(s.s);

  // Update AI Rivals & Slipstream Drafting
  stepRivals(s, dt, tr);

  // Record compact ghost samples for Personal Best replay
  s._ghostT += dt;
  if (s._ghostT >= .45 && s.ghost.length < 260) {
    s._ghostT = 0; s.ghost.push([s.t, s.s, s.u, s.y]);
  }

  // Personal Best milestone celebration
  if (s.prevBest >= 100 && !s.beatBest && s.s >= s.prevBest) {
    s.beatBest = true; s.ev.push("newBest");
  }

  // Sprint mode finish check
  if (s.mode === "sprint" && s.s >= CFG.SPRINT_DIST) {
    s.won = true; s.sprintTime = s.t; s.bolts += u.gateBolts * 2 * u.boltMul; bonus(s, 300); s.ev.push("win"); return;
  }

  // Checkpoints every CFG.CHECKPOINT m.
  if (s.s >= s.nextGate) {
    s.nextGate += CFG.CHECKPOINT; s.bolts += u.gateBolts * u.boltMul; bonus(s, 100); addTurbo(s, 25); s.ev.push("gate");
  }

  // Trail surface features: mud pits, boost strips, timber creek bridges, elevated high-risk skinny planks
  s.inMud = false; s.onBridge = false; s.onSkinny = false; s.inWater = false;
  let deckLift = 0;
  for (const f of tr.feat) {
    const ds = Math.abs(f.s - s.s);
    if (ds > f.d / 2 + 4) continue;
    const du = Math.abs(f.u - s.u);
    if (f.type === "mud") {
      if (!s.air && ds < f.d / 2 && du < f.w / 2) s.inMud = true;
    } else if (f.type === "pad") {
      if (!s.air && !s.used.has(f.id) && ds < f.d / 2 && du < f.w / 2 + .2) {
        s.used.add(f.id); s.boost = Math.max(s.boost, 1.8 + .35 * (u.boostDur - 4));
        addTurbo(s, 22); bonus(s, 30); s.ev.push("pad");
      }
    } else if (f.type === "bridge") {
      if (ds < f.d / 2) {
        if (du <= f.w / 2 + .28) {
          deckLift = Math.max(deckLift, .24 * clamp((f.d / 2 - ds) / 1.2, 0, 1));
          if (!s.air) s.onBridge = true;
        } else if (!s.air) s.inWater = true;
      } else if (!s.cleared.has(f.id) && s.s > f.s + f.d / 2 && s.s - (f.s + f.d / 2) < 3) {
        s.cleared.add(f.id);
        if (du <= f.w / 2 + .55) {
          s.bridges++; bumpCombo(s); bonus(s, 60); addTurbo(s, 16); s.ev.push("bridge");
        }
      }
    } else if (f.type === "skinny") {
      if (ds < f.d / 2 && du <= f.w / 2 + .22) {
        deckLift = Math.max(deckLift, .34 * clamp((f.d / 2 - ds) / 1.4, 0, 1));
        if (!s.air) s.onSkinny = true;
      } else if (!s.cleared.has(f.id) && s.s > f.s + f.d / 2 && s.s - (f.s + f.d / 2) < 3) {
        s.cleared.add(f.id);
        if (du <= f.w / 2 + .45) {
          s.skinnies++; bumpCombo(s); bonus(s, 85); addTurbo(s, 22); s.ev.push("skinny");
        }
      }
    }
  }
  const surfY = gy + deckLift;

  // Obstacles: smooth ramp ride-up + lip boost, archways, rolling rockslides, tank log smash, rounded rocks.
  s.onRamp = false;
  let rampY = surfY;
  for (const o of tr.obs) {
    const ds = Math.abs(o.s - s.s); if (ds > 4.5) continue;
    const ou = o.type === "slider" ? Track.sliderU(o, s.t) : o.u;
    const du = Math.abs(ou - s.u);
    if (o.type === "ramp") {
      if (!s.air && !s.used.has(o.id) && s.s >= o.s - 1.5 && s.s <= o.s + 1.5 && du < o.w / 2 + .2) {
        const frac = clamp((s.s - (o.s - 1.5)) / 3, 0, 1);
        s.onRamp = true; rampY = surfY + frac * o.h;
        if (s.s >= o.s + 1.12 || inp.jb > 0) {
          const perfect = inp.jb > 0 && frac >= .45;
          s.used.add(o.id); s.y = rampY;
          s.vy = slp * s.v + RAMP * u.jumpPop * (perfect ? 1.14 : inp.jb > 0 ? 1.07 : 1);
          inp.jb = 0; s.air = true; s.airT = 0; s._jumpS = s.s; s.onRamp = false; s.wheelie = false;
          if (perfect) { bumpCombo(s); bonus(s, 45); addTurbo(s, 22); s.ev.push("perfectRamp"); }
          else { addTurbo(s, 12); s.ev.push("ramp"); }
        }
      }
    } else if (o.type === "arch") {
      if (s.inv <= 0 && ds < o.d / 2 + .42 && du < o.w / 2 && !s.tuck) {
        // Upright rider hits the low beam unless airborne right over top (unlikely) or tucked low!
        if (s.y - gy < o.h - .15) {
          if (hit(s, "Hit a low tree arch", "Hold S (or swipe down on mobile) to aero-tuck underneath fallen arches!", u)) return;
          s.cleared.add(o.id); break;
        }
      }
      if (!s.cleared.has(o.id) && s.s > o.s + o.d / 2 && s.s - o.s < 3.2 && du < o.w / 2 + .2) {
        s.cleared.add(o.id); s.ducks++; bumpCombo(s); bonus(s, 55); addTurbo(s, 18); s.ev.push("lowPass");
      }
    } else {
      const isRound = o.type === "rock" || o.type === "boulder" || o.type === "slider";
      const rx = o.d / 2 + .44, ru = o.w / 2 + .38;
      const hitXY = isRound ? ((ds / rx) * (ds / rx) + (du / ru) * (du / ru) < 1) : (ds < o.d / 2 + .46 && du < o.w / 2 + .4);
      if (s.inv <= 0 && hitXY && s.y - gy < o.h - .05) {
        if (o.type === "log" && u.logSmash) {
          // Downhill Tank plows cleanly through trail logs!
          s.cleared.add(o.id); s.clears++; s.v = Math.max(8, s.v * .84); bonus(s, 30); addTurbo(s, 10); s.ev.push("smash"); break;
        }
        const why = o.type === "log" ? "Clipped a log" : o.type === "boulder" ? "Smashed a boulder" : o.type === "slider" ? "Hit a rockslide" : "Hit a rock";
        const tip = o.type === "log" ? "Hop logs with Space (or ride the Downhill Tank to smash right through them)." : "Carve around rocks & rolling rockslides, or tap S with Disc Brakes to turn tighter.";
        if (hit(s, why, tip, u)) return;
        s.cleared.add(o.id); break;
      }
      if (!s.cleared.has(o.id) && s.s > o.s + o.d / 2 && s.s - o.s < 3.2) {
        if (s.air && du < o.w / 2 + .55) {
          s.cleared.add(o.id); s.clears++; bumpCombo(s); bonus(s, o.type === "log" ? 40 : 65); addTurbo(s, 18); s.ev.push("clear");
        } else if (!s.air && du < o.w / 2 + 1.15 && s.v > 14) {
          s.cleared.add(o.id); s.nears++;
          s.lastPan = clamp((ou - s.u) / 2.5, -1, 1);
          if (s.v >= 26 && du < o.w / 2 + .9) {
            bumpCombo(s); bonus(s, 50); addTurbo(s, 18); s.ev.push("closeCall");
          } else {
            bonus(s, 25); addTurbo(s, 12); s.ev.push("near");
          }
        }
      }
    }
  }

  // Wheelie / manual balance on ground (disabled when braking or tucking so ducking arches always takes priority)
  if (!s.air && !s.onRamp && !s.inMud && !s.inWater && inp.wheelie && !inp.brake && !inp.tuck && s.v > 9) {
    s.wheelie = true; s.wheelieT += dt; s._whTick += dt;
    s.bonus += 22 * dt * mult(s); addTurbo(s, 6 * dt);
    if (s._whTick >= 1.5) { s._whTick = 0; bumpCombo(s); s.ev.push("wheelie"); }
  } else { s.wheelie = false; s._whTick = 0; }

  if (!s.air) {
    if (inp.jb > 0) {
      s.vy = slp * s.v + JUMP * u.jumpPop * (b ? 1.08 : 1); s.air = true; s.airT = 0; s._jumpS = s.s; inp.jb = 0; s.wheelie = false; s.ev.push("jump");
    } else if (!s.onRamp && s.v > 9 && tr.curve(s.s) * s.v * s.v < -u.grav * 1.05) {
      s.vy = slp * s.v; s.air = true; s.airT = 0; s._jumpS = s.s; s.wheelie = false;
    } else s.y = s.onRamp ? rampY : surfY;
  }

  // Hyper-Flow cinematic trick-apex slow-mo target
  let targetTS = 1;
  if (s.air) {
    const canStart = s.airTrick === 0 && (s.y - surfY) > .55;
    const canChain = s.trickDone && s.airTricks < u.maxAirTricks && (s.y - surfY) > 1.25;
    if (inp.trick && (canStart || canChain)) {
      const modeT = inp.trick === 2 || (inp.trick === 1 && inp.brake) ? "flip"
        : inp.trick === 3 || (inp.trick === 1 && Math.abs(steerIn) > .25) ? "table" : "whip";
      s.airTrick = 1; s.trickType = modeT; s.trickT = 0; s.trickDone = false; inp.trick = 0; s.ev.push("trickStart");
    } else if (inp.trick) inp.trick = 0;

    if (s.airTrick > 0 && !s.trickDone) {
      const baseRate = s.trickType === "flip" ? 2.05 : s.trickType === "table" ? 3.0 : 2.5;
      s.trickT += dt * baseRate * u.trickSpd;
      if (s.trickT >= 1) {
        s.trickT = 1; s.trickDone = true; s.airTricks++; s.airTrickList.push(s.trickType);
        s.ev.push("trickReady");
      }
      if (s.flow && Math.abs(s.vy) < 4.8 && (s.y - surfY) > 1.3) targetTS = .62;
    }
    s.vy -= u.grav * dt; s.y += s.vy * dt; s.airT += dt;
    if (s.airT > s.maxAir) s.maxAir = s.airT;

    if (s.y <= surfY) {
      const jumpSpan = Math.max(0, s.s - s._jumpS);
      if (jumpSpan > s.maxJumpDist) s.maxJumpDist = jumpSpan;
      const groundVy = slp < 0 ? slp * s.v : Math.min(slp, .025) * Math.min(s.v, 28);
      const imp = Math.max(0, -(s.vy - groundVy));
      const bailed = s.airTrick > 0 && !s.trickDone;
      const landedList = s.airTrickList.slice();
      s.air = false; s.y = surfY; s.vy = 0; s.airTrick = 0; s.trickType = ""; s.trickT = 0; s.trickDone = false; s.airTricks = 0; s.airTrickList.length = 0;

      if (bailed && s.inv <= 0) {
        if (hit(s, "Bailed a trick", "Finish your mid-air trick before touching down, or upgrade Stunt Pedals / Dirt Jumper for faster spins.", u)) return;
      } else if (imp > u.tol && s.inv <= 0) {
        if (hit(s, "Bad landing", "That drop was too hard. Upgrade the Fork or switch to the Downhill Tank.", u)) return;
      } else if (imp > u.clean) {
        s.v *= .9 + .02 * u.fork; s.combo = 0; s.flow = false; s.landDip = clamp(imp / 14, .35, 1);
        if (landedList.length) {
          let totalPts = 0;
          for (const ft of landedList) {
            s.tricks++; if (ft === "flip") s.flips++;
            totalPts += ft === "flip" ? 65 : ft === "table" ? 38 : 45;
          }
          const chainMul = landedList.length >= 3 ? 2.1 : landedList.length >= 2 ? 1.5 : 1;
          bonus(s, Math.round(totalPts * chainMul * u.trickPts)); addTurbo(s, 12 * landedList.length);
          const lastT = landedList[landedList.length - 1];
          s.ev.push(landedList.length >= 3 ? "tripleTrick" : landedList.length >= 2 ? "doubleTrick" : lastT === "flip" ? "flip" : lastT === "table" ? "table" : "trick");
        }
      } else {
        if (landedList.length) {
          let totalPts = 0, totalTurb = 0;
          for (const ft of landedList) {
            s.tricks++; if (ft === "flip") s.flips++;
            bumpCombo(s);
            totalPts += ft === "flip" ? 130 : ft === "table" ? 75 : 90;
            totalTurb += ft === "flip" ? 30 : ft === "table" ? 18 : 22;
          }
          const chainMul = landedList.length >= 3 ? 2.3 : landedList.length >= 2 ? 1.6 : 1;
          bonus(s, Math.round(totalPts * chainMul * u.trickPts)); addTurbo(s, totalTurb);
          const lastT = landedList[landedList.length - 1];
          s.ev.push(landedList.length >= 3 ? "tripleTrick" : landedList.length >= 2 ? "doubleTrick" : lastT === "flip" ? "flip" : lastT === "table" ? "table" : "trick");
        }
        if (s.airT > .35) {
          bumpCombo(s); s.clean++; bonus(s, 50 + Math.floor(s.airT * 40)); addTurbo(s, 14); s.ev.push("clean");
        }
        s.landDip = clamp(imp / 14, .2, .8);
      }
      if (s.airT > .14 || imp > 3) s.ev.push("land");
    }
  }
  s.timeScale += (targetTS - s.timeScale) * Math.min(1, dt * 10);

  const flowMag = s.flow ? 1.5 : 0;
  for (const p of tr.pick) {
    if (Math.abs(p.s - s.s) > 6.5 || s.picked.has(p.id)) continue;
    const d = Math.hypot(p.s - s.s, p.u - s.u, s.y - gy + .8 - p.y);
    const pullR = u.magPull > 0 ? u.magPull + flowMag : flowMag > 0 ? u.mag + flowMag : 0;
    if (pullR > 0 && d < pullR && d >= u.mag && p.k !== "shield") {
      const pull = Math.min(1, dt * (7 + u.mag * 2));
      p.s = lerp(p.s, s.s, pull); p.u = lerp(p.u, s.u, pull); p.y = lerp(p.y, s.y - gy + .8, pull);
    }
    if (d < (p.k === "boost" || p.k === "shield" ? u.mag + .45 : u.mag)) {
      s.picked.add(p.id);
      if (p.k === "boost") {
        s.boost = Math.max(s.boost, u.boostDur); addTurbo(s, 30); s.ev.push("boost");
      } else if (p.k === "shield") {
        s.shields++;
        if (!u.noHelmet && s.hel < Math.max(1, u.helMax)) { s.hel++; addTurbo(s, 20); s.ev.push("shield"); }
        else { s.bolts += 5 * u.boltMul; bonus(s, 60); addTurbo(s, 25); s.ev.push("gold"); }
      } else {
        const base = p.k === "gold" ? 5 : 1;
        const dbl = u.dblBolt > 0 && (((s.seq * 2654435761) >>> 0) / 4294967296 < u.dblBolt);
        const v = (dbl ? base * 2 : base) * u.boltMul;
        s.bolts += v; if (p.k === "gold") { s.golds++; addTurbo(s, 20); } else addTurbo(s, 3);
        bonus(s, 10 * v); s.ev.push(p.k); if (dbl) s.ev.push("dbl");
      }
    }
  }
  if (s.picked.size > 240) s.picked = new Set(tr.pick.filter(p => s.picked.has(p.id)).map(p => p.id));
  if (s.used.size > 60) s.used = new Set([...tr.obs, ...tr.feat].filter(o => s.used.has(o.id)).map(o => o.id));
  if (s.cleared.size > 60) s.cleared = new Set([...tr.obs, ...tr.feat].filter(o => s.cleared.has(o.id)).map(o => o.id));
}
