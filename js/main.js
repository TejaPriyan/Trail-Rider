// Entry point: boots Three.js, owns game state machine (menu, play, pause, photo, over), FPS guard, PWA & single loop.
import { CFG, CLASSES, UPS, SKINS, GOALS, dailyMissions, upgradeCost } from "./config.js";
import { load, store, defaults, encodeGhost, decodeGhost } from "./save.js";
import { hashStr } from "./util.js";
import { Track } from "./track.js";
import { derive, newSim, step, score, dist, mult } from "./physics.js";
import { World, mixBio } from "./world.js";
import { makeBike } from "./bike.js";
import { Dust, SkidTrail, WheelRibbon } from "./effects.js";
import { createInput } from "./input.js";
import { UI } from "./ui.js";
import { tone, chord, whoosh, unlockAudio, setSound, setMusic, setVolume, updateAmbient } from "./audio.js";

const $ = id => document.getElementById(id);
const save = load();
const d0 = new Date(), TODAY = `${d0.getFullYear()}-${String(d0.getMonth() + 1).padStart(2, "0")}-${String(d0.getDate()).padStart(2, "0")}`;
const mq = window.matchMedia ? matchMedia("(prefers-reduced-motion: reduce)") : { matches: false };
const coarseMq = window.matchMedia ? matchMedia("(pointer: coarse)") : { matches: false };
const isCoarse = () => coarseMq.matches || (navigator.maxTouchPoints > 0 && window.innerWidth <= 900);
const isAutoPedal = () => save.set.autoPedal === null ? isCoarse() : !!save.set.autoPedal;
const reduced = () => save.set.reduce || mq.matches;
const CAMS = ["chase", "action", "helmet"];

let mode = "menu", runMode = "endless", track, sim, u, world, bike, dust, skids, ribbon;
let acc = 0, last = 0, shake = 0, dustT = 0, skidT = 0, challengeGhost = null, fpsFrames = 0, fpsTime = 0, fpsLowStrikes = 0;
const skinColor = () => (SKINS.find(k => k.id === save.skin && k.ok(save)) || SKINS[0]).c;
const applyReduce = () => document.documentElement.toggleAttribute("data-reduce", reduced());

/* ---- input, panels and menu actions ---- */
const home = () => ui.show(mode === "menu" ? "menu" : mode === "pause" ? "pause" : "over");
function onEsc(e) {
  if (mode === "photo") { e.preventDefault(); setPhotoMode(false); return; }
  if (!$("ov").hidden && (ui.cur === "garage" || ui.cur === "settings")) { e.preventDefault(); home(); }
  else if (mode === "play") pause(); else if (mode === "pause") resume();
}
function cycleCam() {
  const i = (CAMS.indexOf(save.set.cam) + 1) % CAMS.length;
  save.set.cam = CAMS[i]; store(save);
  if (world) world.camMode = save.set.cam;
  if (bike) bike.setFirstPerson(save.set.cam === "helmet" && !world?.orbit);
  ui.updateCamLabel();
  if (mode === "play") ui.toast(`Camera: ${save.set.cam === "helmet" ? "Helmet POV" : save.set.cam === "action" ? "Action" : "Chase"}`);
}
function toggleFullscreen() {
  const st = $("stage");
  try {
    if (!document.fullscreenElement) st.requestFullscreen?.();
    else document.exitFullscreen?.();
  } catch (e) {}
}
function copyText(txt, okMsg, fbMsg) {
  if (navigator.clipboard?.writeText) navigator.clipboard.writeText(txt).then(() => ui.toast(okMsg), () => ui.toast(fbMsg));
  else ui.toast(fbMsg);
}
function copySeedLink() {
  if (!track) return;
  const u0 = new URL(location.href); u0.searchParams.set("seed", String(track.seed));
  copyText(u0.toString(), `Copied seed #${track.seed} link!`, `Trail seed: #${track.seed}`);
}
function copyGhostCode() {
  const code = encodeGhost(save.ghostSeed || track?.seed || 1, save.ghost);
  if (!code) { ui.toast("Complete a run first to generate a Ghost code!"); return; }
  copyText(code, "Copied Ghost Challenge code! Send it to a friend.", "Ghost code ready in clipboard.");
}
function loadGhostCode(str) {
  const dec = decodeGhost(str);
  if (!dec) { ui.toast("Invalid Ghost code (must start with TRG1:)."); return; }
  challengeGhost = dec;
  ui.toast(`Friend Ghost loaded! Starting seed #${dec.seed}...`);
  startRun("endless", String(dec.seed), dec.ghost);
}
function setPhotoMode(on) {
  if (on && mode === "pause") {
    mode = "photo"; world.orbit = true; world.orbitDrag = false;
    bike.setFirstPerson(false); ui.setPhotoMode(true);
  } else if (!on && mode === "photo") {
    mode = "pause"; world.orbit = false;
    ui.setPhotoMode(false); ui.show("pause");
  }
}
function takeSnapshot() {
  if (!world || !sim) return;
  try {
    const url = world.capturePng(sim, reduced());
    const a = document.createElement("a");
    a.href = url; a.download = `trail-rider-${dist(sim)}m.png`; a.click();
    ui.toast("Saved Photo Mode snapshot!");
  } catch (e) { ui.toast("Could not save PNG in this browser."); }
}

