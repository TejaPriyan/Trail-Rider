// Keyboard, mobile analog thumb-drag & stunt swipes, gyro tilt, multitouch pads, haptics, orbit drag, and analog Gamepad + rumble.
export function createInput(h) {
  const inp = { left: 0, right: 0, steer: 0, brake: 0, pedal: 0, jb: 0, trick: 0, boost: 0, wheelie: 0, tuck: 0 };
  const pads = [];
  const MAP = {
    ArrowLeft: "left", KeyA: "left",
    ArrowRight: "right", KeyD: "right",
    ArrowDown: "brake", KeyS: "brake",
    ArrowUp: "pedal", KeyW: "pedal",
    ShiftLeft: "boost", ShiftRight: "boost", KeyX: "boost",
    KeyM: "wheelie", KeyV: "wheelie",
    KeyZ: "tuck", KeyT: "tuck",
  };
  let gpPrev = {}, gpHadInput = false, activeGp = null;
  let hapticsOn = true, touchMode = "drag", gyroBase = 0, gyroTilt = 0, gyroBound = false;
  let steerPid = null, steerOriginX = 0, steerOriginY = 0;
  let actPid = null, actOriginX = 0, actOriginY = 0, actSwiped = false;
  let kbBrake = 0, padBrake = 0, steerBrake = 0, actBrake = 0, gpBrake = 0;
  let kbTuck = 0, actTuck = 0;
  const syncBrake = () => { inp.brake = (kbBrake || padBrake || steerBrake || actBrake || gpBrake) ? 1 : 0; };
  const syncTuck = () => { inp.tuck = (kbTuck || actTuck) ? 1 : 0; };

  inp.setHaptics = v => { hapticsOn = !!v; };
  inp.setTouchMode = m => { touchMode = m; inp.steer = 0; if (m === "gyro") bindGyro(); };
  inp.calibrateGyro = () => { gyroBase = gyroTilt; };
  inp.enableGyro = async () => {
    try {
      if (typeof DeviceOrientationEvent !== "undefined" && typeof DeviceOrientationEvent.requestPermission === "function") {
        const res = await DeviceOrientationEvent.requestPermission();
        if (res !== "granted") return false;
      }
      bindGyro(); gyroBase = gyroTilt; return true;
    } catch (e) { return false; }
  };

  function bindGyro() {
    if (gyroBound || typeof addEventListener !== "function") return;
    gyroBound = true;
    addEventListener("deviceorientation", e => {
      if (e.gamma == null && e.beta == null) return;
      const landscape = typeof window !== "undefined" && window.innerWidth > window.innerHeight;
      const raw = landscape ? (e.beta || 0) : (e.gamma || 0);
      gyroTilt = raw;
      if (touchMode === "gyro" && h.playing()) {
        const diff = raw - gyroBase;
        const dead = Math.abs(diff) < 3.5 ? 0 : diff;
        inp.steer = Math.max(-1, Math.min(1, dead / 24));
      }
    });
  }

  /** Mobile vibration + Gamepad dual-rumble tactile feedback (safe no-op where unsupported). */
  inp.haptic = (ms = 12, weak = .25, strong = .15) => {
    if (!hapticsOn) return;
    try { if (typeof navigator !== "undefined" && navigator.vibrate) navigator.vibrate(ms); } catch (e) {}
    try {
      if (activeGp?.vibrationActuator?.playEffect) {
        activeGp.vibrationActuator.playEffect("dual-rumble", {
          duration: Array.isArray(ms) ? ms.reduce((a, b) => a + b, 0) : ms,
          weakMagnitude: weak, strongMagnitude: strong,
        });
      }
    } catch (e) {}
  };

  inp.clear = () => {
    kbBrake = padBrake = steerBrake = actBrake = gpBrake = kbTuck = actTuck = 0;
    inp.left = inp.right = inp.steer = inp.brake = inp.pedal = inp.jb = inp.trick = inp.boost = inp.wheelie = inp.tuck = 0;
    gpHadInput = false; steerPid = null; actPid = null; actSwiped = false;
    pads.forEach(p => p.release());
    if (h.onThumb) h.onThumb(false, 0, 0, 0, 0);
  };
  function triggerJumpOrTrick() {
    if (h.canTrick && h.canTrick()) inp.trick = 1;
    else inp.jb = .14;
  }

  /** Binds a standard touch button pad (supports desktop touch & classic mobile pad mode). */
  inp.bind = (el, key) => {
    if (!el) return;
    const p = {
      pid: null,
      release() {
        p.pid = null; el.classList.remove("on");
        if (key === "brake") { padBrake = 0; syncBrake(); }
        else if (key === "tuck") { kbTuck = 0; syncTuck(); }
        else if (key !== "jump" && key !== "trick") inp[key] = 0;
      },
    };
    pads.push(p);
    el.addEventListener("pointerdown", e => {
      e.preventDefault(); p.pid = e.pointerId; el.classList.add("on");
      try { el.setPointerCapture(e.pointerId); } catch (x) {}
      if (!h.playing()) return;
      if (key === "jump") triggerJumpOrTrick();
      else if (key === "trick") inp.trick = 1;
      else if (key === "brake") { padBrake = 1; syncBrake(); }
      else if (key === "tuck") { kbTuck = 1; syncTuck(); }
      else inp[key] = 1;
    });
    const up = e => { if (p.pid !== null && e.pointerId !== p.pid) return; p.release(); };
    ["pointerup", "pointercancel", "lostpointercapture"].forEach(t => el.addEventListener(t, up));
    el.addEventListener("contextmenu", e => e.preventDefault());
  };

  /** Binds full-viewport mobile analog Thumb-Drag steering & Stunt Swipe gesture zones. */
  inp.bindZones = (steerEl, actEl) => {
    if (steerEl) {
      steerEl.addEventListener("pointerdown", e => {
        if (!h.playing() || touchMode !== "drag") return;
        e.preventDefault(); steerPid = e.pointerId; steerOriginX = e.clientX; steerOriginY = e.clientY;
        try { steerEl.setPointerCapture(e.pointerId); } catch (x) {}
        if (h.onThumb) h.onThumb(true, steerOriginX, steerOriginY, 0, 0);
      });
      steerEl.addEventListener("pointermove", e => {
        if (e.pointerId !== steerPid || touchMode !== "drag") return;
        e.preventDefault();
        const dx = e.clientX - steerOriginX, dy = e.clientY - steerOriginY;
        const norm = Math.max(-1, Math.min(1, dx / 64));
        // Gentle cubic precision curve near center, full response at edges
        inp.steer = Math.sign(norm) * (.55 * Math.abs(norm) + .45 * norm * norm);
        steerBrake = dy > 48 ? 1 : 0; syncBrake();
        if (h.onThumb) h.onThumb(true, steerOriginX, steerOriginY, Math.max(-54, Math.min(54, dx)), Math.max(-44, Math.min(44, dy)));
      });
      const endSteer = e => {
        if (e.pointerId !== steerPid) return;
        steerPid = null; inp.steer = 0; steerBrake = 0; syncBrake();
        if (h.onThumb) h.onThumb(false, 0, 0, 0, 0);
      };
      ["pointerup", "pointercancel", "lostpointercapture"].forEach(t => steerEl.addEventListener(t, endSteer));
    }
    if (actEl) {
      actEl.addEventListener("pointerdown", e => {
        if (!h.playing() || touchMode === "pads") return;
        e.preventDefault(); actPid = e.pointerId; actOriginX = e.clientX; actOriginY = e.clientY; actSwiped = false;
        try { actEl.setPointerCapture(e.pointerId); } catch (x) {}
      });
      actEl.addEventListener("pointermove", e => {
        if (e.pointerId !== actPid || actSwiped || !h.playing()) return;
        const dx = e.clientX - actOriginX, dy = e.clientY - actOriginY;
        if (dy < -30) {
          actSwiped = true;
          if (h.canTrick && h.canTrick()) inp.trick = 2; else inp.jb = .14; // Swipe UP: Backflip (or jump)
        } else if (dy > 30) {
          actSwiped = true; actTuck = 1; actBrake = 1; syncTuck(); syncBrake(); // Swipe DOWN + hold: Aero Tuck & Brake
        } else if (Math.abs(dx) > 34) {
          actSwiped = true;
          if (h.canTrick && h.canTrick()) inp.trick = 3; // Swipe SIDE: Tabletop
        }
      });
      const endAct = e => {
        if (e.pointerId !== actPid) return;
        if (!actSwiped && h.playing()) triggerJumpOrTrick();
        actPid = null; actSwiped = false; actTuck = 0; actBrake = 0; syncTuck(); syncBrake();
      };
      ["pointerup", "pointercancel", "lostpointercapture"].forEach(t => actEl.addEventListener(t, endAct));
    }
  };

  /** Binds mouse & single-finger drag-to-orbit + wheel zoom on the 3D canvas for Garage & Photo Mode. */
  inp.bindOrbit = (canvas, isOrbit, onDrag, onZoom) => {
    if (!canvas) return;
    let oid = null, ox = 0, oy = 0;
    canvas.addEventListener("pointerdown", e => {
      if (!isOrbit()) return;
      oid = e.pointerId; ox = e.clientX; oy = e.clientY;
      try { canvas.setPointerCapture(e.pointerId); } catch (x) {}
      onDrag(0, 0, true);
    });
    canvas.addEventListener("pointermove", e => {
      if (e.pointerId !== oid || !isOrbit()) return;
      onDrag(e.clientX - ox, e.clientY - oy, true); ox = e.clientX; oy = e.clientY;
    });
    const endO = e => { if (e.pointerId !== oid) return; oid = null; onDrag(0, 0, false); };
    ["pointerup", "pointercancel", "lostpointercapture"].forEach(t => canvas.addEventListener(t, endO));
    canvas.addEventListener("wheel", e => { if (!isOrbit()) return; e.preventDefault(); onZoom(e.deltaY); }, { passive: false });
  };

  /** Polls connected standard Gamepad with smooth analog steering curves & button edge detection. */
  inp.pollGamepad = () => {
    if (typeof navigator === "undefined" || !navigator.getGamepads) return;
    const list = navigator.getGamepads();
    let gp = null;
    for (let i = 0; i < list.length; i++) if (list[i] && list[i].connected) { gp = list[i]; break; }
    activeGp = gp;
    if (!gp) return;
    const btn = i => !!(gp.buttons[i] && (gp.buttons[i].pressed || gp.buttons[i].value > .35));
    const edge = i => btn(i) && !gpPrev[i];
    if (edge(9) && h.onEsc) h.onEsc({ preventDefault() {} });
    if (edge(8) && h.onCam) h.onCam();
    if (!h.playing() && edge(0) && h.onQuickAgain) { h.onQuickAgain(); }
    if (h.playing()) {
      const rawAx = gp.axes[0] || 0;
      const ax = Math.abs(rawAx) < .16 ? 0 : Math.sign(rawAx) * Math.min(1, (Math.abs(rawAx) - .16) / .84);
      const dSteer = (btn(15) ? 1 : 0) - (btn(14) ? 1 : 0);
      const st = ax !== 0 ? Math.sign(ax) * (.5 * Math.abs(ax) + .5 * ax * ax) : dSteer;
      const ped = btn(7) || btn(12), brk = btn(6) || btn(13);
      const bst = btn(5) || btn(4), whl = btn(1);
      const anyHeld = st !== 0 || ped || brk || bst || whl;
      if (anyHeld || gpHadInput) {
        inp.steer = st;
        inp.pedal = ped ? 1 : 0; gpBrake = brk ? 1 : 0; syncBrake();
        inp.boost = bst ? 1 : 0; inp.wheelie = whl ? 1 : 0;
        gpHadInput = anyHeld;
      }
      if (edge(0)) triggerJumpOrTrick();
      if (edge(2)) inp.trick = 1;
      if (edge(3)) inp.trick = 2;
    }
    const next = {};
    for (let i = 0; i < gp.buttons.length; i++) next[i] = btn(i);
    gpPrev = next;
  };

  addEventListener("keydown", e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const tag = document.activeElement?.tagName;
    const typing = tag === "INPUT" || tag === "TEXTAREA";
    if (e.code === "Escape") { if (!e.repeat) h.onEsc(e); return; }
    if (typing) return;
    if (e.code === "KeyP") { if (!e.repeat) h.onEsc(e); return; }
    if (e.code === "KeyC" && !e.repeat && h.onCam) { h.onCam(); return; }
    if (e.code === "KeyF" && !e.repeat && h.onFull) { h.onFull(); return; }
    if (e.code === "KeyR" && !e.repeat && h.onRestart) { h.onRestart(); return; }
    if (!h.playing()) {
      if ((e.code === "Space" || e.code === "Enter") && !e.repeat && tag !== "BUTTON" && tag !== "SELECT" && h.onQuickAgain) {
        if (h.onQuickAgain()) { e.preventDefault(); return; }
      }
      if ((e.code === "Space" || e.code === "ArrowUp" || e.code === "ArrowDown") && tag !== "BUTTON" && tag !== "SELECT") {
        e.preventDefault();
      }
      return;
    }
    const mapped = MAP[e.code];
    if (mapped) {
      if (mapped === "brake") { kbBrake = 1; syncBrake(); }
      else if (mapped === "tuck") { kbTuck = 1; syncTuck(); }
      else inp[mapped] = 1;
      e.preventDefault();
    }
    if (e.code === "Space" && !e.repeat) { triggerJumpOrTrick(); e.preventDefault(); }
    if (e.code === "KeyE" && !e.repeat) { inp.trick = 1; e.preventDefault(); }
    if (e.code === "KeyQ" && !e.repeat) { inp.trick = 2; e.preventDefault(); }
  });
  addEventListener("keyup", e => {
    const mapped = MAP[e.code];
    if (!mapped) return;
    if (mapped === "brake") { kbBrake = 0; syncBrake(); }
    else if (mapped === "tuck") { kbTuck = 0; syncTuck(); }
    else inp[mapped] = 0;
  });
  addEventListener("blur", inp.clear);
  document.addEventListener("visibilitychange", () => { if (document.hidden) { inp.clear(); h.onHide(); } });
  return inp;
}
