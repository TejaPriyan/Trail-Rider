// The trail: seeded deterministic centre line, banked berms, height profile, obstacles, features and pickups. Pure maths.
import { CFG } from "./config.js";
import { rng, lerp, clamp } from "./util.js";
export class Track {
  constructor(seed) {
    this.seed = seed; const r = rng(seed);
    this.ph = [r() * 6.28, r() * 6.28, r() * 6.28, r() * 6.28];
    this.r = rng(seed ^ 0x5bd1e995);
    this.obs = []; this.feat = []; this.pick = []; this.nextS = 130; this.lastU = 0; this.id = 0;
  }
  /** Lateral position of the trail centre. Straight for the first 90 m, then it starts to wind. */
  center(s) { const a = clamp((s - 90) / 500, 0, 1); return a * (9 * Math.sin(s / 70 + this.ph[0]) + 3.5 * Math.sin(s / 29 + this.ph[1])); }
  /** Subtle inward berm banking on corners (slope dy/du across trail width). */
  bank(s) {
    const bend = this.center(s + 8) - 2 * this.center(s) + this.center(s - 8);
    return clamp(-bend * .18, -.08, .08);
  }
  /** Trail height: an average downhill with rolling bumps that grow with distance. */
  height(s) { const k = Math.min(1, .25 + s / 1500); return -.075 * s + k * (2.6 * Math.sin(s / 26 + this.ph[2]) + 1.3 * Math.sin(s / 11 + this.ph[3])); }
  /** Surface height directly on the banked trail at lateral offset `u`. */
  surfaceY(s, u = 0) { return this.height(s) + clamp(u, -CFG.W, CFG.W) * this.bank(s); }
  slope(s) { return this.height(s + .5) - this.height(s - .5); }
  curve(s) { return this.height(s + 1) - 2 * this.height(s) + this.height(s - 1); }
  /** Terrain height at world x: banked cleanly across the trail, rising into mountain walls on both sides. */
  terrain(x, s) {
    const u = x - this.center(s), b = this.bank(s), d = Math.abs(u) - CFG.W;
    const h = this.height(s) + clamp(u, -CFG.W, CFG.W) * b;
    return d <= 0 ? h : h + Math.pow(d, 1.35) * .18 + Math.sin(x * .35 + s * .12) * Math.min(1, d / 8) * .9;
  }
  /** Deterministic lateral position of a rolling rockslide boulder at simulation time `t`. */
  static sliderU(o, t) {
    return clamp(o.u0 + Math.sin(t * o.spd + o.ph) * 1.65, -CFG.W + 1.15, CFG.W - 1.15);
  }
  /** Generates obstacles, surface features and pickups up to distance `upTo`.
   *  Fair by construction: empty opening, >= 28 m spacing between obstacles, reachable lateral steps. */
  ensure(upTo) {
    const r = this.r, W = CFG.W;
    while (this.nextS < upTo) {
      const s = this.nextS, hard = Math.min(1, s / 1800);
      let type = "none";
      if (s >= 170) {
        const q = r();
        if (s < 320) type = q < .76 ? "log" : "ramp";
        else if (s >= 720 && q < .10) type = "slider";
        else if (s >= 900 && q < .20) type = "boulder";
        else if (s >= 420 && q < .30) type = "arch";
        else type = q < .54 ? "rock" : q < .74 ? "log" : q < .90 ? "ramp" : "none";
      }
      const u = clamp(this.lastU + (r() - .5) * 5.6, -W + 1.4, W - 1.4); this.lastU = u;
      if (type === "rock") this.obs.push({ id: this.id++, type, s, u, w: 1.5, d: 1.3, h: 1.0 });
      else if (type === "boulder") this.obs.push({ id: this.id++, type, s, u, w: 2.1, d: 1.5, h: 1.15 });
      else if (type === "slider") this.obs.push({ id: this.id++, type, s, u, u0: u * .45, spd: .9 + r() * .45, ph: r() * 6.28, w: 1.4, d: 1.3, h: 1.0 });
      else if (type === "arch") this.obs.push({ id: this.id++, type, s, u: clamp(u, -1.5, 1.5), w: 3.1, d: 1.1, h: 2.2, clearH: 1.18 });
      else if (type === "log") this.obs.push({ id: this.id++, type, s, u, w: 2.6, d: .8, h: .55 });
      else if (type === "ramp") this.obs.push({ id: this.id++, type, s, u, w: 2.3, d: 3.0, h: .75 });

      const isRock = type === "rock" || type === "boulder" || type === "slider";
      const safeU = isRock ? clamp(u >= 0 ? u - 2.3 : u + 2.3, -W + 1.1, W - 1.1) : (type === "arch" ? clamp(u, -1.5, 1.5) : u);
      const arc = type === "ramp" ? 2.6 : type === "log" ? 1.45 : 0;
      for (let i = 0; i < 6; i++) {
        const pu = isRock ? lerp(u, safeU, Math.sin(i / 5 * Math.PI)) : safeU;
        const goldProb = type === "arch" ? .32 : .15;
        this.pick.push({ id: this.id++, k: i === 3 && r() < goldProb ? "gold" : "bolt", s: s + (type === "ramp" ? 5 : -8) + i * 3.2, u: pu, y: (type === "arch" ? .72 : .9) + arc * Math.sin(i / 5 * Math.PI) });
      }
      // Risk/reward golden bolt tucked tight beside static rocks for bold close-call carves
      if ((type === "rock" || type === "boulder") && s >= 380 && r() < .24) {
        const riskU = clamp(u + (u >= 0 ? -1.45 : 1.45), -W + 1, W - 1);
        this.pick.push({ id: this.id++, k: "gold", s: s + .4, u: riskU, y: .95 });
      }

      const gap = lerp(46, 28, hard) + r() * lerp(22, 12, hard);
      const midS = s + Math.min(20, gap * .52);
      // Between obstacles, place thrilling trail features: timber creek bridges, elevated skinny planks, boost pads, or mud.
      const fq = r();
      if (s >= 380 && gap >= 35 && fq < .15) {
        const bu = clamp(safeU * .45, -1.2, 1.2);
        this.feat.push({ id: this.id++, type: "bridge", s: s + gap * .52, u: bu, w: 2.7, d: 13 });
      } else if (s >= 460 && gap >= 34 && fq < .26) {
        const su = safeU >= 0 ? 1.9 : -1.9;
        this.feat.push({ id: this.id++, type: "skinny", s: s + gap * .5, u: su, w: 1.25, d: 13.5 });
        for (let i = 0; i < 4; i++) {
          this.pick.push({ id: this.id++, k: i === 2 ? "gold" : "bolt", s: s + gap * .5 - 4.5 + i * 3, u: su, y: 1.2 });
        }
      } else if (s >= 220 && fq < .40) {
        this.feat.push({ id: this.id++, type: "pad", s: midS, u: clamp(safeU + (r() - .5) * 1.6, -W + 1.2, W - 1.2), w: 2.0, d: 5.5 });
      } else if (s >= 260 && fq < .56) {
        this.feat.push({ id: this.id++, type: "mud", s: midS, u: clamp(safeU + (r() - .5) * 2.4, -W + 1.4, W - 1.4), w: 2.5, d: 6.5 });
      }

      if (r() < .15) this.pick.push({ id: this.id++, k: "boost", s: s + 17, u: clamp(safeU + (r() - .5) * 1.8, -W + 1.2, W - 1.2), y: .9 });
      else if (s >= 400 && r() < .055) this.pick.push({ id: this.id++, k: "shield", s: s + 17, u: clamp(safeU + (r() - .5) * 1.6, -W + 1.2, W - 1.2), y: 1.0 });
      this.nextS = s + gap;
    }
  }
  /** Drops things well behind the rider so lists stay short. */
  prune(s) {
    if (this.obs.length > 6) this.obs = this.obs.filter(o => o.s > s - 40);
    if (this.feat.length > 6) this.feat = this.feat.filter(f => f.s > s - 45);
    if (this.pick.length > 30) this.pick = this.pick.filter(p => p.s > s - 40);
  }
}