const inp = createInput({
  playing: () => mode === "play" && $("ov").hidden,
  canTrick: () => {
    if (!sim || !sim.air || sim.airT <= .1) return false;
    const alt = sim.y - track.surfaceY(sim.s, sim.u);
    const maxChain = sim._u?.maxAirTricks || 2;
    return (sim.airTrick === 0 && alt > .55) || (sim.trickDone && sim.airTricks < maxChain && alt > 1.25);
  },
  onThumb: (on, ox, oy, dx, dy) => ui.showThumb(on, ox, oy, dx, dy),
  onEsc, onCam: cycleCam, onFull: toggleFullscreen,
  onRestart: () => {
    if (mode === "play" || mode === "pause" || mode === "over") {
      startRun(runMode, runMode === "daily" ? undefined : String(challengeGhost?.seed || track?.seed || ""), challengeGhost?.ghost);
    }
  },
  onQuickAgain: () => {
    if (mode === "over" && ui.cur === "over") {
      startRun(runMode, challengeGhost ? String(challengeGhost.seed) : undefined, challengeGhost?.ghost);
      return true;
    }
    return false;
  },
  onHide: () => { if (mode === "play") pause(); },
});
inp.bind($("pl"), "left"); inp.bind($("pr"), "right"); inp.bind($("pb"), "brake");
inp.bind($("pp"), "pedal"); inp.bind($("pj"), "jump"); inp.bind($("pbo"), "boost");
inp.bind($("mboost"), "boost"); inp.bind($("mwheel"), "wheelie");
inp.bindZones($("zsteer"), $("zact"));

function pause() { if (mode !== "play" || sim.dead || sim.won) return; mode = "pause"; inp.clear(); updateAmbient(0, false); ui.show("pause"); }
function resume() { if (mode !== "pause") return; unlockAudio(); mode = "play"; inp.clear(); acc = 0; last = performance.now(); ui.hide(isCoarse()); }
function buy(up, fromResults = false) {
  const lv = save.up[up.id], cost = upgradeCost(up, lv);
  if (lv >= (up.max || CFG.MAXLV) || save.bolts < cost) return;
  save.bolts -= cost; save.up[up.id] = lv + 1; store(save);
  if (bike) bike.setUpgrades(save.up);
  chord([520, 660, 880], .12, "triangle", .06, .04); inp.haptic(18, .25, .15);
  ui.toast(`${up.name} Lv ${lv + 1}: ${up.fx(lv + 1)}`);
  if (!fromResults) { ui.garage(); ui.focusUpgrade(UPS.indexOf(up)); }
}
function pickClass(c) {
  if (!c.ok(save)) {
    if (save.bolts < c.cost) return;
    save.bolts -= c.cost; save.unlockedClasses[c.id] = true;
    chord([440, 554, 659, 880], .14, "triangle", .07, .04);
    ui.toast(`Unlocked ${c.name}!`);
  } else {
    tone(660, .1, "triangle", .05, 880);
    ui.toast(`Equipped ${c.name}`);
  }
  save.bikeClass = c.id; store(save);
  if (bike) bike.setClass(c.id);
  ui.garage();
}

