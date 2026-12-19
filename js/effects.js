// Fixed-size pooled effects: Dust particles, dirt tire SkidTrail marks, and glowing Turbo/Flow WheelRibbon (zero per-frame allocs).
import * as THREE from "three";

export class Dust {
  constructor(scene, n = 340) {
    this.n = n; this.i = 0;
    this.pos = new Float32Array(n * 3).fill(-9999); this.col = new Float32Array(n * 3); this.vel = new Float32Array(n * 3); this.life = new Float32Array(n);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(this.pos, 3)); g.setAttribute("color", new THREE.BufferAttribute(this.col, 3));
    this.pts = new THREE.Points(g, new THREE.PointsMaterial({ size: .42, vertexColors: true, transparent: true, opacity: .88, depthWrite: false }));
    this.pts.frustumCulled = false; scene.add(this.pts);
  }
  clear() {
    this.pos.fill(-9999); this.life.fill(0);
    this.pts.geometry.attributes.position.needsUpdate = true;
  }
  emit(x, y, z, n, rgb, spd, life = .7) {
    for (let k = 0; k < n; k++) {
      const i = this.i = (this.i + 1) % this.n, j = i * 3;
      this.pos[j] = x + (Math.random() - .5) * .3; this.pos[j + 1] = y; this.pos[j + 2] = z + (Math.random() - .5) * .3;
      this.vel[j] = (Math.random() - .5) * spd; this.vel[j + 1] = (.25 + Math.random() * .75) * spd; this.vel[j + 2] = (Math.random() - .5) * spd;
      this.col[j] = rgb[0]; this.col[j + 1] = rgb[1]; this.col[j + 2] = rgb[2]; this.life[i] = life;
    }
  }
  update(dt) {
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) continue;
      const j = i * 3; this.life[i] -= dt;
      if (this.life[i] <= 0) { this.pos[j + 1] = -9999; continue; }
      this.vel[j + 1] -= 6.5 * dt; this.pos[j] += this.vel[j] * dt; this.pos[j + 1] += this.vel[j + 1] * dt; this.pos[j + 2] += this.vel[j + 2] * dt;
    }
    this.pts.geometry.attributes.position.needsUpdate = true; this.pts.geometry.attributes.color.needsUpdate = true;
  }
}

/** Instanced ring buffer of dark dirt tire skid marks stamped onto the trail surface. */
export class SkidTrail {
  constructor(scene, n = 90) {
    this.n = n; this.i = 0; this.dummy = new THREE.Object3D(); this.dummy.rotation.order = "YXZ";
    const geo = new THREE.PlaneGeometry(.26, 1.35);
    const mat = new THREE.MeshBasicMaterial({ color: 0x261a10, transparent: true, opacity: .45, depthWrite: false });
    this.mesh = new THREE.InstancedMesh(geo, mat, n);
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
    this.clear();
  }
  clear() {
    this.dummy.position.set(0, -9999, 0); this.dummy.scale.setScalar(0); this.dummy.updateMatrix();
    for (let i = 0; i < this.n; i++) this.mesh.setMatrixAt(i, this.dummy.matrix);
    this.mesh.instanceMatrix.needsUpdate = true;
  }
  stamp(x, y, z, yaw, slope, wide = 1) {
    const i = this.i = (this.i + 1) % this.n, d = this.dummy;
    d.position.set(x, y + .055, z);
    d.rotation.set(-Math.PI / 2 + Math.atan(slope), yaw, 0);
    d.scale.set(wide, 1, 1);
    d.updateMatrix();
    this.mesh.setMatrixAt(i, d.matrix);
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

/** Glowing rear-wheel energy ribbon displayed during Turbo boosts and HYPER-FLOW state. */
export class WheelRibbon {
  constructor(scene, n = 26) {
    this.n = n; this.count = 0; this.fade = 0;
    this.pos = new Float32Array(n * 2 * 3);
    this.col = new Float32Array(n * 2 * 3);
    const idx = [];
    for (let i = 0; i < n - 1; i++) {
      const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
      idx.push(a, b, c, b, d, c);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute("color", new THREE.BufferAttribute(this.col, 3));
    g.setIndex(idx);
    this.mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({
      vertexColors: true, transparent: true, opacity: .72, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    this.mesh.frustumCulled = false; this.mesh.visible = false;
    scene.add(this.mesh);
  }
  clear() {
    this.count = 0; this.fade = 0; this.mesh.material.opacity = .72; this.mesh.visible = false;
  }
  push(x, y, z, active, rgb) {
    if (!active) {
      if (this.count > 0) {
        this.fade = Math.max(0, this.fade - .1);
        this.mesh.material.opacity = .72 * this.fade;
        if (this.fade <= .02) { this.count = 0; this.mesh.visible = false; this.mesh.material.opacity = .72; }
      }
      return;
    }
    this.fade = 1;
    this.mesh.material.opacity = .72;
    // Shift existing ribbon vertices backward by 1 slot
    for (let i = this.n - 1; i > 0; i--) {
      const dst = i * 6, src = (i - 1) * 6;
      for (let k = 0; k < 6; k++) { this.pos[dst + k] = this.pos[src + k]; this.col[dst + k] = this.col[src + k] * .9; }
    }
    const hw = .16;
    this.pos[0] = x - hw; this.pos[1] = y; this.pos[2] = z;
    this.pos[3] = x + hw; this.pos[4] = y; this.pos[5] = z;
    this.col[0] = rgb[0]; this.col[1] = rgb[1]; this.col[2] = rgb[2];
    this.col[3] = rgb[0]; this.col[4] = rgb[1]; this.col[5] = rgb[2];
    this.count = Math.min(this.n, this.count + 1);
    if (this.count >= 2) {
      // Collapse unused tail vertices cleanly onto last active point
      const last = (this.count - 1) * 6;
      for (let i = this.count; i < this.n; i++) {
        const dst = i * 6;
        for (let k = 0; k < 6; k++) { this.pos[dst + k] = this.pos[last + k]; this.col[dst + k] = 0; }
      }
      this.mesh.visible = true;
      this.mesh.geometry.attributes.position.needsUpdate = true;
      this.mesh.geometry.attributes.color.needsUpdate = true;
    }
  }
}
