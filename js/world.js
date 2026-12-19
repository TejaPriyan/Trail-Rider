// Three.js scene: GLSL sky dome + Aurora, ACES filmic lighting, Volcanic Caldera, banked terrain, rivals, Ghost Rider, drag-orbit & Photo Mode.
import * as THREE from "three";
import { CFG, BIOMES } from "./config.js";
import { Track } from "./track.js";
import { hash2, clamp, lerp } from "./util.js";

const COLS = 38, ROWS = 16, HALF = 48, NCH = 6, NTREE = 190, NSHRUB = 70, NMESA = 18, NREF = 24, NFLOWER = 64, NLAVA = 16, SPAN = 215, NWEATH = 120;
const KEYS = ["sky", "skyTop", "skyBot", "fog", "ground", "trail", "tree", "rock", "sun"];
const SNOW_COL = new THREE.Color(0xeef6fc), REF_DAY = new THREE.Color(0xffb833), REF_NIGHT = new THREE.Color(0x38f5e6), REF_LAVA = new THREE.Color(0xff5a1f);
const mkBio = () => Object.assign({ dark: 0, aurora: 0, name: "Pine Forest", weather: "leaf" }, Object.fromEntries(KEYS.map(k => [k, new THREE.Color()])));
const BIO = BIOMES.map(b => Object.assign({ at: b.at, dark: b.dark, aurora: b.aurora || 0, name: b.name, weather: b.weather }, Object.fromEntries(KEYS.map(k => [k, new THREE.Color(b[k])]))));

/** Blends scenery colours, sky dome stops, aurora intensity, darkness, weather type & biome name by distance. */
export function mixBio(m, out) {
  let i = BIO.length - 1; while (i > 0 && m < BIO[i].at) i--;
  const a = BIO[Math.max(0, i - 1)], b = BIO[i], t = i ? Math.min(1, (m - b.at) / 250) : 1;
  KEYS.forEach(k => out[k].copy(a[k]).lerp(b[k], t));
  out.dark = lerp(a.dark, b.dark, t);
  out.aurora = lerp(a.aurora, b.aurora, t);
  out.name = t > .5 ? b.name : a.name;
  out.weather = t > .5 ? b.weather : a.weather;
}
const lam = (c, extra) => new THREE.MeshLambertMaterial(Object.assign({ color: c, flatShading: true }, extra));

/** Generates a lightweight procedural CanvasTexture in browsers (safe no-op in Node tests). */
function makeTex(w, h, draw, rx = 1, ry = 1) {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  draw(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry);
  return t;
}

/** Custom 1-draw-call GLSL Sky Dome with horizon gradient, sun corona glow, and animated Aurora Borealis. */
function makeSkyDome() {
  const uniforms = {
    uTop: { value: new THREE.Color(0x3D88B8) },
    uHorizon: { value: new THREE.Color(0xD8EFE3) },
    uSunCol: { value: new THREE.Color(0xFFE9A8) },
    uSunDir: { value: new THREE.Vector3(-.28, .3, -.91).normalize() },
    uAurora: { value: 0 },
    uTime: { value: 0 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms, side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uTop, uHorizon, uSunCol, uSunDir;
      uniform float uAurora, uTime;
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        float h = clamp(d.y, 0.0, 1.0);
        vec3 col = mix(uHorizon, uTop, pow(h, 0.56));
        float sunAmt = max(dot(d, normalize(uSunDir)), 0.0);
        col += uSunCol * (pow(sunAmt, 16.0) * 0.42 + pow(sunAmt, 180.0) * 0.7);
        if (uAurora > 0.01 && h > 0.08) {
          float w1 = sin(d.x * 7.5 + uTime * 0.55 + sin(d.z * 4.0) * 1.4);
          float w2 = cos(d.x * 12.0 - uTime * 0.42 + d.y * 6.0);
          float band = smoothstep(0.08, 0.36, h) * smoothstep(0.82, 0.28, h);
          float rib = pow(max(0.0, 0.5 + 0.5 * w1 * w2), 2.2) * band * uAurora;
          vec3 aCol = mix(vec3(0.12, 0.92, 0.68), vec3(0.45, 0.35, 0.98), clamp(d.y * 1.6, 0.0, 1.0));
          col += aCol * rib * 0.68;
        }
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  return { mesh: new THREE.Mesh(new THREE.SphereGeometry(520, 24, 14), mat), uniforms };
}

/** Builds a triangular wedge kicker ramp aligned along -Z with clean outward normals. */
function makeRampGeo(w = 2.3, h = .75, d = 3) {
  const hw = w / 2, hd = d / 2;
  const verts = new Float32Array([
    -hw, 0, hd,   hw, 0, hd,   hw, h, -hd,
    -hw, 0, hd,   hw, h, -hd, -hw, h, -hd,
    -hw, 0, -hd, -hw, h, -hd,  hw, h, -hd,
    -hw, 0, -hd,  hw, h, -hd,  hw, 0, -hd,
    -hw, 0, hd,  -hw, h, -hd, -hw, 0, -hd,
     hw, 0, hd,   hw, 0, -hd,  hw, h, -hd,
  ]);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(verts, 3));
  g.computeVertexNormals();
  return g;
}

/** Lightweight translucent Ghost Rider silhouette for racing your Personal Best or Friend Ghost Code. */
function makeGhostMesh() {
  const g = new THREE.Group(); g.rotation.order = "YXZ";
  const m = new THREE.MeshBasicMaterial({ color: 0x4ef7e8, transparent: true, opacity: .42, depthWrite: false });
  const m2 = new THREE.MeshBasicMaterial({ color: 0xb8fff8, transparent: true, opacity: .68, depthWrite: false });
  const body = new THREE.Mesh(new THREE.BoxGeometry(.34, .75, 1.5), m); body.position.set(0, .75, 0);
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(.14, .16, .65, 6), m2); torso.position.set(0, 1.32, .05); torso.rotation.x = .35;
  const head = new THREE.Mesh(new THREE.SphereGeometry(.16, 8, 6), m2); head.position.set(0, 1.72, -.18);
  [-.82, .82].forEach(z => {
    const w = new THREE.Mesh(new THREE.TorusGeometry(.32, .07, 6, 14), m2);
    w.rotation.y = Math.PI / 2; w.position.set(0, .36, z); g.add(w);
  });
  g.add(body, torso, head); g.visible = false;
  return g;
}

/** Stylized AI Rival Downhill Biker mesh with high-visibility jersey and glowing beacon visor. */
function makeRivalMesh(colorHex = 0x3b82f6) {
  const g = new THREE.Group(); g.rotation.order = "YXZ";
  const jersey = lam(colorHex), dark = lam(0x142024), tire = lam(0x181c1e), glow = new THREE.MeshBasicMaterial({ color: colorHex });
  const frame = new THREE.Mesh(new THREE.BoxGeometry(.16, .48, 1.35), jersey); frame.position.set(0, .62, 0); frame.castShadow = true;
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(.13, .15, .58, 6), jersey); torso.position.set(0, 1.24, .06); torso.rotation.x = .42; torso.castShadow = true;
  const head = new THREE.Mesh(new THREE.SphereGeometry(.16, 8, 6), dark); head.position.set(0, 1.62, -.16); head.castShadow = true;
  const beacon = new THREE.Mesh(new THREE.TorusGeometry(.19, .028, 6, 12), glow); beacon.rotation.x = Math.PI / 2; beacon.position.set(0, 1.66, -.16);
  const wheels = [-.82, .82].map(z => {
    const w = new THREE.Mesh(new THREE.TorusGeometry(.31, .075, 6, 14), tire);
    w.rotation.y = Math.PI / 2; w.position.set(0, .36, z); w.castShadow = true; g.add(w); return w;
  });
  g.add(frame, torso, head, beacon); g.visible = false;
  g.userData = { jersey, glow, wheels };
  return g;
}