const ui = new UI(save, {
  home, resume, pause, buy, pickClass, cycleCam, fullscreen: toggleFullscreen,
  copySeed: copySeedLink, copyGhost: copyGhostCode, loadGhost: loadGhostCode,
  photoMode: setPhotoMode, snapshot: takeSnapshot, isAutoPedal, menu: toMenu,
  isZen: () => runMode === "zen",
  zenFinish: () => { if (mode === "pause" && runMode === "zen") finish(); },
  mutator: m => { save.mutator = m; store(save); },
  calibrateGyro: () => {
    inp.enableGyro().then(ok => {
      inp.calibrateGyro();
      ui.toast(ok ? "Gyroscope calibrated to current angle!" : "Gyroscope not available on this device.");
    });
  },
  onPanel: name => {
    if (world) world.orbit = name === "garage";
    if (bike) bike.setFirstPerson(name === "play" && save.set.cam === "helmet");
  },
  start: (m, customSeed) => { challengeGhost = null; startRun(m, customSeed); },
  again: () => startRun(runMode, challengeGhost ? String(challengeGhost.seed) : undefined, challengeGhost?.ghost),
  replay: () => startRun(runMode, track ? String(track.seed) : undefined, challengeGhost?.ghost),
  restart: () => startRun(runMode, runMode === "daily" ? undefined : String(track.seed), challengeGhost?.ghost),
  seedInfo: () => `${runMode.toUpperCase()} · Seed #${track?.seed || 0} · ${dist(sim)} m`,
  skin: id => { const k = SKINS.find(x => x.id === id); if (k && k.ok(save)) { save.skin = id; store(save); if (bike) bike.setColor(skinColor()); } },
  setting: (k, v) => {
    save.set[k] = v; store(save);
    if (k === "sound") setSound(v);
    if (k === "music") setMusic(v);
    if (k === "volume") setVolume(v);
    if (k === "haptics") inp.setHaptics(v);
    if (k === "touchMode") {
      inp.setTouchMode(v);
      if (v === "gyro") inp.enableGyro().then(ok => { if (!ok) ui.toast("Allow motion sensors on mobile to use Gyro Tilt."); });
      ui.applyTouchPrefs(isCoarse());
    }
    if (k === "leftHand") ui.applyTouchPrefs(isCoarse());
    if (k === "reduce") applyReduce();
    if (k === "quality" && world) {
      const gd = challengeGhost?.ghost || (runMode === "endless" || runMode === "sprint" ? save.ghost : []);
      const gSame = (challengeGhost ? challengeGhost.seed : save.ghostSeed) === track.seed;
      world.setTrack(track, v, save.best, save.set.cam, gd, gSame);
    }
    if (k === "cam") {
      if (world) world.camMode = v;
      if (bike) bike.setFirstPerson(mode === "play" && v === "helmet");
      ui.updateCamLabel();
    }
  },
  reset: () => {
    challengeGhost = null;
    const s = save.set, d = defaults();
    for (const k in save) delete save[k];
    Object.assign(save, d, { set: s }); store(save);
    if (bike) { bike.setColor(skinColor()); bike.setUpgrades(save.up); bike.setClass(save.bikeClass); }
    if (world) { world.bestDist = 0; world.ghostData = []; }
  },
});
ui.today = TODAY;

