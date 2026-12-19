// DOM side: Glassmorphic SVG telemetry HUD, 65 m hazard/rival radar, trick gauge, Photo Mode, Garage bike classes & Ghost codes.
import { CFG, MODES, CLASSES, MUTATORS, UPS, SKINS, GOALS, dailyMissions, upgradeCost } from "./config.js";
import { mult, score, dist, derive } from "./physics.js";
import { Track } from "./track.js";
const $ = id => document.getElementById(id);
const CAM_LABEL = { chase: "Chase", action: "Action", helmet: "Helmet POV" };
const TRICK_LABEL = { whip: "TAILWHIP", flip: "BACKFLIP", table: "TABLETOP" };
const fmtTime = s => { const m = Math.floor(s / 60), r = (s - m * 60).toFixed(2).padStart(5, "0"); return `${m}:${r}`; };
const ARC_LEN = 126; // SVG semi-arc dasharray length

export class UI {
  constructor(save, cb) {
    this.save = save; this.cb = cb; this.cur = "menu"; this.cache = {}; this.P = {}; this.today = ""; this.toastT = 0; this.flashT = 0;
    this.radarDots = [];
    ["menu", "pause", "over", "garage", "settings"].forEach(n => { this.P[n] = document.querySelector(`[data-p="${n}"]`); });
    document.querySelectorAll("[data-go]").forEach(b => b.addEventListener("click", () => this.show(b.dataset.go)));
    document.querySelectorAll("[data-back]").forEach(b => b.addEventListener("click", () => cb.home()));
    $("start").onclick = () => cb.start("endless", $("seedin").value.trim());
    $("daily").onclick = () => cb.start("daily");
    $("sprint").onclick = () => cb.start("sprint", $("seedin").value.trim());
    $("zen").onclick = () => cb.start("zen", $("seedin").value.trim());
    $("sMut").onchange = e => cb.mutator(e.target.value);
    $("loadghost").onclick = () => cb.loadGhost($("ghostcode").value.trim());
    $("copyghost").onclick = () => cb.copyGhost();
    $("copyghost2").onclick = () => cb.copyGhost();
    $("again").onclick = () => cb.again(); $("replay").onclick = () => cb.replay();
    $("qbuy").onclick = () => { if (this._qUp) { cb.buy(this._qUp, true); this._refreshQuickBuy(); } };
    $("copyseed").onclick = () => cb.copySeed(); $("copyseed2").onclick = () => cb.copySeed();
    $("gpeek").onclick = () => this._togglePeek(); $("gshow").onclick = () => this._togglePeek(false);
    $("photobtn").onclick = () => cb.photoMode(true);
    $("photoexit").onclick = () => cb.photoMode(false);
    $("snapbtn").onclick = () => cb.snapshot();
    $("resume").onclick = cb.resume; $("restart").onclick = cb.restart;
    $("zenfinish").onclick = () => { if (cb.zenFinish) cb.zenFinish(); };
    $("tomenu").onclick = cb.menu; $("tomenu2").onclick = cb.menu;
    $("pausebtn").onclick = cb.pause; $("cambtn").onclick = cb.cycleCam; $("fsbtn").onclick = cb.fullscreen;
    $("sSound").onchange = e => cb.setting("sound", e.target.checked);
    $("sMusic").onchange = e => cb.setting("music", e.target.checked);
    $("sVol").oninput = e => { $("sVolV").textContent = Math.round(e.target.value * 100) + "%"; cb.setting("volume", +e.target.value); };
    $("sHaptic").onchange = e => cb.setting("haptics", e.target.checked);
    $("sAutoPed").onchange = e => cb.setting("autoPedal", e.target.checked);
    $("sTouch").onchange = e => cb.setting("touchMode", e.target.value);
    $("calGyro").onclick = () => cb.calibrateGyro();
    $("sLeft").onchange = e => cb.setting("leftHand", e.target.checked);
    $("sSlowMo").onchange = e => cb.setting("slowMo", e.target.checked);
    $("sReduce").onchange = e => cb.setting("reduce", e.target.checked);
    $("sQ").onchange = e => cb.setting("quality", e.target.value);
    $("sCam").onchange = e => cb.setting("cam", e.target.value);
    $("sSkin").onchange = e => cb.skin(e.target.value);
    $("reset").onclick = () => { $("rconf").hidden = false; $("rno").focus(); };
    $("rno").onclick = () => { $("rconf").hidden = true; $("reset").focus(); };
    $("ryes").onclick = () => { cb.reset(); $("rconf").hidden = true; this.toast("Saved progress erased."); $("reset").focus(); };

    // Pre-allocate 10 reusable radar blips (zero per-frame DOM creation)
    const rHost = $("radar");
    if (rHost) {
      for (let i = 0; i < 10; i++) {
        const d = document.createElement("span"); d.className = "rdot"; d.hidden = true;
        rHost.appendChild(d); this.radarDots.push(d);
      }
    }

    $("ov").addEventListener("keydown", e => {
      if (e.key !== "Tab") return;
      const f = [...this.P[this.cur].querySelectorAll("button,input,select")].filter(x => !x.disabled && x.offsetParent !== null);
      if (!f.length) return; const a = f[0], z = f[f.length - 1];
      if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); } else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
    });
  }

  _togglePeek(force) {
    const ov = $("ov"), peek = force !== undefined ? force : !ov.classList.contains("peeking");
    ov.classList.toggle("peeking", peek);
    $("gshow").hidden = !peek;
    if (peek) $("gshow").focus(); else $("gpeek").focus();
  }

  setPhotoMode(on) {
    $("ov").hidden = on;
    $("photoctrl").hidden = !on;
    $("stage").classList.toggle("photo", on);
    document.body.classList.toggle("photo-open", on);
    document.body.classList.toggle("ov-open", !on);
    if (on) {
      $("pausebtn").hidden = true; $("cambtn").hidden = true; $("fsbtn").hidden = true;
      $("tzones").hidden = true;
      this.toast("Photo Mode: Drag to orbit, scroll to zoom, Save PNG to capture.");
    }
  }

  showThumb(active, ox, oy, dx, dy) {
    const base = $("thumbbase"), knob = $("thumbknob");
    if (!base || !knob) return;
    base.hidden = !active;
    if (!active) return;
    const rect = $("stage").getBoundingClientRect();
    base.style.left = `${ox - rect.left}px`;
    base.style.top = `${oy - rect.top}px`;
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
  }

  applyTouchPrefs(isCoarse) {
    const s = this.save.set;
    const tz = $("tzones"), pads = $("padsbar");
    const useZones = s.touchMode !== "pads";
    if (tz) tz.classList.toggle("lefthand", !!s.leftHand);
    if (tz) tz.classList.toggle("gyro", s.touchMode === "gyro");
    if (pads) pads.classList.toggle("mobile-float", isCoarse && !useZones);
    if (pads) pads.classList.toggle("hide-mobile", isCoarse && useZones);
  }

  show(n) {
    this.cur = n; for (const k in this.P) this.P[k].hidden = k !== n;
    const ov = $("ov"); ov.hidden = false; ov.classList.toggle("orbit", n === "garage");
    ov.classList.remove("peeking"); $("gshow").hidden = true; $("photoctrl").hidden = true;
    $("stage").classList.remove("photo");
    ov.setAttribute("aria-label", this.P[n].querySelector("h2").textContent);
    document.body.classList.add("ov-open");
    document.body.classList.remove("photo-open");
    $("pausebtn").hidden = true; $("cambtn").hidden = true; $("fsbtn").hidden = true; $("tzones").hidden = true;
    if (this.cb.onPanel) this.cb.onPanel(n);
    const s = this.save;
    if (n === "menu") this._renderMenu();
    if (n === "pause") {
      if (this.cb.seedInfo) $("pinfo").textContent = this.cb.seedInfo();
      $("zenfinish").hidden = !(this.cb.isZen && this.cb.isZen());
    }
    if (n === "garage") this.garage();
    if (n === "settings") {
      $("sSound").checked = s.set.sound; $("sMusic").checked = s.set.music;
      $("sVol").value = s.set.volume; $("sVolV").textContent = Math.round(s.set.volume * 100) + "%";
      $("sHaptic").checked = s.set.haptics;
      $("sAutoPed").checked = this.cb.isAutoPedal ? this.cb.isAutoPedal() : false;
      $("sTouch").value = s.set.touchMode; $("sLeft").checked = s.set.leftHand;
      $("sSlowMo").checked = s.set.slowMo; $("sReduce").checked = s.set.reduce;
      $("sQ").value = s.set.quality; $("sCam").value = s.set.cam; $("rconf").hidden = true;
    }
    const f = this.P[n].querySelector("[data-first]"); if (f) f.focus();
  }

  _renderMenu() {
    const s = this.save, db = s.daily.date === this.today ? s.daily.best : 0;
    const sp = s.bestSprint > 0 ? ` · Sprint: ${fmtTime(s.bestSprint)}` : "";
    const cls = CLASSES.find(c => c.id === s.bikeClass) || CLASSES[0];
    $("menustats").textContent = `Banked: ${s.bolts} bolts · Bike: ${cls.name} · Best: ${s.best} m · Daily: ${db}${sp}`;
    $("sMut").value = s.mutator || "none";
    const ms = dailyMissions(this.today), doneMap = s.missions.date === this.today ? s.missions.done : {};
    const ml = $("missions"); ml.innerHTML = "";
    ms.forEach(m => {
      const li = document.createElement("li"), ok = !!doneMap[m.id];
      li.className = ok ? "done" : "";
      li.textContent = `${ok ? "✓" : "○"} ${m.name} (+${CFG.MISSION_BONUS} bolts)`;
      ml.appendChild(li);
    });
    const rl = $("topruns"), rb = $("topbox"); rl.innerHTML = "";
    if (s.runs && s.runs.length) {
      rb.hidden = false;
      s.runs.forEach((r, i) => {
        const li = document.createElement("li");
        li.textContent = `#${i + 1} · ${r.score} pts · ${r.dist} m (${MODES[r.mode]?.name || "Trail"} · ${r.biome})`;
        rl.appendChild(li);
      });
    } else rb.hidden = true;
  }

  hide(isCoarse = false) {
    $("ov").hidden = true; $("ov").classList.remove("orbit", "peeking");
    document.body.classList.remove("ov-open", "photo-open");
    $("gshow").hidden = true; $("photoctrl").hidden = true; $("stage").classList.remove("photo");
    $("pausebtn").hidden = false; $("cambtn").hidden = false; $("fsbtn").hidden = false;
    $("tzones").hidden = !(isCoarse && this.save.set.touchMode !== "pads");
    this.updateCamLabel();
    if (this.cb.onPanel) this.cb.onPanel("play");
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  }

  updateCamLabel() { $("cambtn").textContent = `Cam: ${CAM_LABEL[this.save.set.cam] || "Chase"}`; }
  toast(m) { const t = $("toast"); t.textContent = m; t.hidden = false; clearTimeout(this.toastT); this.toastT = setTimeout(() => { t.hidden = true; }, 2600); }
  flash(tone = "gold") {
    const fl = $("flash"); if (!fl) return;
    fl.className = ""; void fl.offsetWidth; fl.className = `on ${tone}`;
    clearTimeout(this.flashT); this.flashT = setTimeout(() => { fl.className = ""; }, 360);
  }
  pop(text, tone = "gold") {
    const host = $("popups"); if (!host) return;
    while (host.children.length >= 4) host.firstElementChild.remove();
    const el = document.createElement("div");
    el.className = `pop ${tone}`; el.textContent = text;
    host.appendChild(el);
    setTimeout(() => { el.remove(); }, 1500);
  }
  clearPops() { const host = $("popups"); if (host) host.innerHTML = ""; }
  fatal(m) {
    $("fatal").hidden = false; $("fatal").textContent = m;
    ["start", "daily", "sprint", "zen"].forEach(id => { $(id).disabled = true; });
    this.show("menu");
  }

  garage() {
    const s = this.save, gl = $("gar"), cl = $("classes"), u = derive(s.up, s.bikeClass, s.mutator);
    gl.innerHTML = ""; cl.innerHTML = "";
    $("gspecs").innerHTML =
      `<span><b>Top speed</b> ${(26 * u.vmax * 3.6).toFixed(0)} km/h</span>` +
      `<span><b>Safe drop</b> ${u.tol.toFixed(1)} m/s</span>` +
      `<span><b>Magnet</b> ${u.mag.toFixed(1)} m</span>` +
      `<span><b>Max chain</b> ${u.maxAirTricks}x air</span>` +
      `<span><b>Max combo</b> x${(1 + .25 * u.maxCombo).toFixed(1)}</span>` +
      `<span><b>Turbo</b> ${u.boostDur.toFixed(1)} s</span>`;

    // Render 4 Bike Classes (unlock via milestone OR buy early with bolts)
    CLASSES.forEach(c => {
      const open = c.ok(s), active = s.bikeClass === c.id, canBuy = !open && s.bolts >= c.cost;
      const li = document.createElement("li"); li.className = `card clscard${active ? " active" : ""}`;
      li.innerHTML = `<h3>${c.name}</h3><p>${c.perk}</p>`;
      const b = document.createElement("button"); b.type = "button";
      b.className = active ? "btn goldbtn" : "btn pri";
      if (active) { b.textContent = "Equipped"; b.disabled = true; }
      else if (open) { b.textContent = "Equip"; b.onclick = () => this.cb.pickClass(c); }
      else { b.textContent = `Unlock (${c.cost} bolts)`; b.disabled = !canBuy; b.onclick = () => this.cb.pickClass(c); }
      const note = document.createElement("p"); note.className = "why";
      note.textContent = open ? (active ? "Active bike build" : "Unlocked") : c.req;
      li.appendChild(b); li.appendChild(note); cl.appendChild(li);
    });

    UPS.forEach(up => {
      const lv = s.up[up.id], mx = up.max || CFG.MAXLV, cost = upgradeCost(up, lv), max = lv >= mx, need = cost - s.bolts, li = document.createElement("li");
      li.className = "card";
      const pips = Array.from({ length: mx }, (_, i) => `<span class="pip${i < lv ? " on" : ""}"></span>`).join("");
      li.innerHTML = `<div class="ctop"><span class="tag">${up.cat}</span><span class="pips" aria-hidden="true">${pips}</span></div><h3>${up.name}</h3><p class="lvl">Level ${lv} of ${mx}</p><p>Now: ${up.fx(lv)}</p>${max ? "" : `<p>Next: ${up.fx(lv + 1)}</p>`}`;
      const b = document.createElement("button"), n = document.createElement("p");
      b.type = "button"; b.className = "btn pri"; b.textContent = max ? "Maxed out" : `Upgrade (${cost} bolts)`; b.disabled = max || need > 0;
      n.className = "why"; n.id = "why-" + up.id; n.textContent = max ? "Max level reached" : need > 0 ? `Need ${need} more bolt${need > 1 ? "s" : ""}` : "Ready to upgrade";
      b.setAttribute("aria-describedby", n.id); b.addEventListener("click", () => { this.cb.buy(up, false); });
      li.appendChild(b); li.appendChild(n); gl.appendChild(li);
    });
    $("bal").textContent = `Banked bolts: ${s.bolts}. Click "3D Bike View" and drag to spin around your bike.`;
    const gs = $("goals"); gs.innerHTML = "";
    GOALS.forEach(g => {
      const li = document.createElement("li"), done = !!s.goals[g.id];
      li.className = done ? "done" : "";
      li.textContent = `${done ? "✓" : "○"} ${g.name} (+${CFG.GOAL_BONUS} bolts)`;
      gs.appendChild(li);
    });
    const sk = $("sSkin"); sk.innerHTML = "";
    SKINS.forEach(k => { const o = document.createElement("option"), open = k.ok(s); o.value = k.id; o.disabled = !open; o.textContent = open ? k.name : `${k.name} (locked: ${k.req})`; sk.appendChild(o); });
    sk.value = s.skin;
  }

  focusUpgrade(i) { const bs = $("gar").querySelectorAll("button"); (bs[i] && !bs[i].disabled ? bs[i] : $("gback")).focus(); }

  _refreshQuickBuy() {
    const s = this.save, qb = $("qbuy");
    const afford = UPS.map(up => ({ up, lv: s.up[up.id], cost: upgradeCost(up, s.up[up.id]) }))
      .filter(x => x.lv < (x.up.max || CFG.MAXLV) && x.cost <= s.bolts)
      .sort((a, b) => a.cost - b.cost);
    if (afford.length) {
      const top = afford[0]; this._qUp = top.up;
      qb.hidden = false; qb.textContent = `Quick buy: ${top.up.name} Lv ${top.lv + 1} (${top.cost} bolts)`;
      $("rbank").textContent = s.bolts;
    } else { this._qUp = null; qb.hidden = true; }
  }

  results(r) {
    const zenDone = r.mode === "zen" && !r.why;
    $("t-over").textContent = r.won ? `Sprint Complete! ${fmtTime(r.sprintTime)}` : zenDone ? "Zen Ride Complete" : r.why;
    $("tip").textContent = r.won ? (r.newSprint ? "New personal Sprint record! Try Carbon Aero or Turbo Pack to beat it." : `Best Sprint time: ${fmtTime(r.bestSprint)}.`) : zenDone ? "Great flow! All bolts, goals, and missions from your session have been banked." : r.tip;
    $("rd").textContent = r.dist; $("rsc").textContent = r.score;
    $("rb").textContent = "+" + r.bank; $("rbank").textContent = r.total; $("rbest").textContent = r.best;
    $("rmaxv").textContent = Math.round(r.maxV * 3.6);
    $("rmaxj").textContent = Math.round(r.maxJumpDist) + " m";
    $("rtricks").textContent = `${r.tricks} / ${r.overtakes}`;
    const mName = MUTATORS[r.mutator]?.name;
    $("rseed").textContent = `${MODES[r.mode]?.name || "Trail"}${r.mutator !== "none" ? ` [${mName}]` : ""} · Seed #${r.seed} · ${r.biome}`;
    $("again").textContent = r.mode === "daily" ? "Retry Daily ride" : r.mode === "sprint" ? "New Sprint" : r.mode === "zen" ? "New Zen ride" : "New trail";
    $("replay").hidden = r.mode === "daily";
    const msgs = [];
    if (r.fresh.length) msgs.push(`Goals: ${r.fresh.join(", ")}`);
    if (r.freshMissions.length) msgs.push(`Daily missions: ${r.freshMissions.join(", ")}`);
    $("rnew").textContent = msgs.length ? `${msgs.join(" · ")}. Bonus bolts included!` : `Run bolts include ${r.run} collected on the trail.`;
    this._refreshQuickBuy();
    this.show("over");
  }

  /** Updates pooled 65 m upcoming hazard, bridge, ramp & rival radar blips. */
  _updateRadar(sim, tr) {
    if (!this.radarDots.length || !tr) return;
    let idx = 0;
    const place = (ahead, u, cls) => {
      if (idx >= this.radarDots.length || ahead < 0 || ahead > 68) return;
      const el = this.radarDots[idx++];
      el.hidden = false;
      el.className = `rdot ${cls}`;
      el.style.left = `${((u / CFG.W) * 44 + 50).toFixed(1)}%`;
      el.style.bottom = `${((ahead / 68) * 86 + 6).toFixed(1)}%`;
    };
    for (const rv of (sim.rivals || [])) place(rv.s - sim.s, rv.u, "rival");
    for (const o of tr.obs) {
      const a = o.s - sim.s; if (a < 0 || a > 68) continue;
      const u = o.type === "slider" ? Track.sliderU(o, sim.t) : o.u;
      place(a, u, o.type === "ramp" ? "ramp" : o.type === "arch" ? "arch" : "obs");
    }
    for (const f of tr.feat) {
      const a = f.s - sim.s; if (a < 0 || a > 68) continue;
      if (f.type === "bridge" || f.type === "skinny" || f.type === "pad") place(a, f.u, f.type === "pad" ? "ramp" : "feat");
    }
    for (; idx < this.radarDots.length; idx++) this.radarDots[idx].hidden = true;
  }

  /** Updates the HUD, Glassmorphic SVG Speed/Turbo Arc, Flow/Draft badges, Trick Gauge, Radar & Speed Lines. */
  hud(sim, dt = 0, biomeName = "", reduced = false, alt = 0, tr = null) {
    const set = (id, v) => { if (this.cache[id] !== v) { this.cache[id] = v; $(id).textContent = v; } };
    const flag = (id, on) => { const e = $(id); if (e && e.hidden === on) e.hidden = !on; };
    const d = dist(sim), kmh = Math.round(sim.v * 3.6);
    set("hd", "" + d); set("hb", "" + sim.bolts); set("hbk", this.save.bolts ? `bolts (${this.save.bolts})` : "bolts");
    set("hbest", "" + Math.max(this.save.best, d)); set("hs", "" + kmh); set("hsc", "" + score(sim));
    set("hcb", sim.combo ? `x${mult(sim).toFixed(2)} combo` : "score");
    if (biomeName) set("hbio", biomeName);
    flag("htimep", sim.mode === "sprint");
    if (sim.mode === "sprint") set("htime", fmtTime(sim.t));
    flag("hzen", sim.mode === "zen");
    flag("flowbadge", sim.flow && !sim.dead);
    flag("draftbadge", sim.drafting && !sim.dead);

    // SVG Speedometer & Turbo Fuel Arcs
    const ready = sim.turbo >= 40, boosting = sim.boost > 0;
    const tbPct = boosting ? Math.min(1, sim.boost / (sim._u?.boostDur || 4)) : sim.turbo / 100;
    const spPct = Math.min(1, kmh / 150);
    const spArc = $("sparc"), tbArc = $("tbarc"), dial = $("svgdial");
    if (spArc) spArc.style.strokeDashoffset = (ARC_LEN * (1 - spPct)).toFixed(1);
    if (tbArc) tbArc.style.strokeDashoffset = (ARC_LEN * (1 - tbPct)).toFixed(1);
    if (dial) dial.classList.toggle("hot", boosting || ready || sim.flow);
    set("hturb", boosting ? `${sim.boost.toFixed(1)}s` : `${Math.floor(sim.turbo)}%`);
    set("hturbl", boosting ? "BOOST!" : ready ? "TURBO" : "turbo");

    const padBoost = $("pbo"), mBoost = $("mboost");
    const canPad = ready && !boosting;
    if (padBoost && padBoost.classList.contains("ready") !== canPad) padBoost.classList.toggle("ready", canPad);
    if (mBoost) {
      mBoost.classList.toggle("ready", canPad);
      mBoost.classList.toggle("hot", boosting);
      mBoost.textContent = boosting ? `${sim.boost.toFixed(1)}s` : canPad ? "TURBO!" : `${Math.floor(sim.turbo)}%`;
    }
    flag("hhl", sim.hel > 0); set("hhlt", "" + sim.hel);

    // Live mid-air Trick Spin Gauge
    const showTrick = sim.air && !sim.dead && sim.airTrick > 0;
    flag("trickhud", showTrick);
    if (showTrick) {
      const th = $("trickhud"), label = TRICK_LABEL[sim.trickType] || "TRICK";
      const maxChain = sim._u?.maxAirTricks || 2;
      const curNum = sim.trickDone ? sim.airTricks : sim.airTricks + 1;
      set("trickname", `${curNum > 1 ? `${curNum}x ` : ""}${label}`);
      const canChain = sim.trickDone && sim.airTricks < maxChain && alt > 1.25;
      set("tricksub", sim.trickDone ? (canChain ? `LOCKED · CHAIN ${curNum + 1}x!` : "LOCKED · LAND IT!") : "SPINNING...");
      $("trickfill").style.width = `${Math.round(sim.trickT * 100)}%`;
      th.classList.toggle("locked", sim.trickDone);
    }

    // Progress bar & milestone text
    const pf = $("progfill");
    if (pf) {
      const pPct = sim.mode === "sprint"
        ? Math.min(100, (sim.s / CFG.SPRINT_DIST) * 100)
        : ((sim.s % CFG.CHECKPOINT) / CFG.CHECKPOINT) * 100;
      pf.style.width = `${pPct.toFixed(1)}%`;
    }
    const gateRem = Math.max(0, sim.nextGate - d);
    const pbRem = this.save.best >= 100 && d < this.save.best ? ` · PB in ${this.save.best - d} m` : "";
    set("progmeta", sim.mode === "sprint" ? `Finish: ${Math.max(0, CFG.SPRINT_DIST - d)} m` : `Gate ${sim.nextGate} m (${gateRem} m)${pbRem}`);

    this._updateRadar(sim, tr);

    const sl = $("speedlines");
    if (sl) {
      const fast = !reduced && !sim.dead && (boosting || sim.flow || kmh >= 98);
      const op = fast ? (boosting ? .75 : sim.flow ? .58 : Math.min(.55, (kmh - 95) / 45)) : 0;
      sl.style.opacity = op.toFixed(2);
    }
  }
}
