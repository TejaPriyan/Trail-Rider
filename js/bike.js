// Low-poly MTB and rider: 4 bike class silhouettes, visual upgrades, animated cloth scarf, aero tuck, ragdoll wipeout & multi-tricks.
import * as THREE from "three";
const mat = (c, extra) => new THREE.MeshLambertMaterial(Object.assign({ color: c, flatShading: true }, extra));
const UP = new THREE.Vector3(0, 1, 0), v3 = (x, y, z) => new THREE.Vector3(x, y, z);
function tube(a, b, r, m) {
  const d = new THREE.Vector3().subVectors(b, a), t = new THREE.Mesh(new THREE.CylinderGeometry(r, r, d.length(), 6), m);
  t.position.copy(a).addScaledVector(d, .5); t.quaternion.setFromUnitVectors(UP, d.normalize()); t.castShadow = true; return t;
}
export function makeBike() {
  const g = new THREE.Group(), body = new THREE.Group(), chassis = new THREE.Group();
  g.add(body); body.add(chassis);
  g.rotation.order = "YXZ"; body.rotation.order = "YXZ"; chassis.rotation.order = "YXZ";

  const frame = mat(0xe4572b), dark = mat(0x10242b), tire = mat(0x151a1c), spoke = mat(0xbfc7cb),
    rotorM = mat(0xd8e0e6), goldForkM = mat(0xe8b93a), skin = mat(0xe9b38a), gold = mat(0xf2b531),
    nitroM = mat(0x3a4852), nitroGlowM = new THREE.MeshBasicMaterial({ color: 0xff9233 }),
    coilM = new THREE.MeshLambertMaterial({ color: 0xf2b531, emissive: 0x6b4500 }),
    shieldM = new THREE.MeshBasicMaterial({ color: 0x38e8d0, transparent: true, opacity: .75 }),
    lampM = new THREE.MeshBasicMaterial({ color: 0xfff5c0 }),
    beamM = new THREE.MeshBasicMaterial({ color: 0xfff3c4, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }),
    scarfM = new THREE.MeshBasicMaterial({ color: 0xf2b531, side: THREE.DoubleSide }),
    aeroDiscM = mat(0x1b2830);

  const bb = v3(0, .42, .15), seat = v3(0, .98, .4), headT = v3(0, .98, -.52), headB = v3(0, .75, -.6), rear = v3(0, .36, .85);
  [[bb, seat], [seat, headT], [bb, headB], [seat, rear], [bb, rear]].forEach(([a, b]) => chassis.add(tube(a, b, .036, frame)));
  const sad = new THREE.Mesh(new THREE.BoxGeometry(.16, .06, .38), dark); sad.position.set(0, 1.02, .42); sad.castShadow = true; chassis.add(sad);

  // Class-specific visual hardware: Tank heavy coil shock & Carbon Aero rear disc wheel
  const tankShock = tube(v3(0, .72, .05), v3(0, .54, .58), .055, goldForkM);
  tankShock.visible = false; chassis.add(tankShock);

  // Upgrade visual hardware: Magnet coil & Dual Turbo Nitro canisters
  const magCoil = new THREE.Mesh(new THREE.TorusGeometry(.085, .022, 6, 12), coilM);
  magCoil.position.set(0, .6, -.22); magCoil.rotation.x = .9; magCoil.visible = false; chassis.add(magCoil);

  const nitroGrp = new THREE.Group(); nitroGrp.visible = false; chassis.add(nitroGrp);
  const nitroFlames = [];
  [-.11, .11].forEach(x => {
    const can = new THREE.Mesh(new THREE.CylinderGeometry(.045, .045, .34, 8), nitroM);
    can.rotation.x = Math.PI / 2 - .32; can.position.set(x, .78, .68); can.castShadow = true; nitroGrp.add(can);
    const fl = new THREE.Mesh(new THREE.ConeGeometry(.045, .28, 6), nitroGlowM);
    fl.rotation.x = Math.PI / 2 - .32; fl.position.set(x, .71, .92); nitroGrp.add(fl); nitroFlames.push(fl);
  });

  // Steering front fork + telescoping lower + handlebars + headlight + volumetric light beam
  const forkGrp = new THREE.Group(); forkGrp.position.set(0, .86, -.56); chassis.add(forkGrp);
  const fTop = v3(0, .12, .04), fMid = v3(0, -.16, -.12), fBot = v3(0, -.5, -.29), barC = v3(0, .24, -.02);
  const forkUpper = tube(fTop, fMid, .038, frame);
  const forkLowerGrp = new THREE.Group(); forkGrp.add(forkUpper, forkLowerGrp);
  const forkStanchion = tube(fMid, fBot, .032, frame);
  forkLowerGrp.add(forkStanchion);
  forkGrp.add(tube(fTop, barC, .03, dark));
  forkGrp.add(tube(v3(-.32, .24, -.02), v3(.32, .24, -.02), .026, dark));
  [-.3, .3].forEach(x => { const gr = new THREE.Mesh(new THREE.CylinderGeometry(.032, .032, .12, 6), frame); gr.rotation.z = Math.PI / 2; gr.position.set(x, .24, -.02); forkGrp.add(gr); });
  const lamp = new THREE.Mesh(new THREE.BoxGeometry(.1, .07, .09), lampM); lamp.position.set(0, .24, -.08); forkGrp.add(lamp);

  const beam = new THREE.Mesh(new THREE.ConeGeometry(2.1, 13, 12, 1, true), beamM);
  beam.rotation.x = Math.PI / 2 - .08; beam.position.set(0, -.3, -6.6); forkGrp.add(beam);

  const rotors = [], tireMeshes = [];
  function buildWheel(pos, parent, withDisc = false) {
    const w = new THREE.Group(), t = new THREE.Mesh(new THREE.TorusGeometry(.3, .07, 8, 18), tire);
    t.rotation.y = Math.PI / 2; t.castShadow = true; tireMeshes.push(t);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(.06, .06, .08, 8), spoke); hub.rotation.z = Math.PI / 2;
    const rotor = new THREE.Mesh(new THREE.CylinderGeometry(.14, .14, .016, 10), rotorM);
    rotor.rotation.z = Math.PI / 2; rotor.position.x = -.045; rotor.visible = false; rotors.push(rotor);
    w.add(t, hub, rotor);
    for (let i = 0; i < 4; i++) {
      const sp = new THREE.Mesh(new THREE.BoxGeometry(.02, .56, .02), spoke);
      sp.rotation.x = i * Math.PI / 4; w.add(sp);
    }
    let disc = null;
    if (withDisc) {
      disc = new THREE.Mesh(new THREE.CylinderGeometry(.27, .27, .025, 14), aeroDiscM);
      disc.rotation.z = Math.PI / 2; disc.visible = false; w.add(disc);
    }
    w.position.copy(pos); parent.add(w); return { w, disc };
  }
  const fBuilt = buildWheel(fBot, forkLowerGrp, false), rBuilt = buildWheel(rear, chassis, true);
  const wheels = [fBuilt.w, rBuilt.w], aeroDisc = rBuilt.disc;

  // Rider torso + head + helmet + shield ring + animated cloth scarf ribbon
  const rider = new THREE.Group(); rider.position.set(0, 1.02, .35); body.add(rider);
  const torso = tube(v3(0, 0, 0), v3(0, .48, -.47), .12, dark); rider.add(torso);
  const head = new THREE.Mesh(new THREE.SphereGeometry(.13, 8, 6), skin); head.position.set(0, .7, -.55); head.castShadow = true; rider.add(head);
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(.16, 8, 6, 0, 6.3, 0, 1.6), gold); helmet.position.set(0, .72, -.55); helmet.castShadow = true; rider.add(helmet);
  const visor = new THREE.Mesh(new THREE.BoxGeometry(.22, .04, .12), frame); visor.position.set(0, .72, -.68); rider.add(visor);
  const helRing = new THREE.Mesh(new THREE.TorusGeometry(.22, .025, 6, 16), shieldM);
  helRing.rotation.x = Math.PI / 2; helRing.position.set(0, .74, -.55); rider.add(helRing);
  [-.2, .2].forEach(x => { rider.add(tube(v3(x * .8, .43, -.45), v3(x * 1.2, .08, -.93), .04, dark)); });

  // 7-segment dynamic cloth wind scarf trailing from rider's collar
  const SCARF_N = 7;
  const scarfPos = new Float32Array(SCARF_N * 2 * 3);
  const scarfIdx = [];
  for (let i = 0; i < SCARF_N - 1; i++) {
    const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
    scarfIdx.push(a, b, c, b, d, c);
  }
  const scarfGeo = new THREE.BufferGeometry();
  scarfGeo.setAttribute("position", new THREE.BufferAttribute(scarfPos, 3));
  scarfGeo.setIndex(scarfIdx);
  const scarfMesh = new THREE.Mesh(scarfGeo, scarfM); scarfMesh.frustumCulled = false;
  rider.add(scarfMesh);

  // Pedaling legs pivoted around bottom bracket
  const legs = [-1, 1].map(side => {
    const leg = new THREE.Group(); leg.position.set(side * .15, .42, .15);
    const shin = tube(v3(0, .48, .15), v3(0, 0, 0), .05, dark);
    leg.add(shin); body.add(leg); return { leg, phase: side > 0 ? 0 : Math.PI };
  });

  // Headlight point illumination (scales smoothly in Twilight Peak & Volcanic Caldera)
  const headLight = new THREE.PointLight(0xffeec8, 0, 34, 1.35);
  headLight.position.set(0, 1.25, -1.8); g.add(headLight);

  let pedT = 0, wheeliePitch = 0, tuckLerp = 0, scarfT = 0, curClass = "trail", curUp = {};

  function applyTireScale() {
    const lv = Math.min(curUp.tire || 0, 4);
    const clsWide = curClass === "tank" ? 1.22 : curClass === "aero" ? .88 : 1;
    const tScale = (1 + .06 * lv) * (curClass === "tank" ? 1.05 : 1);
    tireMeshes.forEach(t => t.scale.set(tScale, tScale, (1 + .14 * lv) * clsWide));
  }

  return {
    group: g, body, chassis, headLight, scarfMesh,
    setColor(c) { frame.color.setHex(c); },
    setFirstPerson(fp) { rider.visible = !fp; legs.forEach(l => { l.leg.visible = !fp; }); },
    /** Switches bike chassis geometry silhouette per Bike Class. */
    setClass(clsId = "trail") {
      curClass = clsId;
      if (clsId === "tank") chassis.scale.set(1.12, 1.04, 1.05);
      else if (clsId === "jumper") chassis.scale.set(.96, .93, .91);
      else if (clsId === "aero") chassis.scale.set(.92, 1.0, 1.08);
      else chassis.scale.set(1, 1, 1);
      tankShock.visible = clsId === "tank";
      if (aeroDisc) aeroDisc.visible = clsId === "aero";
      applyTireScale();
    },
    /** Evolves the 3D bike's visual hardware as the player installs Garage upgrades. */
    setUpgrades(up = {}) {
      curUp = up;
      applyTireScale();
      forkStanchion.material = (up.fork || 0) >= 2 ? goldForkM : frame;
      rotors.forEach(r => { r.visible = (up.brake || 0) >= 1; });
      nitroGrp.visible = (up.boost || 0) >= 1;
      magCoil.visible = (up.magnet || 0) >= 1;
    },
    /** Updates bike pose, telescoping suspension, cloth scarf, aero tuck, ragdoll crash & multi-tricks. */
    update(sim, tr, dt, pedalHeld = false, darkFactor = 0) {
      g.position.set(tr.center(sim.s) + sim.u, sim.y, -sim.s);
      const dx = (tr.center(sim.s + 1) - tr.center(sim.s - 1)) / 2 + sim.uv / Math.max(sim.v, 6) * .5;
      g.rotation.y = Math.atan2(-dx, 1);
      const sl = sim.air ? sim.vy / Math.max(sim.v, 6) : sim.onRamp ? .25 : tr.slope(sim.s);
      g.rotation.x = Math.atan(sl) * (sim.air ? .65 : .92);
      g.rotation.z = sim.dead ? Math.min(sim.dead * 6.5, 2.7) : -sim.uv * .046 + tr.bank(sim.s) * .65;

      const targetWh = sim.wheelie ? .34 : 0;
      wheeliePitch += (targetWh - wheeliePitch) * Math.min(1, dt * 10);
      tuckLerp += ((sim.tuck ? 1 : 0) - tuckLerp) * Math.min(1, dt * 14);

      const dip = sim.landDip;
      forkLowerGrp.position.set(0, dip * .14, dip * .08);
      body.position.y = -dip * .09 + (sim.dead ? -Math.min(.25, sim.dead * .5) : 0);

      // Multi-trick animations
      if (sim.airTrick > 0) {
        if (sim.trickType === "flip") {
          body.rotation.x = sim.trickT * Math.PI * 2;
          body.rotation.z *= Math.max(0, 1 - dt * 12);
          chassis.rotation.y *= Math.max(0, 1 - dt * 12);
        } else if (sim.trickType === "table") {
          const sP = Math.sin(sim.trickT * Math.PI);
          body.rotation.z = sP * 1.18;
          body.rotation.y = sP * .42;
          body.rotation.x = wheeliePitch;
          chassis.rotation.y *= Math.max(0, 1 - dt * 12);
        } else {
          chassis.rotation.y = sim.trickT * Math.PI * 2;
          body.rotation.z = Math.sin(sim.trickT * Math.PI) * .28;
          body.rotation.x = wheeliePitch;
        }
      } else {
        const decay = Math.max(0, 1 - dt * 14);
        body.rotation.x = sim.dead ? Math.min(sim.dead * 3.5, 1.1) : wheeliePitch;
        body.rotation.y *= decay;
        body.rotation.z *= decay;
        chassis.rotation.y *= decay;
      }

      forkGrp.rotation.y = Math.max(-.38, Math.min(.38, -sim.uv * .048));

      // Ragdoll rider separation on wipeout vs. smooth aero tuck / lean during ride
      if (sim.dead > 0) {
        const dT = Math.min(1, sim.dead * 1.25);
        rider.position.set(Math.sin(dT * 3) * .35, 1.02 + Math.sin(dT * Math.PI) * .62 - dT * .6, .35 - dT * 1.35);
        rider.rotation.set(dT * 5.8, dT * 2.2, dT * 3.6);
      } else {
        rider.position.set(0, 1.02 - tuckLerp * .24, .35 - tuckLerp * .06);
        const basePitch = sim.boost > 0 ? -.2 : pedalHeld ? -.11 : sim.wheelie ? .18 : -dip * .22;
        rider.rotation.set(basePitch - tuckLerp * .48, 0, Math.max(-.22, Math.min(.22, -sim.uv * .028)));
      }

      // Dynamic cloth scarf physics trailing behind collar
      scarfT += dt * (4 + sim.v * .55);
      const amp = Math.min(1.5, .25 + sim.v * .045);
      scarfM.color.setHex(sim.flow ? 0x2df5e6 : sim.boost > 0 ? 0xffa62b : 0xf2b531);
      for (let i = 0; i < SCARF_N; i++) {
        const frac = i / (SCARF_N - 1);
        const w = .072 * (1 - frac * .5);
        const sx = Math.sin(scarfT * .85 - i * .72) * .045 * amp * frac - sim.uv * .011 * i;
        const sy = .56 + Math.cos(scarfT * 1.1 - i * .85) * .04 * amp * frac - Math.max(-.22, Math.min(.22, sim.vy * .018)) * i;
        const sz = -.44 + i * .155;
        const idx = i * 6;
        scarfPos[idx] = sx - w; scarfPos[idx + 1] = sy; scarfPos[idx + 2] = sz;
        scarfPos[idx + 3] = sx + w; scarfPos[idx + 4] = sy; scarfPos[idx + 5] = sz;
      }
      scarfGeo.attributes.position.needsUpdate = true;

      if (!sim.dead && (pedalHeld || (!sim.air && sim.v > 8))) pedT += dt * (pedalHeld ? 13.5 : 5);
      legs.forEach(({ leg, phase }) => {
        const a = pedT + phase;
        leg.position.y = .42 + Math.sin(a) * .09 - dip * .05;
        leg.position.z = .15 + Math.cos(a) * .09;
        leg.rotation.x = Math.sin(a) * .24;
      });

      nitroFlames.forEach(fl => {
        fl.visible = sim.boost > 0;
        if (fl.visible) fl.scale.set(1, .8 + Math.random() * .7, 1);
      });

      helRing.visible = sim.hel > 0;
      if (helRing.visible) helRing.rotation.z += dt * 3;
      body.visible = sim.inv > 0 ? (Math.floor(sim.inv * 16) % 2 === 0) : true;

      const sp = sim.v * dt / .36; wheels.forEach(w => { w.rotation.x -= sp; });

      const lit = darkFactor > .1 ? darkFactor : 0;
      headLight.intensity = lit * 4.8;
      beamM.opacity = lit * .22;
      beam.visible = lit > .05;
    },
  };
}