/* ---- run lifecycle ---- */
function parseSeed(raw) {
  if (!raw) return 0;
  return /^\d+$/.test(raw) ? (+raw || 1) : hashStr(raw);
}
function newRun(seed, rMode, customGhost) {
  runMode = rMode || "endless";
  track = new Track(seed); track.ensure(CFG.VIEW + 80);
  const mut = rMode === "daily" ? "none" : (save.mutator || "none");
  u = derive(save.up, save.bikeClass, mut);
  sim = newSim(track, save.up, runMode, save.best, save.bikeClass, mut);
  world.orbit = false;
  const gd = customGhost || (rMode === "endless" || rMode === "sprint" ? save.ghost : []);
  const gSeed = customGhost ? (challengeGhost?.seed || seed) : save.ghostSeed;
  world.setTrack(track, save.set.quality, save.best, save.set.cam, gd, gSeed === seed);
  bike.setColor(skinColor()); bike.setUpgrades(save.up); bike.setClass(save.bikeClass);
  bike.setFirstPerson(save.set.cam === "helmet");
  dust.clear(); skids.clear(); ribbon.clear(); ui.clearPops(); shake = 0;
}
function startRun(rMode = "endless", customSeed, customGhost) {
  if (!world) return;
  unlockAudio();
  const m = /[?&]seed=([^&]+)/.exec(location.search);
  const seed = rMode === "daily" ? hashStr(TODAY)
    : parseSeed(customSeed) || (m ? parseSeed(decodeURIComponent(m[1])) : (Math.random() * 2147483646 | 0) + 1);
  newRun(seed, rMode, customGhost); inp.clear(); mode = "play"; acc = 0; last = performance.now();
  ui.applyTouchPrefs(isCoarse()); ui.hide(isCoarse());
}
function toMenu() {
  mode = "menu"; updateAmbient(0, false); challengeGhost = null;
  newRun((Math.random() * 2147483646 | 0) + 1, "endless");
  bike.setFirstPerson(false); ui.show("menu");
}
function finish() {
  if (mode === "over") return;
  mode = "over"; updateAmbient(0, false);
  const r = {
    dist: dist(sim), bolts: sim.bolts, clean: sim.clean, golds: sim.golds,
    tricks: sim.tricks, flips: sim.flips, clears: sim.clears, nears: sim.nears,
    bridges: sim.bridges, skinnies: sim.skinnies, ducks: sim.ducks, overtakes: sim.overtakes,
    turbos: sim.turbos, brakes: sim.brakes, maxV: sim.maxV, maxCombo: sim.maxCombo, wheelieT: sim.wheelieT,
  };
  const sc = score(sim), fresh = [], freshMissions = []; let bank = sim.bolts;
  const st = save.stats;
  st.runs++; st.dist += r.dist; st.bolts += r.bolts; st.clean += r.clean;
  st.tricks += r.tricks; st.clears += r.clears; st.flips += r.flips; st.nears += r.nears;
  st.overtakes += r.overtakes; st.ducks += r.ducks;
  GOALS.forEach(g => { if (!save.goals[g.id] && g.ok(r)) { save.goals[g.id] = true; fresh.push(g.name); bank += CFG.GOAL_BONUS; } });

  if (save.missions.date !== TODAY) { save.missions.date = TODAY; save.missions.done = {}; }
  dailyMissions(TODAY).forEach(ms => {
    if (!save.missions.done[ms.id] && ms.ok(r)) { save.missions.done[ms.id] = true; freshMissions.push(ms.name); bank += CFG.MISSION_BONUS; }
  });
  if (fresh.length || freshMissions.length || sim.won) chord([523, 659, 784, 1046], .18, "triangle", .07, .055);

  save.bolts += bank;
  if (r.dist > save.best) {
    save.best = r.dist;
    if (sim.ghost.length >= 4) { save.ghost = sim.ghost.slice(0, 260); save.ghostSeed = track.seed; }
  }
  if (sc > save.bestScore) save.bestScore = sc;
  let newSprint = false;
  if (sim.won && sim.sprintTime > 0 && (save.bestSprint === 0 || sim.sprintTime < save.bestSprint)) {
    save.bestSprint = Math.round(sim.sprintTime * 100) / 100; newSprint = true;
  }
  if (sim.daily) { if (save.daily.date !== TODAY) { save.daily.date = TODAY; save.daily.best = 0; } if (sc > save.daily.best) save.daily.best = sc; }

  mixBio(Math.max(0, sim.s), world.bio);
  const biome = world.bio.name || "Pine Forest";
  save.runs = [...(save.runs || []), { dist: r.dist, score: sc, mode: runMode, biome, date: TODAY }]
    .sort((a, b) => b.score - a.score).slice(0, 5);

  store(save);
  ui.results({
    won: sim.won, sprintTime: sim.sprintTime, bestSprint: save.bestSprint, newSprint,
    why: sim.why, tip: sim.tip, dist: r.dist, score: sc, bank, total: save.bolts, best: save.best,
    run: r.bolts, fresh, freshMissions, tricks: r.tricks, clears: r.clears, overtakes: r.overtakes,
    maxV: sim.maxV, maxJumpDist: sim.maxJumpDist, seed: track.seed, mode: runMode, mutator: u.mut, biome,
  });
}