export class World {
  constructor(canvas) {
    this.r = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: false });
    this.r.toneMapping = THREE.ACESFilmicToneMapping;
    this.r.toneMappingExposure = 1.06;
    this.r.outputColorSpace = THREE.SRGBColorSpace;
    this.r.shadowMap.enabled = true; this.r.shadowMap.type = THREE.PCFSoftShadowMap;

    this.scene = new THREE.Scene(); this.scene.background = new THREE.Color(); this.scene.fog = new THREE.Fog(0xffffff, 54, CFG.VIEW);
    this.cam = new THREE.PerspectiveCamera(62, 16 / 9, .1, 650);
    this.bio = mkBio(); this.tmp = mkBio(); this.cp = null; this.low = false; this.dynTier = "high";
    this.om = new Map(); this.fm = new Map(); this.pm = new Map();
    this.camMode = "chase"; this.bestDist = 0; this.ghostData = []; this.ghostSameSeed = true;
    this.orbit = false; this.orbitAng = .6; this.orbitPitch = .22; this.orbitZoom = 4.2; this.orbitDrag = false;
    this.camRoll = 0; this.time = 0;

    // Procedural textures (zero network requests)
    const dirtTex = makeTex(128, 128, (ctx, w, h) => {
      ctx.fillStyle = "#e8e8e8"; ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 420; i++) {
        const v = 205 + ((i * 37) % 45);
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect((i * 53) % w, (i * 97) % h, 2 + (i % 3), 2 + (i % 4));
      }
      ctx.fillStyle = "rgba(0,0,0,0.06)";
      ctx.fillRect(w * .25, 0, 5, h); ctx.fillRect(w * .72, 0, 5, h);
    }, 1, 1);
    const woodTex = makeTex(64, 64, (ctx, w, h) => {
      ctx.fillStyle = "#c9a87c"; ctx.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 8) {
        ctx.fillStyle = y % 16 === 0 ? "rgba(60,30,10,0.25)" : "rgba(255,240,210,0.1)";
        ctx.fillRect(0, y, w, 2);
      }
      for (let i = 0; i < 60; i++) {
        ctx.fillStyle = "rgba(50,25,10,0.12)";
        ctx.fillRect((i * 19) % w, (i * 29) % h, 14, 1);
      }
    }, 1, 4);
    const chevTex = makeTex(64, 128, (ctx, w, h) => {
      ctx.fillStyle = "#d95b16"; ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "#ffe04d"; ctx.lineWidth = 10; ctx.lineCap = "round";
      for (let y = 24; y < h + 24; y += 44) {
        ctx.beginPath(); ctx.moveTo(10, y + 18); ctx.lineTo(w / 2, y); ctx.lineTo(w - 10, y + 18); ctx.stroke();
      }
    }, 1, 1);
    const rockTex = makeTex(64, 64, (ctx, w, h) => {
      ctx.fillStyle = "#d8d8d8"; ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 180; i++) {
        const v = 140 + ((i * 43) % 105);
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect((i * 23) % w, (i * 41) % h, 3 + (i % 5), 2 + (i % 4));
      }
      ctx.strokeStyle = "rgba(30,30,30,0.22)"; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(8, 12); ctx.lineTo(28, 30); ctx.lineTo(54, 22); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(14, 52); ctx.lineTo(42, 40); ctx.stroke();
    }, 1, 1);
    const signTex = makeTex(64, 64, (ctx, w, h) => {
      ctx.fillStyle = "#f2b531"; ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "#14201e"; ctx.lineWidth = 9; ctx.lineCap = "round"; ctx.lineJoin = "round";
      ctx.beginPath(); ctx.moveTo(22, 12); ctx.lineTo(44, 32); ctx.lineTo(22, 52); ctx.stroke();
      ctx.strokeRect(3, 3, w - 6, h - 6);
    }, 1, 1);
    const warnTex = makeTex(128, 32, (ctx, w, h) => {
      ctx.fillStyle = "#f2b531"; ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = "#14201e";
      for (let x = -32; x < w + 32; x += 28) {
        ctx.beginPath(); ctx.moveTo(x, h); ctx.lineTo(x + 14, 0); ctx.lineTo(x + 26, 0); ctx.lineTo(x + 12, h); ctx.fill();
      }
    }, 2, 1);
    this.chevTex = chevTex;

    this.hemi = new THREE.HemisphereLight(0xffffff, 0x56624f, 1.15); this.scene.add(this.hemi);
    this.sunL = new THREE.DirectionalLight(0xfff0cf, 1.45);
    this.sunL.position.set(-28, 52, 24);
    this.sunL.castShadow = true;
    this.sunL.shadow.mapSize.set(1024, 1024);
    this.sunL.shadow.camera.near = 10; this.sunL.shadow.camera.far = 150;
    const sd = 34;
    this.sunL.shadow.camera.left = -sd; this.sunL.shadow.camera.right = sd;
    this.sunL.shadow.camera.top = sd; this.sunL.shadow.camera.bottom = -sd;
    this.sunL.shadow.bias = -.0008;
    this.rimL = new THREE.DirectionalLight(0x9ed6ff, .55);
    this.rimL.position.set(24, 18, -32);
    this.scene.add(this.sunL, this.sunL.target, this.rimL);

    const M = this.mats = {
      ground: new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, map: dirtTex }),
      trunk: lam(0x5b3b22), leaf: lam(0x2c5a44), leafTop: lam(0x2c5a44), shrub: lam(0x3a6f4e),
      flower: new THREE.MeshBasicMaterial({ color: 0xffe46b }),
      rock: lam(0x7c8b8e, { map: rockTex }), slider: lam(0x8e6b58, { map: rockTex }), mesa: lam(0xa65a52, { map: rockTex }),
      lava: new THREE.MeshBasicMaterial({ color: 0xff5a1a }),
      log: lam(0x7a4e2d, { map: woodTex }), logCap: lam(0xd7ba8a),
      archWarn: new THREE.MeshBasicMaterial({ map: warnTex }),
      signFace: new THREE.MeshBasicMaterial({ map: signTex }),
      refPost: lam(0x2b3336), refCap: new THREE.MeshBasicMaterial({ color: 0xffb833 }),
      ramp: lam(0xc74b12), rampStripe: new THREE.MeshBasicMaterial({ map: chevTex, color: 0xffffff }),
      mud: new THREE.MeshLambertMaterial({ color: 0x4a311e, flatShading: true }),
      mudCore: new THREE.MeshLambertMaterial({ color: 0x332012, flatShading: true }),
      pad: new THREE.MeshBasicMaterial({ map: chevTex, color: 0xfff0b3 }),
      padRail: new THREE.MeshBasicMaterial({ color: 0xffa833 }),
      bridgeDeck: lam(0x9a6b3e, { map: woodTex }), bridgeRail: lam(0x5c3b1e),
      skinnyDeck: lam(0xc48b47, { map: woodTex }), skinnyEdge: new THREE.MeshBasicMaterial({ color: 0xf7d046 }),
      water: new THREE.MeshBasicMaterial({ color: 0x2e8bc0, transparent: true, opacity: .82 }),
      gold: new THREE.MeshLambertMaterial({ color: 0xf2b531, emissive: 0x8a5d00 }),
      boost: new THREE.MeshLambertMaterial({ color: 0xff8a4c, emissive: 0xb53c0d }),
      shield: new THREE.MeshLambertMaterial({ color: 0x2de0d0, emissive: 0x0b736c }),
      shadow: new THREE.MeshBasicMaterial({ color: 0x0a1412, transparent: true, opacity: .38, depthWrite: false }),
      gatePost: lam(0x30231b, { map: woodTex }), gateBanner: new THREE.MeshBasicMaterial({ color: 0xf2b531 }),
      milePost: lam(0xeae2cf), mileCap: lam(0xd94e1f),
      bestPole: lam(0xffffff), bestFlag: new THREE.MeshBasicMaterial({ color: 0xff5a2a, side: THREE.DoubleSide }),
      far: lam(0x6f9a8b, { fog: false }),
      cloud: new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .82, fog: false }),
      sun: new THREE.MeshBasicMaterial({ color: 0xffe9a8, fog: false }),
      moon: new THREE.MeshBasicMaterial({ color: 0xd8e8ff, transparent: true, opacity: 0, fog: false }),
      star: new THREE.PointsMaterial({ color: 0xe6f0ff, size: 2.2, transparent: true, opacity: 0, fog: false, depthWrite: false }),
      weather: new THREE.PointsMaterial({ size: .36, color: 0xffffff, transparent: true, opacity: .75, depthWrite: false }),
    };
    this.geo = {
      rock: new THREE.DodecahedronGeometry(.82, 0),
      boulder: new THREE.DodecahedronGeometry(1.06, 0),
      log: new THREE.CylinderGeometry(.3, .3, 2.6, 8),
      logCap: new THREE.CircleGeometry(.27, 8),
      archPost: new THREE.CylinderGeometry(.22, .26, 2.0, 6),
      archBeam: new THREE.CylinderGeometry(.26, .28, 3.6, 8),
      archWarn: new THREE.BoxGeometry(2.9, .18, .58),
      ramp: makeRampGeo(2.3, .75, 3),
      rampStripe: new THREE.PlaneGeometry(1.4, 2.5),
      mud: new THREE.CircleGeometry(1, 10),
      pad: new THREE.PlaneGeometry(1.85, 5.2),
      padRail: new THREE.BoxGeometry(.12, .12, 5.2),
      bridgeDeck: new THREE.BoxGeometry(2.7, .22, 13),
      bridgeRail: new THREE.BoxGeometry(.14, .55, 13),
      skinnyDeck: new THREE.BoxGeometry(1.25, .2, 13.5),
      skinnyEdge: new THREE.BoxGeometry(.08, .22, 13.5),
      skinnyPost: new THREE.BoxGeometry(.22, .6, .22),
      water: new THREE.PlaneGeometry(CFG.W * 2.4, 13.4),
      nut: new THREE.TorusGeometry(.3, .1, 6, 10),
      boost: new THREE.OctahedronGeometry(.42, 0),
      shield: new THREE.OctahedronGeometry(.45, 0),
      shieldRing: new THREE.TorusGeometry(.58, .05, 6, 14),
    };

    // Bike drop shadow, Ghost Rider, and AI Rival Bikers
    this.shadow = new THREE.Mesh(new THREE.CircleGeometry(.65, 14), M.shadow);
    this.shadow.rotation.order = "YXZ"; this.scene.add(this.shadow);
    this.ghost = makeGhostMesh(); this.scene.add(this.ghost);
    this.rivalMeshes = Array.from({ length: CFG.MAX_RIVALS }, (_, i) => {
      const rm = makeRivalMesh(i === 0 ? 0x3b82f6 : 0xec4899); this.scene.add(rm); return rm;
    });

    // Terrain chunk pool
    const index = [];
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) { const a = r * (COLS + 1) + c, d = a + COLS + 1; index.push(a, a + 1, d, a + 1, d + 1, d); }
    this.chunks = Array.from({ length: NCH }, () => {
      const g = new THREE.BufferGeometry(), n = (COLS + 1) * (ROWS + 1);
      const pos = new Float32Array(n * 3), norm = new Float32Array(n * 3), col = new Float32Array(n * 3), uv = new Float32Array(n * 2);
      g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      g.setAttribute("normal", new THREE.BufferAttribute(norm, 3));
      g.setAttribute("color", new THREE.BufferAttribute(col, 3));
      g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
      g.setIndex(index);
      const m = new THREE.Mesh(g, M.ground); m.frustumCulled = false; m.receiveShadow = true; this.scene.add(m);
      return { g, pos, norm, col, uv, idx: NaN };
    });

    // Multi-tier pines, shrubs, wildflowers, canyon mesas, volcanic lava cracks & curve reflectors
    this.dummy = new THREE.Object3D();
    this.trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(.18, .26, 1.8, 5), M.trunk, NTREE);
    this.leaves = new THREE.InstancedMesh(new THREE.ConeGeometry(1.45, 2.8, 6), M.leaf, NTREE);
    this.leavesTop = new THREE.InstancedMesh(new THREE.ConeGeometry(.95, 2.2, 6), M.leafTop, NTREE);
    this.shrubs = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(.65, 0), M.shrub, NSHRUB);
    this.flowers = new THREE.InstancedMesh(new THREE.OctahedronGeometry(.22, 0), M.flower, NFLOWER);
    this.mesas = new THREE.InstancedMesh(new THREE.CylinderGeometry(2.6, 4.8, 15, 6), M.mesa, NMESA);
    this.lavas = new THREE.InstancedMesh(new THREE.BoxGeometry(1.4, .18, 9), M.lava, NLAVA);
    this.refPosts = new THREE.InstancedMesh(new THREE.BoxGeometry(.14, 1.05, .14), M.refPost, NREF);
    this.refCaps = new THREE.InstancedMesh(new THREE.BoxGeometry(.22, .24, .22), M.refCap, NREF);
    [this.trunks, this.leaves, this.leavesTop, this.shrubs, this.mesas].forEach(im => {
      im.frustumCulled = false; im.castShadow = true; im.receiveShadow = true; this.scene.add(im);
    });
    [this.flowers, this.lavas, this.refPosts, this.refCaps].forEach(im => { im.frustumCulled = false; this.scene.add(im); });
    this.ts = new Float32Array(NTREE); this.tc = new Int32Array(NTREE);
    this.ss = new Float32Array(NSHRUB); this.sc = new Int32Array(NSHRUB);
    this.fs = new Float32Array(NFLOWER); this.fc = new Int32Array(NFLOWER);
    this.ms = new Float32Array(NMESA); this.mc = new Int32Array(NMESA);
    this.ls = new Float32Array(NLAVA); this.lc = new Int32Array(NLAVA);
    this.rs = new Float32Array(NREF);

    // Curve-warning chevron signs
    this.curveSigns = [0, 1, 2].map(() => {
      const g = new THREE.Group();
      const post = new THREE.Mesh(new THREE.BoxGeometry(.14, 1.8, .14), M.refPost); post.position.y = .9;
      const board = new THREE.Mesh(new THREE.BoxGeometry(.95, .95, .1), [M.refPost, M.refPost, M.refPost, M.refPost, M.signFace, M.refPost]);
      board.position.y = 1.65;
      g.userData.board = board; g.add(post, board); g.visible = false; this.scene.add(g); return g;
    });

    // Checkpoint arches (500 m), 250 m mileposts & Personal Best waving flag
    this.gates = [0, 1].map(() => {
      const g = new THREE.Group();
      const postG = new THREE.BoxGeometry(.32, 4.4, .32);
      const l = new THREE.Mesh(postG, M.gatePost), r = new THREE.Mesh(postG, M.gatePost);
      l.position.set(-CFG.W - .45, 2.2, 0); r.position.set(CFG.W + .45, 2.2, 0);
      l.castShadow = r.castShadow = true;
      const ban = new THREE.Mesh(new THREE.BoxGeometry((CFG.W + .6) * 2, .75, .22), M.gateBanner);
      ban.position.set(0, 4.25, 0); ban.castShadow = true;
      const fl = new THREE.Mesh(new THREE.PlaneGeometry(1.1, .6), M.bestFlag); fl.position.set(-CFG.W - .45, 4.7, 0);
      const fr = new THREE.Mesh(new THREE.PlaneGeometry(1.1, .6), M.bestFlag); fr.position.set(CFG.W + .45, 4.7, 0);
      g.userData.flags = [fl, fr];
      g.add(l, r, ban, fl, fr); g.visible = false; this.scene.add(g); return g;
    });
    this.milePosts = [0, 1].map(() => {
      const g = new THREE.Group();
      const p = new THREE.Mesh(new THREE.BoxGeometry(.22, 1.5, .22), M.milePost); p.position.y = .75; p.castShadow = true;
      const cap = new THREE.Mesh(new THREE.BoxGeometry(.32, .35, .28), M.mileCap); cap.position.y = 1.45;
      g.add(p, cap); g.visible = false; this.scene.add(g); return g;
    });
    this.bestFlag = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(.06, .06, 3.3, 6), M.bestPole); pole.position.y = 1.65;
    const pen = new THREE.Mesh(new THREE.PlaneGeometry(1.5, .8), M.bestFlag); pen.position.set(.75, 2.85, 0);
    this.bestFlag.userData.pen = pen;
    this.bestFlag.add(pole, pen); this.bestFlag.visible = false; this.scene.add(this.bestFlag);

    // Atmospheric weather particles (leaves / snow / dust / fireflies / volcanic embers)
    this.wPos = new Float32Array(NWEATH * 3);
    for (let i = 0; i < NWEATH; i++) {
      this.wPos[i * 3] = (Math.random() - .5) * 44;
      this.wPos[i * 3 + 1] = Math.random() * 18;
      this.wPos[i * 3 + 2] = -Math.random() * 55;
    }
    const wg = new THREE.BufferGeometry(); wg.setAttribute("position", new THREE.BufferAttribute(this.wPos, 3));
    this.weatherPts = new THREE.Points(wg, M.weather); this.weatherPts.frustumCulled = false; this.scene.add(this.weatherPts);

    // Far scenery + GLSL Sky Dome following unshaken camera
    const far = this.far = new THREE.Group(); this.scene.add(far);
    this.sky = makeSkyDome(); far.add(this.sky.mesh);
    for (let i = 0; i < 12; i++) {
      const h = 115 + hash2(i, 3) * 95, m = new THREE.Mesh(new THREE.ConeGeometry(70 + hash2(i, 5) * 50, h, 5), M.far);
      m.position.set(-500 + i * 90 + hash2(i, 7) * 40, h / 2 - 10, -420 - hash2(i, 9) * 60); far.add(m);
    }
    this.clouds = [];
    for (let i = 0; i < 9; i++) {
      const m = new THREE.Mesh(new THREE.IcosahedronGeometry(14, 0), M.cloud); m.scale.set(1.8 + hash2(i, 1), .45, 1);
      m.position.set(-420 + i * 105, 120 + hash2(i, 2) * 50, -330 - hash2(i, 4) * 120);
      far.add(m); this.clouds.push(m);
    }
    this.sunMesh = new THREE.Mesh(new THREE.SphereGeometry(16, 12, 8), M.sun); this.sunMesh.position.set(-150, 150, -480); far.add(this.sunMesh);
    this.moonMesh = new THREE.Mesh(new THREE.SphereGeometry(13, 12, 8), M.moon); this.moonMesh.position.set(160, 155, -470); far.add(this.moonMesh);
    const sp = new Float32Array(140 * 3);
    for (let i = 0; i < 140; i++) {
      sp[i * 3] = (hash2(i, 11) - .5) * 850;
      sp[i * 3 + 1] = 85 + hash2(i, 13) * 240;
      sp[i * 3 + 2] = -360 - hash2(i, 17) * 180;
    }
    const sg = new THREE.BufferGeometry(); sg.setAttribute("position", new THREE.BufferAttribute(sp, 3));
    this.stars = new THREE.Points(sg, M.star); far.add(this.stars);
  }

  /** Dynamically scales pixel ratio & shadows when FPS guard detects slow hardware. */
  setDynamicQuality(tier) {
    this.dynTier = tier;
    const dpr = typeof window !== "undefined" ? (window.devicePixelRatio || 1) : 1;
    const maxDpr = tier === "low" ? 1 : tier === "med" ? 1.25 : 2;
    this.r.setPixelRatio(Math.min(dpr, maxDpr));
    const shadows = tier === "high" && !this.low;
    this.r.shadowMap.enabled = shadows; this.sunL.castShadow = shadows;
  }

  /** Interactive drag offset for Garage 3D inspection & Photo Mode. */
  dragOrbit(dx, dy) {
    this.orbitAng -= dx * .009;
    this.orbitPitch = clamp(this.orbitPitch + dy * .006, -.12, .95);
  }
  zoomOrbit(delta) { this.orbitZoom = clamp(this.orbitZoom + delta * .003, 2.4, 7.5); }

  /** Captures an immediate crisp PNG DataURL of the current 3D frame for Photo Mode. */
  capturePng(sim, reduced = false) {
    this.render(sim, 0, 0, reduced, true);
    return this.r.domElement.toDataURL("image/png");
  }

  /** Starts a new trail: resets every pooled object and configures quality/shadows. */
  setTrack(track, quality, bestDist = 0, camMode = "chase", ghostData = [], ghostSameSeed = true) {
    this.track = track; this.cp = null; this.low = quality === "low";
    this.bestDist = bestDist; this.camMode = camMode; this.ghostData = ghostData || []; this.ghostSameSeed = ghostSameSeed !== false;
    this.setDynamicQuality(this.low ? "low" : this.dynTier === "low" ? "high" : this.dynTier);
    this.chunks.forEach(ch => { ch.idx = NaN; });
    for (const m of [...this.om.values(), ...this.fm.values(), ...this.pm.values()]) this.scene.remove(m);
    this.om.clear(); this.fm.clear(); this.pm.clear();
    for (let i = 0; i < NTREE; i++) { this.ts[i] = -35 + i * SPAN / NTREE; this.tc[i] = 0; this.placeTree(i); }
    for (let i = 0; i < NSHRUB; i++) { this.ss[i] = -25 + i * SPAN / NSHRUB; this.sc[i] = 0; this.placeShrub(i); }
    for (let i = 0; i < NFLOWER; i++) { this.fs[i] = -15 + i * SPAN / NFLOWER; this.fc[i] = 0; this.placeFlower(i); }
    for (let i = 0; i < NMESA; i++) { this.ms[i] = -20 + i * SPAN / NMESA; this.mc[i] = 0; this.placeMesa(i); }
    for (let i = 0; i < NLAVA; i++) { this.ls[i] = -20 + i * SPAN / NLAVA; this.lc[i] = 0; this.placeLava(i); }
    for (let i = 0; i < NREF; i++) { this.rs[i] = -10 + i * (SPAN / NREF); this.placeRef(i); }
    this.trunks.instanceMatrix.needsUpdate = this.leaves.instanceMatrix.needsUpdate = this.leavesTop.instanceMatrix.needsUpdate = true;
    this.shrubs.instanceMatrix.needsUpdate = this.flowers.instanceMatrix.needsUpdate = this.mesas.instanceMatrix.needsUpdate = true;
    this.lavas.instanceMatrix.needsUpdate = this.refPosts.instanceMatrix.needsUpdate = this.refCaps.instanceMatrix.needsUpdate = true;
  }
  resize(w, h) { this.r.setSize(w, h, false); this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); }

  placeTree(i) {
    const tr = this.track, s = this.ts[i], n = this.tc[i], d = this.dummy;
    if ((this.low && i % 2) || s >= 2950 && i % 3 !== 0) {
      d.position.set(0, -999, 0); d.scale.setScalar(0); d.updateMatrix();
      this.trunks.setMatrixAt(i, d.matrix); this.leaves.setMatrixAt(i, d.matrix); this.leavesTop.setMatrixAt(i, d.matrix); return;
    }
    const side = hash2(i, n) < .5 ? -1 : 1, x = tr.center(s) + side * (CFG.W + 3.2 + hash2(n, i + 9) * (HALF - 9)), y = tr.terrain(x, s), sc = .8 + hash2(i, n + 3) * .95;
    d.rotation.set(0, hash2(i, n + 5) * 6, 0); d.scale.setScalar(sc);
    d.position.set(x, y + .9 * sc, -s); d.updateMatrix(); this.trunks.setMatrixAt(i, d.matrix);
    d.position.y = y + 2.4 * sc; d.updateMatrix(); this.leaves.setMatrixAt(i, d.matrix);
    d.position.y = y + 3.9 * sc; d.updateMatrix(); this.leavesTop.setMatrixAt(i, d.matrix);
  }
  placeShrub(i) {
    const tr = this.track, s = this.ss[i], n = this.sc[i], d = this.dummy;
    if (this.low && i % 2) { d.position.set(0, -999, 0); d.scale.setScalar(0); d.updateMatrix(); this.shrubs.setMatrixAt(i, d.matrix); return; }
    const side = hash2(i + 31, n) < .5 ? -1 : 1, x = tr.center(s) + side * (CFG.W + 1.5 + hash2(n + 4, i) * 6), y = tr.terrain(x, s), sc = .5 + hash2(i, n + 12) * .7;
    d.rotation.set(hash2(i, n), hash2(i, n + 2) * 6, 0); d.scale.set(sc * 1.2, sc * .75, sc);
    d.position.set(x, y + .25 * sc, -s); d.updateMatrix(); this.shrubs.setMatrixAt(i, d.matrix);
  }
  placeFlower(i) {
    const tr = this.track, s = this.fs[i], n = this.fc[i], d = this.dummy;
    if (s > 680 || (this.low && i % 2)) { d.position.set(0, -999, 0); d.scale.setScalar(0); d.updateMatrix(); this.flowers.setMatrixAt(i, d.matrix); return; }
    const side = hash2(i + 53, n) < .5 ? -1 : 1, x = tr.center(s) + side * (CFG.W + .9 + hash2(n + 2, i) * 3.8), y = tr.terrain(x, s), sc = .6 + hash2(i, n + 8) * .8;
    d.rotation.set(0, hash2(i, n) * 6, 0); d.scale.setScalar(sc);
    d.position.set(x, y + .22 * sc, -s); d.updateMatrix(); this.flowers.setMatrixAt(i, d.matrix);
  }
  placeMesa(i) {
    const tr = this.track, s = this.ms[i], n = this.mc[i], d = this.dummy;
    if (s < 1200 || (this.low && i % 2)) { d.position.set(0, -999, 0); d.scale.setScalar(0); d.updateMatrix(); this.mesas.setMatrixAt(i, d.matrix); return; }
    const side = hash2(i + 71, n) < .5 ? -1 : 1;
    const x = tr.center(s) + side * (CFG.W + 14 + hash2(n, i + 17) * (HALF - 18));
    const y = tr.terrain(x, s), sx = .75 + hash2(i, n + 6) * .8, sy = .7 + hash2(i, n + 8) * .9;
    d.rotation.set(0, hash2(i, n + 2) * 6, 0); d.scale.set(sx, sy, sx);
    d.position.set(x, y + 6.5 * sy, -s); d.updateMatrix(); this.mesas.setMatrixAt(i, d.matrix);
  }
  placeLava(i) {
    const tr = this.track, s = this.ls[i], n = this.lc[i], d = this.dummy;
    if (s < 2850 || (this.low && i % 2)) { d.position.set(0, -999, 0); d.scale.setScalar(0); d.updateMatrix(); this.lavas.setMatrixAt(i, d.matrix); return; }
    const side = hash2(i + 89, n) < .5 ? -1 : 1;
    const x = tr.center(s) + side * (CFG.W + 2.8 + hash2(n + 5, i) * 9), y = tr.terrain(x, s);
    d.rotation.set(Math.atan(tr.slope(s)), (hash2(i, n) - .5) * .6, 0);
    d.scale.set(.8 + hash2(i, n + 2) * 1.1, 1, .8 + hash2(i, n + 4) * 1.2);
    d.position.set(x, y + .12, -s); d.updateMatrix(); this.lavas.setMatrixAt(i, d.matrix);
  }
  placeRef(i) {
    const tr = this.track, s = this.rs[i], d = this.dummy;
    if (s < 90 || (this.low && i % 2)) {
      d.position.set(0, -999, 0); d.scale.setScalar(0); d.updateMatrix();
      this.refPosts.setMatrixAt(i, d.matrix); this.refCaps.setMatrixAt(i, d.matrix); return;
    }
    const bend = tr.center(s + 10) - 2 * tr.center(s) + tr.center(s - 10);
    const side = Math.abs(bend) > .08 ? (bend > 0 ? -1 : 1) : (i % 2 === 0 ? -1 : 1);
    const x = tr.center(s) + side * (CFG.W + .55), y = tr.surfaceY(s, side * CFG.W);
    d.rotation.set(0, 0, 0); d.scale.setScalar(1);
    d.position.set(x, y + .5, -s); d.updateMatrix(); this.refPosts.setMatrixAt(i, d.matrix);
    d.position.set(x, y + 1.04, -s); d.updateMatrix(); this.refCaps.setMatrixAt(i, d.matrix);
  }

  /** Rewrites one terrain chunk with analytical normals, banked berms, tiled dirt UVs, and dark trail shoulders. */
  rebuild(ch, idx) {
    const tr = this.track, s0 = idx * CFG.CHUNK, bio = this.tmp; mixBio(Math.max(0, s0), bio);
    let p = 0, q = 0;
    for (let r = 0; r <= ROWS; r++) {
      const s = s0 + r / ROWS * CFG.CHUNK, cx = tr.center(s);
      for (let c = 0; c <= COLS; c++) {
        const t = c / COLS * 2 - 1, u = Math.sign(t) * HALF * Math.pow(Math.abs(t), 1.8), x = cx + u;
        const h = tr.terrain(x, s);
        ch.pos[p] = x; ch.pos[p + 1] = h; ch.pos[p + 2] = -s;
        const nx = tr.terrain(x - .5, s) - tr.terrain(x + .5, s);
        const nz = tr.terrain(x, s + .5) - tr.terrain(x, s - .5);
        const invL = 1 / Math.hypot(nx, 1, nz);
        ch.norm[p] = nx * invL; ch.norm[p + 1] = invL; ch.norm[p + 2] = nz * invL;
        ch.uv[q] = u * .18; ch.uv[q + 1] = s * .14;

        const k = .94 + hash2(c + idx * 57, r) * .12, au = Math.abs(u);
        if (au <= CFG.W) {
          ch.col[p] = bio.trail.r * k; ch.col[p + 1] = bio.trail.g * k; ch.col[p + 2] = bio.trail.b * k;
        } else if (au <= CFG.W + .7) {
          ch.col[p] = bio.trail.r * .72 * k; ch.col[p + 1] = bio.trail.g * .72 * k; ch.col[p + 2] = bio.trail.b * .72 * k;
        } else {
          ch.col[p] = bio.ground.r * k; ch.col[p + 1] = bio.ground.g * k; ch.col[p + 2] = bio.ground.b * k;
        }
        p += 3; q += 2;
      }
    }
    ch.g.attributes.position.needsUpdate = true;
    ch.g.attributes.normal.needsUpdate = true;
    ch.g.attributes.color.needsUpdate = true;
    ch.g.attributes.uv.needsUpdate = true;
    ch.idx = idx;
  }

  _makeObstacleMesh(o) {
    const tr = this.track, G = this.geo, M = this.mats, yaw = Math.atan2(-(tr.center(o.s + 1) - tr.center(o.s - 1)) / 2, 1);
    const sy = tr.surfaceY(o.s, o.u);
    let m;
    if (o.type === "ramp") {
      m = new THREE.Group();
      const body = new THREE.Mesh(G.ramp, M.ramp); body.castShadow = true; body.receiveShadow = true;
      const stripe = new THREE.Mesh(G.rampStripe, M.rampStripe);
      stripe.rotation.x = -Math.PI / 2 + Math.atan2(.75, 3); stripe.position.set(0, .41, 0);
      m.add(body, stripe); m.rotation.set(0, yaw, 0);
      m.position.set(tr.center(o.s) + o.u, sy, -o.s);
    } else if (o.type === "log") {
      m = new THREE.Group();
      const cyl = new THREE.Mesh(G.log, M.log); cyl.rotation.z = Math.PI / 2; cyl.castShadow = true; cyl.receiveShadow = true;
      const capL = new THREE.Mesh(G.logCap, M.logCap); capL.rotation.y = -Math.PI / 2; capL.position.x = -1.31;
      const capR = new THREE.Mesh(G.logCap, M.logCap); capR.rotation.y = Math.PI / 2; capR.position.x = 1.31;
      m.add(cyl, capL, capR); m.rotation.set(0, yaw, 0);
      m.position.set(tr.center(o.s) + o.u, sy + .3, -o.s);
    } else if (o.type === "arch") {
      m = new THREE.Group();
      const pL = new THREE.Mesh(G.archPost, M.trunk); pL.position.set(-o.w / 2, 1.0, 0); pL.castShadow = true;
      const pR = new THREE.Mesh(G.archPost, M.trunk); pR.position.set(o.w / 2, 1.0, 0); pR.castShadow = true;
      const beam = new THREE.Mesh(G.archBeam, M.log); beam.rotation.z = Math.PI / 2; beam.position.set(0, 1.56, 0); beam.castShadow = true;
      const warn = new THREE.Mesh(G.archWarn, M.archWarn); warn.position.set(0, 1.24, 0);
      m.add(pL, pR, beam, warn); m.rotation.set(0, yaw, 0);
      m.position.set(tr.center(o.s) + o.u, sy, -o.s);
    } else if (o.type === "slider") {
      m = new THREE.Mesh(G.rock, M.slider);
      m.castShadow = true; m.receiveShadow = true; m.scale.set(1.05, 1.05, 1.05);
      m.position.set(tr.center(o.s) + o.u, sy + .5, -o.s);
      m.userData.obs = o;
    } else {
      m = new THREE.Mesh(o.type === "boulder" ? G.boulder : G.rock, M.rock);
      m.castShadow = true; m.receiveShadow = true;
      m.rotation.set(o.id, o.id * 2, 0);
      if (o.type === "boulder") m.scale.set(1.3, 1.15, 1.05); else m.scale.set(1.1, 1.18, 1.05);
      m.position.set(tr.center(o.s) + o.u, sy + (o.type === "boulder" ? .55 : .42), -o.s);
    }
    m.userData.s = o.s;
    return m;
  }

  _makeFeatureMesh(f) {
    const tr = this.track, G = this.geo, M = this.mats;
    const yaw = Math.atan2(-(tr.center(f.s + 1) - tr.center(f.s - 1)) / 2, 1);
    const pitch = Math.atan(tr.slope(f.s)), sy = tr.surfaceY(f.s, f.u);
    const grp = new THREE.Group(); grp.rotation.order = "YXZ";
    if (f.type === "mud") {
      const base = new THREE.Mesh(G.mud, M.mud); base.rotation.x = -Math.PI / 2; base.scale.set(f.w * .52, f.d * .52, 1);
      const core = new THREE.Mesh(G.mud, M.mudCore); core.rotation.x = -Math.PI / 2; core.position.y = .02; core.scale.set(f.w * .34, f.d * .36, 1);
      grp.add(base, core);
      grp.position.set(tr.center(f.s) + f.u, sy + .04, -f.s);
      grp.rotation.set(pitch, yaw, 0);
    } else if (f.type === "pad") {
      const strip = new THREE.Mesh(G.pad, M.pad); strip.rotation.x = -Math.PI / 2;
      const rl = new THREE.Mesh(G.padRail, M.padRail); rl.position.set(-.96, .06, 0);
      const rr = new THREE.Mesh(G.padRail, M.padRail); rr.position.set(.96, .06, 0);
      grp.add(strip, rl, rr);
      grp.position.set(tr.center(f.s) + f.u, sy + .05, -f.s);
      grp.rotation.set(pitch, yaw, 0);
    } else if (f.type === "bridge") {
      const creek = new THREE.Mesh(G.water, M.water); creek.rotation.x = -Math.PI / 2; creek.position.set(-f.u, .02, 0);
      const deck = new THREE.Mesh(G.bridgeDeck, M.bridgeDeck); deck.position.y = .16; deck.receiveShadow = true; deck.castShadow = true;
      const rl = new THREE.Mesh(G.bridgeRail, M.bridgeRail); rl.position.set(-f.w / 2, .45, 0); rl.castShadow = true;
      const rr = new THREE.Mesh(G.bridgeRail, M.bridgeRail); rr.position.set(f.w / 2, .45, 0); rr.castShadow = true;
      grp.add(creek, deck, rl, rr);
      grp.position.set(tr.center(f.s) + f.u, sy + .02, -f.s);
      grp.rotation.set(pitch, yaw, 0);
    } else if (f.type === "skinny") {
      const deck = new THREE.Mesh(G.skinnyDeck, M.skinnyDeck); deck.position.y = .26; deck.receiveShadow = true; deck.castShadow = true;
      const eL = new THREE.Mesh(G.skinnyEdge, M.skinnyEdge); eL.position.set(-f.w / 2, .27, 0);
      const eR = new THREE.Mesh(G.skinnyEdge, M.skinnyEdge); eR.position.set(f.w / 2, .27, 0);
      grp.add(deck, eL, eR);
      [-4.5, 0, 4.5].forEach(z => {
        const post = new THREE.Mesh(G.skinnyPost, M.bridgeRail); post.position.set(0, -.05, z); grp.add(post);
      });
      grp.position.set(tr.center(f.s) + f.u, sy, -f.s);
      grp.rotation.set(pitch, yaw, 0);
    }
    grp.userData.s = f.s;
    return grp;
  }

  _makePickupMesh(p) {
    const G = this.geo, M = this.mats;
    if (p.k === "shield") {
      const grp = new THREE.Group();
      grp.add(new THREE.Mesh(G.shield, M.shield), new THREE.Mesh(G.shieldRing, M.shield));
      return grp;
    }
    const m = new THREE.Mesh(p.k === "boost" ? G.boost : G.nut, p.k === "boost" ? M.boost : M.gold);
    if (p.k === "gold") m.scale.setScalar(1.7);
    if (p.k === "boost") m.scale.set(1.15, 1.45, 1.15);
    return m;
  }

  _updateGhost(sim) {
    const gd = this.ghostData, tr = this.track;
    if (!gd || gd.length < 3 || this.orbit || sim.t <= 0) { this.ghost.visible = false; return; }
    let i = 0;
    while (i < gd.length - 2 && gd[i + 1][0] < sim.t) i++;
    const a = gd[i], b = gd[i + 1];
    if (sim.t > b[0] + 1) { this.ghost.visible = false; return; }
    const f = b[0] > a[0] ? clamp((sim.t - a[0]) / (b[0] - a[0]), 0, 1) : 0;
    const gs = lerp(a[1], b[1], f), gu = lerp(a[2], b[2], f);
    if (Math.abs(gs - sim.s) > CFG.VIEW || gs < sim.s - 18) { this.ghost.visible = false; return; }
    const gy = this.ghostSameSeed ? Math.max(tr.surfaceY(gs, gu), lerp(a[3], b[3], f)) : tr.surfaceY(gs, gu);
    const dx = (tr.center(gs + 1) - tr.center(gs - 1)) / 2;
    this.ghost.visible = true;
    this.ghost.position.set(tr.center(gs) + gu, gy, -gs);
    this.ghost.rotation.set(Math.atan(tr.slope(gs)) * .8, Math.atan2(-dx, 1), 0);
  }

  _updateRivals(sim, dt) {
    const tr = this.track, rvs = sim.rivals || [];
    this.rivalMeshes.forEach((rm, i) => {
      const rv = rvs[i];
      if (!rv || this.orbit || rv.s < sim.s - 18 || rv.s > sim.s + CFG.VIEW) { rm.visible = false; return; }
      rm.visible = true;
      rm.userData.jersey.color.setHex(rv.color); rm.userData.glow.color.setHex(rv.color);
      rm.position.set(tr.center(rv.s) + rv.u, rv.y, -rv.s);
      const dx = (tr.center(rv.s + 1) - tr.center(rv.s - 1)) / 2 + rv.uv / Math.max(rv.v, 6) * .5;
      rm.rotation.set(Math.atan(tr.slope(rv.s)) * .9, Math.atan2(-dx, 1), -rv.uv * .045);
      const sp = rv.v * dt / .35;
      rm.userData.wheels.forEach(w => { w.rotation.x -= sp; });
    });
  }

  sync(sim, dt, frozen = false) {
    const tr = this.track, s = sim.s, lo = s - 18, hi = s + CFG.VIEW + 10;
    for (const o of tr.obs) if (o.s > lo && o.s < hi && !this.om.has(o.id)) {
      const m = this._makeObstacleMesh(o); this.scene.add(m); this.om.set(o.id, m);
    }
    for (const f of tr.feat) if (f.s > lo - 8 && f.s < hi && !this.fm.has(f.id)) {
      const m = this._makeFeatureMesh(f); this.scene.add(m); this.fm.set(f.id, m);
    }
    const activePick = new Map();
    for (const p of tr.pick) if (p.s > lo && p.s < hi && !sim.picked.has(p.id)) {
      activePick.set(p.id, p);
      if (!this.pm.has(p.id)) {
        const m = this._makePickupMesh(p); m.userData.s = p.s; this.scene.add(m); this.pm.set(p.id, m);
      }
    }
    for (const [id, m] of this.om) {
      if (m.userData.s < lo - 12) { this.scene.remove(m); this.om.delete(id); }
      else if (m.userData.obs) {
        // Animate rolling rockslide boulder laterally across trail
        const o = m.userData.obs, nu = Track.sliderU(o, sim.t);
        m.position.set(tr.center(o.s) + nu, tr.surfaceY(o.s, nu) + .5, -o.s);
        m.rotation.z = -nu * 1.4; if (!frozen) m.rotation.x += dt * 1.6;
      }
    }
    for (const [id, m] of this.fm) if (m.userData.s < lo - 18) { this.scene.remove(m); this.fm.delete(id); }
    for (const [id, m] of this.pm) {
      const p = activePick.get(id);
      if (!p || m.userData.s < lo - 10 || sim.picked.has(id)) {
        this.scene.remove(m); this.pm.delete(id);
      } else {
        m.userData.s = p.s;
        m.position.set(tr.center(p.s) + p.u, tr.surfaceY(p.s, p.u) + p.y + Math.sin(this.time * 4 + id) * .08, -p.s);
        if (!frozen) m.rotation.y += dt * (p.k === "shield" ? 4.2 : 3);
      }
    }
    // Checkpoint arches (500 m) with waving flags
    const gBase = Math.max(CFG.CHECKPOINT, Math.floor(s / CFG.CHECKPOINT) * CFG.CHECKPOINT);
    this.gates.forEach((g, idx) => {
      const gs = gBase + idx * CFG.CHECKPOINT;
      if (gs > lo && gs < hi) {
        g.visible = true; g.position.set(tr.center(gs), tr.height(gs), -gs);
        g.rotation.y = Math.atan2(-(tr.center(gs + 1) - tr.center(gs - 1)) / 2, 1);
        const wave = Math.sin(this.time * 6 + idx) * .25;
        g.userData.flags.forEach(fl => { fl.rotation.y = wave; });
      } else g.visible = false;
    });
    // 250 m mileposts
    const mBase = Math.max(250, Math.floor(s / 250) * 250);
    this.milePosts.forEach((mp, idx) => {
      const ms = mBase + idx * 250;
      if (ms % CFG.CHECKPOINT !== 0 && ms > lo && ms < hi) {
        mp.visible = true; mp.position.set(tr.center(ms) - CFG.W - .7, tr.surfaceY(ms, -CFG.W), -ms);
      } else mp.visible = false;
    });
    // Curve-warning chevron signs before sharp lateral bends
    const cStep = 45, cBase = Math.max(135, Math.floor(s / cStep) * cStep);
    this.curveSigns.forEach((sg, idx) => {
      const cs = cBase + idx * cStep;
      const bend = tr.center(cs + 12) - 2 * tr.center(cs) + tr.center(cs - 12);
      if (cs > lo && cs < hi && Math.abs(bend) > .24) {
        const outSide = bend > 0 ? -1 : 1;
        sg.visible = true;
        sg.position.set(tr.center(cs) + outSide * (CFG.W + 1.05), tr.surfaceY(cs, outSide * CFG.W), -cs);
        sg.rotation.y = Math.atan2(-(tr.center(cs + 1) - tr.center(cs - 1)) / 2, 1);
        sg.userData.board.scale.x = bend > 0 ? 1 : -1;
      } else sg.visible = false;
    });
    // Personal Best waving flag
    if (this.bestDist >= 100 && this.bestDist > lo && this.bestDist < hi) {
      this.bestFlag.visible = true;
      this.bestFlag.position.set(tr.center(this.bestDist) + CFG.W + .4, tr.surfaceY(this.bestDist, CFG.W), -this.bestDist);
      this.bestFlag.userData.pen.rotation.y = Math.sin(this.time * 7) * .28;
    } else this.bestFlag.visible = false;
  }

  _updateWeather(sim, dt, reduced) {
    const M = this.mats.weather, kind = this.bio.weather || "leaf";
    if (reduced) { this.weatherPts.visible = false; return; }
    this.weatherPts.visible = true;
    const count = this.low ? Math.floor(NWEATH / 2) : NWEATH;
    if (kind === "snow") { M.color.setHex(0xffffff); M.size = .38; M.opacity = .84; }
    else if (kind === "firefly") { M.color.setHex(0x88ffaa); M.size = .48; M.opacity = .9; }
    else if (kind === "ember") { M.color.setHex(0xff6b24); M.size = .46; M.opacity = .92; }
    else if (kind === "dust") { M.color.setHex(0xffd29a); M.size = .32; M.opacity = .6; }
    else { M.color.setHex(0xdaf0a8); M.size = .3; M.opacity = .55; }
    const cx = this.cp ? this.cp.x : 0, cy = this.cp ? this.cp.y : sim.y, cz = this.cp ? this.cp.z : -sim.s;
    const fall = kind === "snow" ? 3.5 : kind === "ember" ? -2.2 : kind === "firefly" ? -.45 : 1.1;
    for (let i = 0; i < NWEATH; i++) {
      const j = i * 3;
      if (i >= count) { this.wPos[j + 1] = -9999; continue; }
      this.wPos[j] += Math.sin(this.time * 1.5 + i) * dt * (kind === "firefly" || kind === "ember" ? 1.8 : .9);
      this.wPos[j + 1] -= fall * dt;
      this.wPos[j + 2] += (sim.v * .35) * dt;
      if (this.wPos[j + 1] < cy - 3 || this.wPos[j + 1] > cy + 20 || this.wPos[j + 2] > cz + 4 || this.wPos[j + 2] < cz - 58 || Math.abs(this.wPos[j] - cx) > 26) {
        this.wPos[j] = cx + (Math.random() - .5) * 42;
        this.wPos[j + 1] = cy + (kind === "firefly" || kind === "ember" ? Math.random() * 5 : 6 + Math.random() * 13);
        this.wPos[j + 2] = cz - 8 - Math.random() * 48;
      }
    }
    this.weatherPts.geometry.attributes.position.needsUpdate = true;
  }

  /** Chase / Action / Helmet camera modes + interactive Draggable Orbit (Garage & Photo Mode). */
  follow(sim, dt, sh, reduced) {
    const tr = this.track, s = sim.s;
    if (this.orbit) {
      if (!this.orbitDrag) this.orbitAng += dt * .44;
      const bx = tr.center(s) + sim.u, by = sim.y + .95, bz = -s;
      const rad = this.orbitZoom, cp = Math.cos(this.orbitPitch), sp = Math.sin(this.orbitPitch);
      const tx = bx + Math.sin(this.orbitAng) * rad * cp;
      const ty = by + .55 + rad * sp;
      const tz = bz + Math.cos(this.orbitAng) * rad * cp;
      if (!this.cp) this.cp = new THREE.Vector3(tx, ty, tz);
      const k = Math.min(1, dt * 8);
      this.cp.x += (tx - this.cp.x) * k; this.cp.y += (ty - this.cp.y) * k; this.cp.z += (tz - this.cp.z) * k;
      this.cam.position.copy(this.cp);
      this.cam.lookAt(bx, by + .12, bz);
      this.cam.fov = 50; this.cam.updateProjectionMatrix();
      return;
    }
    if (this.camMode === "helmet") {
      const hx = tr.center(s) + sim.u, hy = sim.y + (sim.tuck ? 1.38 : 1.82);
      if (!this.cp) this.cp = new THREE.Vector3(hx, hy, -s);
      this.cp.set(hx, hy, -s);
      this.cam.position.set(hx + (Math.random() - .5) * sh * .4, hy + (Math.random() - .5) * sh * .4, -s + .1);
      this.cam.lookAt(tr.center(s + 14) + sim.u * 1.05, tr.surfaceY(s + 14, sim.u * 1.05) + 1.05, -(s + 14));
      this.cam.fov = 72 + Math.min(16, Math.max(0, (sim.v - 12) * .65)) + (sim.boost > 0 ? 5 : 0);
    } else {
      const close = this.camMode === "action", back = close ? 5.2 : 7.5, hOff = close ? 2.15 : 2.8;
      const sb = s - back, tx = tr.center(sb) + sim.u * .75, ty = Math.max(tr.height(sb) + hOff, sim.y + (close ? 1.75 : 2.2));
      if (!this.cp) this.cp = new THREE.Vector3(tx, ty, -sb);
      const k = Math.min(1, dt * (close ? 7 : 5));
      this.cp.x += (tx - this.cp.x) * k; this.cp.y += (ty - this.cp.y) * k; this.cp.z = -sb;
      this.cam.position.set(this.cp.x + (Math.random() - .5) * sh, this.cp.y + (Math.random() - .5) * sh, this.cp.z);
      this.cam.lookAt(tr.center(s + 10) + sim.u * .9, Math.max(sim.y, tr.height(s + 10)) + 1.1, -(s + 10));
      const wantRoll = reduced ? 0 : clamp(-sim.uv * .014 + tr.bank(s) * .45, -.11, .11);
      this.camRoll += (wantRoll - this.camRoll) * Math.min(1, dt * 6);
      this.cam.rotateZ(this.camRoll);
      this.cam.fov = (close ? 66 : 62) + Math.min(16, Math.max(0, (sim.v - 12) * .68)) + ((sim.boost > 0 || sim.flow) && !reduced ? 5.5 : 0);
    }
    this.cam.updateProjectionMatrix();
  }

  render(sim, dt, sh, reduced = false, frozen = false) {
    const animDt = frozen ? 0 : dt;
    this.time += animDt;
    const tr = this.track, s = sim.s, B = this.bio, M = this.mats;
    mixBio(Math.max(0, s), B);
    this.scene.background.copy(B.sky); this.scene.fog.color.copy(B.fog);

    // Update GLSL sky dome uniforms + drift clouds gently
    this.sky.uniforms.uTop.value.copy(B.skyTop);
    this.sky.uniforms.uHorizon.value.copy(B.skyBot);
    this.sky.uniforms.uSunCol.value.copy(B.sun);
    this.sky.uniforms.uAurora.value = reduced ? 0 : B.aurora;
    this.sky.uniforms.uTime.value = this.time;
    if (!reduced && !frozen) this.clouds.forEach((c, i) => { c.position.x = ((c.position.x + animDt * (2.5 + (i % 3)) + 520) % 1040) - 520; });

    M.leaf.color.copy(B.tree); M.shrub.color.copy(B.tree).lerp(B.ground, .4);
    const alpineSnow = clamp(1 - Math.abs(s - 980) / 420, 0, 1);
    M.leafTop.color.copy(B.tree).lerp(SNOW_COL, alpineSnow * .85);
    M.rock.color.copy(B.rock).lerp(SNOW_COL, alpineSnow * .28);
    M.mesa.color.copy(B.rock).lerp(B.ground, .35);
    M.far.color.copy(B.rock).lerp(B.fog, .4); M.sun.color.copy(B.sun);
    this.hemi.intensity = 1.15 - B.dark * .5; this.sunL.intensity = 1.45 - B.dark * .75;
    this.rimL.color.copy(s > 2800 ? REF_LAVA : B.aurora > .3 ? REF_NIGHT : B.sun);
    this.rimL.intensity = .48 + (sim.flow ? .35 : 0);

    // Twilight stars, moon, volcanic pulse & glowing reflector post tint
    const night = clamp((B.dark - .25) / .6, 0, 1);
    const volcanic = clamp((s - 2800) / 300, 0, 1);
    M.star.opacity = night * (1 - volcanic * .7) * .92;
    M.moon.opacity = night * (1 - volcanic) * .95;
    this.sunMesh.visible = night < .9 || volcanic > .4;
    M.refCap.color.copy(REF_DAY).lerp(REF_NIGHT, night).lerp(REF_LAVA, volcanic);
    if (volcanic > .05) {
      const glow = .85 + Math.sin(this.time * 4.5) * .15;
      M.lava.color.setRGB(1 * glow, .32 * glow, .08 * glow);
    }

    if (this.chevTex && !reduced && !frozen) this.chevTex.offset.y = (this.chevTex.offset.y - animDt * 1.4) % 1;

    const rx = tr.center(s) + sim.u;
    this.sunL.target.position.set(rx, sim.y, -s);
    this.sunL.position.set(rx - 26, sim.y + 48, -s + 22);

    const gy = tr.surfaceY(s, sim.u) + (sim.onSkinny ? .34 : sim.onBridge ? .24 : 0);
    const alt = Math.max(0, sim.y - gy), shScale = clamp(1 - alt * .12, .4, 1);
    this.shadow.position.set(rx, gy + .05, -s);
    this.shadow.rotation.set(-Math.PI / 2 + Math.atan(tr.slope(s)), 0, 0);
    this.shadow.scale.set(shScale, shScale * 1.45, 1);
    M.shadow.opacity = clamp(.38 - alt * .06, .1, .38);

    const first = Math.floor((s - CFG.CHUNK * 1.5) / CFG.CHUNK);
    this.chunks.forEach((ch, j) => { const want = first + (((j - first) % NCH) + NCH) % NCH; if (ch.idx !== want) this.rebuild(ch, want); });
    let dT = false, dS = false, dF = false, dM = false, dL = false, dR = false;
    for (let i = 0; i < NTREE; i++) if (this.ts[i] < s - 35) { this.ts[i] += SPAN; this.tc[i]++; this.placeTree(i); dT = true; }
    if (dT) this.trunks.instanceMatrix.needsUpdate = this.leaves.instanceMatrix.needsUpdate = this.leavesTop.instanceMatrix.needsUpdate = true;
    for (let i = 0; i < NSHRUB; i++) if (this.ss[i] < s - 25) { this.ss[i] += SPAN; this.sc[i]++; this.placeShrub(i); dS = true; }
    if (dS) this.shrubs.instanceMatrix.needsUpdate = true;
    for (let i = 0; i < NFLOWER; i++) if (this.fs[i] < s - 15) { this.fs[i] += SPAN; this.fc[i]++; this.placeFlower(i); dF = true; }
    if (dF) this.flowers.instanceMatrix.needsUpdate = true;
    for (let i = 0; i < NMESA; i++) if (this.ms[i] < s - 25) { this.ms[i] += SPAN; this.mc[i]++; this.placeMesa(i); dM = true; }
    if (dM) this.mesas.instanceMatrix.needsUpdate = true;
    for (let i = 0; i < NLAVA; i++) if (this.ls[i] < s - 25) { this.ls[i] += SPAN; this.lc[i]++; this.placeLava(i); dL = true; }
    if (dL) this.lavas.instanceMatrix.needsUpdate = true;
    for (let i = 0; i < NREF; i++) if (this.rs[i] < s - 15) { this.rs[i] += SPAN; this.placeRef(i); dR = true; }
    if (dR) this.refPosts.instanceMatrix.needsUpdate = this.refCaps.instanceMatrix.needsUpdate = true;

    this.sync(sim, animDt, frozen);
    this._updateGhost(sim);
    this._updateRivals(sim, animDt);
    this.follow(sim, dt, sh, reduced);
    this._updateWeather(sim, animDt, reduced);
    this.far.position.set(this.cp.x, this.cp.y - 25, this.cp.z);
    this.r.render(this.scene, this.cam);
  }
}