/* ---- effects driven by simulation events ---- */
function burst(c, n, spd = 5) { dust.emit(track.center(sim.s) + sim.u, sim.y + .6, -sim.s, reduced() ? Math.ceil(n / 3) : n, c, spd); }
function flash(t) { if (!reduced()) ui.flash(t); }
const EV = {
  jump: () => { tone(300, .12, "square", .04, 600); inp.haptic(12, .2, .1); },
  ramp: () => { tone(440, .18, "triangle", .07, 920); burst([.95, .75, .45], 8, 4.5); inp.haptic(22, .35, .25); },
  perfectRamp: () => { chord([520, 740, 1040], .14, "triangle", .07, .03); ui.pop("PERFECT LAUNCH! +45", "hot"); flash("gold"); burst([1, .82, .25], 14, 6); inp.haptic([18, 25, 22], .5, .4); },
  land: () => { tone(170, .09, "sine", .05); burst([.82, .74, .58], 6, 3.5); inp.haptic(14, .25, .2); },
  clean: () => { tone(520, .12, "triangle", .07, 820); ui.pop(`Clean landing! x${mult(sim).toFixed(2)}`, "gold"); },
  trickStart: () => tone(420, .12, "triangle", .05, 760),
  trickReady: () => { tone(840, .09, "sine", .05, 1180); burst([.4, .95, .9], 8, 4); inp.haptic(15, .3, .1); },
  trick: () => { chord([587, 740, 880], .13, "triangle", .06, .04); ui.pop(`TAILWHIP! x${mult(sim).toFixed(2)}`, "cyan"); },
  flip: () => { chord([523, 659, 784, 1046], .15, "triangle", .07, .035); ui.pop(`BACKFLIP!! x${mult(sim).toFixed(2)}`, "hot"); flash("gold"); shake = Math.max(shake, .25); },
  table: () => { chord([622, 784, 932], .12, "triangle", .06, .035); ui.pop(`TABLETOP! x${mult(sim).toFixed(2)}`, "cyan"); },
  doubleTrick: () => { chord([523, 659, 784, 1046, 1318], .16, "triangle", .08, .03); ui.pop(`DOUBLE TRICK!! x${mult(sim).toFixed(2)}`, "hot"); flash("gold"); shake = Math.max(shake, .32); burst([1, .85, .3], 18, 6); },
  tripleTrick: () => { chord([523, 659, 784, 1046, 1318, 1568], .18, "triangle", .08, .028); ui.pop(`TRIPLE TRICK!!! x${mult(sim).toFixed(2)}`, "hot"); flash("cyan"); shake = Math.max(shake, .4); burst([.3, 1, .95], 24, 7); },
  wheelie: () => { tone(680, .1, "triangle", .045, 920); ui.pop(`WHEELIE! x${mult(sim).toFixed(2)}`, "gold"); },
  clear: () => { tone(640, .14, "triangle", .06, 980); ui.pop(`Obstacle hop! x${mult(sim).toFixed(2)}`, "gold"); },
  smash: () => { tone(180, .16, "sawtooth", .07, 90); ui.pop("LOG SMASH! +30", "hot"); shake = Math.max(shake, .28); burst([.62, .42, .22], 14, 6); inp.haptic(28, .5, .45); },
  lowPass: () => { chord([620, 920], .12, "triangle", .06, .03); ui.pop(`LOW PASS! +55`, "cyan"); flash("cyan"); whoosh(0, .85); },
  near: () => { tone(520, .08, "sine", .04, 700); ui.pop("Near miss! +25", "cyan"); whoosh(sim.lastPan, .7); },
  closeCall: () => { chord([660, 990], .12, "triangle", .06, .03); ui.pop(`CLOSE CALL!! +50`, "cyan"); flash("cyan"); whoosh(sim.lastPan, 1.15); shake = Math.max(shake, .2); inp.haptic(16, .35, .2); },
  overtake: () => { chord([523, 784, 1046], .14, "triangle", .07, .035); ui.pop(`OVERTAKE! +80`, "hot"); flash("cyan"); whoosh(sim.lastPan, 1.25); inp.haptic(20, .4, .25); },
  bridge: () => { chord([520, 660, 780], .12, "triangle", .05, .04); ui.pop("Bridge clear! +60", "gold"); },
  skinny: () => { chord([587, 784, 1046], .14, "triangle", .07, .035); ui.pop("SKINNY LINE! +85", "gold"); flash("gold"); },
  pad: () => { tone(460, .18, "sawtooth", .045, 980); ui.pop("SPEED PAD!", "hot"); flash("gold"); burst([1, .75, .2], 12, 6); inp.haptic(24, .45, .3); },
  bolt: () => { tone(760, .09, "triangle", .05, 1020); inp.haptic(8, .12, .05); },
  dbl: () => ui.pop("2x BOLT!", "gold"),
  gold: () => { chord([880, 1175], .12, "triangle", .06, .05); burst([1, .82, .2], 14); inp.haptic(16, .3, .15); },
  boost: () => { tone(380, .24, "sawtooth", .05, 920); ui.pop("BOOST!", "hot"); flash("gold"); burst([1, .55, .2], 10, 6); inp.haptic(30, .5, .4); },
  turbo: () => { chord([400, 600, 900], .14, "sawtooth", .045, .03); ui.pop("TURBO IGNITED!", "hot"); flash("gold"); shake = Math.max(shake, .38); burst([1, .65, .15], 16, 6.5); inp.haptic([25, 20, 35], .65, .55); },
  flow: () => { chord([440, 587, 880, 1175], .18, "triangle", .075, .04); ui.pop("HYPER-FLOW IGNITED!", "cyan"); flash("cyan"); inp.haptic([20, 20, 30], .5, .35); },
  shield: () => { chord([520, 780, 1040], .14, "sine", .06, .04); ui.pop("Helmet Shield +1!", "cyan"); flash("cyan"); burst([.2, .9, .85], 12); },
  gate: () => { chord([440, 554, 659, 880], .15, "triangle", .06, .05); ui.pop(`${sim.nextGate - CFG.CHECKPOINT}m GATE! +${u.gateBolts * u.boltMul} bolts`, "gold"); flash("gold"); burst([1, .85, .25], 16, 6); },
  newBest: () => { chord([587, 740, 880, 1175], .18, "triangle", .07, .05); ui.pop("NEW PERSONAL BEST!", "hot"); flash("gold"); burst([1, .88, .3], 18, 6); },
  helmet: () => { ui.pop("Helmet saved you!", "cyan"); flash("cyan"); shake = .7; tone(220, .2, "square", .06, 330); burst([1, .8, .2], 12); inp.haptic([40, 30, 40], .8, .7); },
  stumble: () => { ui.pop("Stumbled (Zen)", "gold"); flash("red"); shake = .45; tone(200, .18, "triangle", .05, 120); burst([.85, .7, .5], 10); inp.haptic(35, .5, .4); },
  win: () => { chord([523, 659, 784, 1046, 1318], .22, "triangle", .08, .06); ui.pop("SPRINT FINISH!", "hot"); flash("gold"); burst([1, .9, .3], 24, 7); },
  crash: () => { shake = 1; flash("red"); tone(140, .45, "sawtooth", .09, 40); burst([.9, .3, .2], 24, 6); inp.haptic([60, 40, 80], .95, .95); },
};

/* ---- main loop: fixed-step physics, Flow slow-mo, FPS guard, true pause/photo freeze ---- */
function frame(ts) {
  requestAnimationFrame(frame);
  inp.pollGamepad();
  const rawDt = Math.min(.1, (ts - last) / 1000 || 0); last = ts;
  const frozen = mode === "pause" || mode === "photo";
  const timeMul = (mode === "play" && save.set.slowMo && !reduced()) ? (sim?.timeScale || 1) : 1;
  const dt = frozen ? 0 : rawDt * timeMul;

  // Auto-scaling FPS guard: smoothly lowers quality tier only if sustained FPS < 46 on High
  if (mode === "play" && save.set.quality === "high" && world.dynTier !== "low") {
    fpsFrames++; fpsTime += rawDt;
    if (fpsTime >= 1.5) {
      const fps = fpsFrames / fpsTime;
      fpsFrames = 0; fpsTime = 0;
      if (fps < 46) {
        fpsLowStrikes++;
        if (fpsLowStrikes >= 2) {
          fpsLowStrikes = 0;
          const next = world.dynTier === "high" ? "med" : "low";
          world.setDynamicQuality(next);
          ui.toast(next === "med" ? "Auto-tuned shadows for smoother FPS" : "Auto-tuned graphics for smoother FPS");
        }
      } else fpsLowStrikes = 0;
    }
  }

  if (mode === "play") {
    const autoPed = isAutoPedal() && !inp.brake && !inp.tuck;
    const savedPedal = inp.pedal;
    if (autoPed) inp.pedal = 1;

    acc += dt; let n = 0;
    while (acc >= CFG.STEP && n < 14 && mode === "play") {
      step(sim, inp, CFG.STEP, track, u);
      for (const e of sim.ev) if (EV[e]) EV[e](); sim.ev.length = 0; acc -= CFG.STEP; n++;
    }
    if (n >= 14) acc = 0;
    inp.pedal = savedPedal;

    if (sim.dead > .9 || sim.won) finish();
    track.prune(sim.s);

    const rx = track.center(sim.s - .9) + sim.u, rz = -(sim.s - .9);
    const ry = track.surfaceY(sim.s - .9, sim.u) + (sim.onSkinny ? .34 : sim.onBridge ? .24 : 0);
    const skidding = !sim.air && !sim.dead && (inp.brake > 0 || Math.abs(sim.uv) > 3.5 || sim.inMud);
    if (skidding && (skidT -= dt) <= 0) {
      skidT = .035;
      const dx = (track.center(sim.s + 1) - track.center(sim.s - 1)) / 2 + sim.uv / Math.max(sim.v, 6) * .5;
      skids.stamp(rx, ry, rz, Math.atan2(-dx, 1), track.slope(sim.s), sim.inMud ? 1.4 : 1);
    }
    if (!sim.dead && (dustT -= dt) <= 0) {
      if (sim.inWater) {
        dustT = .025; dust.emit(rx, sim.y + .15, rz, reduced() ? 1 : 3, [.35, .8, 1], 4.5, .5);
      } else if (sim.inMud) {
        dustT = .03; dust.emit(rx, sim.y + .12, rz, reduced() ? 1 : 2, [.38, .24, .14], 3.5, .55);
      } else if (sim.boost > 0) {
        dustT = .028; dust.emit(rx, sim.y + .2, rz, reduced() ? 1 : 2, [1, .6, .18], 3.8, .45);
      } else if (!sim.air && (sim.v > 10 || Math.abs(sim.uv) > 3 || inp.brake)) {
        dustT = Math.abs(sim.uv) > 3.5 || inp.brake ? .025 : .055;
        dust.emit(rx, sim.y + .1, rz, 1, [.85, .77, .6], 2.2, .55);
      }
    }
    // Glowing WheelRibbon trail during Turbo or HYPER-FLOW state
    ribbon.push(rx, sim.y + .28, rz, !reduced() && !sim.dead && (sim.boost > 0 || sim.flow), sim.flow ? [.18, .96, .9] : [1, .58, .15]);

    updateAmbient(dt, !sim.dead && !sim.won, {
      v: sim.v, air: sim.air, pedal: savedPedal > 0 || autoPed, skid: skidding,
      bridge: sim.onBridge || sim.onSkinny, boost: sim.boost > 0, flow: sim.flow, drafting: sim.drafting,
    });
  }

  shake = Math.max(0, shake - dt * 2.2);
  if (!frozen) {
    dust.update(dt);
    mixBio(Math.max(0, sim.s), world.bio);
    const pedVis = mode === "play" && (inp.pedal > 0 || (isAutoPedal() && !inp.brake));
    bike.update(sim, track, dt, pedVis, world.bio.dark);
  }
  // In Photo Mode, allow orbit camera smoothing while world stays frozen in action!
  world.render(sim, mode === "photo" ? rawDt : dt, frozen || reduced() ? 0 : shake * .5, reduced(), frozen);
  const alt = Math.max(0, sim.y - track.surfaceY(sim.s, sim.u));
  ui.hud(sim, dt, world.bio.name, reduced(), alt, track);
}
function resize() {
  const c = $("gl"); world.resize(c.clientWidth || 960, c.clientHeight || 540);
  ui.applyTouchPrefs(isCoarse());
  if (mode === "play" && $("ov").hidden) $("tzones").hidden = !(isCoarse() && save.set.touchMode !== "pads");
}

/* ---- boot ---- */
try {
  const w = new World($("gl")), b = makeBike(); w.scene.add(b.group);
  dust = new Dust(w.scene); skids = new SkidTrail(w.scene); ribbon = new WheelRibbon(w.scene);
  bike = b; world = w;
} catch (e) {
  console.error("Trail Rider 3D could not start:", e);
  ui.fatal("This game needs WebGL, which is not available in this browser. Try another browser or turn on hardware acceleration.");
}
if (world) {
  setSound(save.set.sound); setMusic(save.set.music); setVolume(save.set.volume);
  inp.setHaptics(save.set.haptics); inp.setTouchMode(save.set.touchMode); applyReduce();
  inp.bindOrbit($("gl"), () => !!world?.orbit, (dx, dy, drag) => { world.orbitDrag = drag; if (dx || dy) world.dragOrbit(dx, dy); }, dz => world.zoomOrbit(dz));
  newRun((Math.random() * 2147483646 | 0) + 1, "endless");
  bike.setFirstPerson(false); resize();
  new ResizeObserver(resize).observe($("stage")); addEventListener("resize", resize);
  document.addEventListener("fullscreenchange", resize);
  $("gl").addEventListener("webglcontextlost", e => { e.preventDefault(); pause(); ui.toast("Graphics context lost. Reload the page if the scene stays blank."); });
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("./sw.js").catch(() => {});
  ui.show("menu"); requestAnimationFrame(frame);
}
