// Moteur de combat 2,5D en Three.js (MIT).
// Décor en couches avec parallaxe, combattants en sprites détourés,
// particules d'impact, poussière, tremblement de caméra, ralenti K.O.
import * as THREE from 'three';
import { POSES } from './data.js';

const WORLD = { minX: -5.6, maxX: 5.6, groundY: 0, height: 3.55, gravity: -22 };
const ATTACKS = {
  punch:   { dmg: 6,  range: 1.6, startup: 0.09, active: 0.12, recover: 0.22, push: 1.6, meter: 9 },
  kick:    { dmg: 9,  range: 2.0, startup: 0.16, active: 0.14, recover: 0.34, push: 2.6, meter: 12 },
  special: { dmg: 20, range: 99,  startup: 0.55, active: 0.1,  recover: 0.5,  push: 5.0, meter: 0 },
};
const DIFF = {
  facile:   { react: 0.55, aggression: 0.35, block: 0.15, special: 0.3, dmgMul: 0.8 },
  normal:   { react: 0.34, aggression: 0.55, block: 0.35, special: 0.6, dmgMul: 1.0 },
  difficile:{ react: 0.2,  aggression: 0.78, block: 0.6,  special: 0.9, dmgMul: 1.12 },
};

function textureFrom(uri) {
  const tex = new THREE.TextureLoader().load(uri);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

class Fighter {
  constructor(def, assets, side) {
    this.def = def; this.side = side; // -1 gauche, +1 droite
    this.textures = {};
    for (const p of POSES) this.textures[p] = textureFrom(assets[p]);
    this.textures.special = textureFrom(assets.special);
    this.aspect = {}; for (const p of [...POSES, 'special']) this.aspect[p] = assets[p + '_ar'] || 0.7;
    const geo = new THREE.PlaneGeometry(1, 1); geo.translate(0, 0.5, 0);
    this.mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
      map: this.textures.idle, transparent: true, alphaTest: 0.04, depthWrite: false }));
    this.mesh.renderOrder = 10;
    // Ombre au sol
    const shGeo = new THREE.CircleGeometry(0.85, 24); shGeo.rotateX(-Math.PI / 2);
    this.shadow = new THREE.Mesh(shGeo, new THREE.MeshBasicMaterial({
      color: 0x000000, transparent: true, opacity: 0.38, depthWrite: false }));
    this.shadow.position.y = 0.02; this.shadow.renderOrder = 2;
    this.reset(true);
  }
  reset(full = false) {
    this.x = this.side * 2.55; this.y = 0; this.vx = 0; this.vy = 0;
    this.facing = -this.side;
    this.hp = this.def.hp; this.maxHp = this.def.hp;
    this.state = 'idle'; this.stateT = 0; this.pose = 'idle';
    this.attack = null; this.hasHit = false; this.airborne = false;
    this.blocking = false; this.flash = 0;
    if (full) { this.meter = 0; this.wins = 0; }
    this.sync(0);
  }
  setPose(pose) {
    if (this.pose === pose) return;
    this.pose = pose;
    this.mesh.material.map = this.textures[pose];
    this.mesh.material.needsUpdate = true;
  }
  sync(t) {
    const bob = this.state === 'idle' && !this.airborne ? Math.sin(t * 5 + this.side) * 0.045 : 0;
    const h = WORLD.height * (this.pose === 'special' ? 0.92 : 1);
    this.mesh.scale.set(this.facing * h * this.aspect[this.pose], h, 1);
    this.mesh.position.set(this.x, this.y + bob, 0);
    this.mesh.material.color.setScalar(this.flash > 0 ? 2.2 : 1);
    const shScale = Math.max(0.35, 1 - this.y * 0.16);
    this.shadow.scale.set(shScale, 1, shScale * 0.42);
    this.shadow.position.x = this.x;
    this.shadow.material.opacity = 0.38 * shScale;
  }
  get busy() { return ['punch', 'kick', 'special', 'hurt', 'ko'].includes(this.state); }
}

export class Fight {
  constructor(canvas, opts) {
    this.canvas = canvas; this.opts = opts; // {p1,p2,arenaAssets,charAssets,difficulty,roundTime,callbacks}
    this.cb = opts.callbacks;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog(0x1a1208, 16, 34);
    this.camera = new THREE.PerspectiveCamera(38, 16 / 9, 0.1, 80);
    this.camera.position.set(0, 2.15, 8.6);
    this.buildStage(opts.arenaAssets);
    this.p1 = new Fighter(opts.p1, opts.charAssets.p1, -1);
    this.p2 = new Fighter(opts.p2, opts.charAssets.p2, 1);
    for (const f of [this.p1, this.p2]) { this.scene.add(f.mesh, f.shadow); }
    this.buildParticles();
    this.projectiles = [];
    this.input = { left: false, right: false, jump: false, block: false };
    this.pressed = new Set();
    this.aiInput = { left: false, right: false, jump: false, block: false };
    this.aiPressed = new Set();
    this.aiT = 0; this.diff = DIFF[opts.difficulty] || DIFF.normal;
    this.phase = 'intro'; this.phaseT = 0; this.round = 1;
    this.timer = opts.roundTime; this.time = 0; this.shake = 0; this.hitstop = 0;
    this.slowmo = 1; this.paused = false; this.destroyed = false;
    this.last = performance.now();
    this.resize();
    this.cb.onAnnounce('MANCHE 1');
    this.cb.onEvent('round');
    this.loop = this.loop.bind(this);
    requestAnimationFrame(this.loop);
  }

  buildStage(arena) {
    const bgTex = textureFrom(arena.bg);
    const far = new THREE.Mesh(new THREE.PlaneGeometry(52, 29.3),
      new THREE.MeshBasicMaterial({ map: bgTex, fog: false }));
    far.position.set(0, 5.2, -14); this.scene.add(far); this.far = far;
    const mid = new THREE.Mesh(new THREE.PlaneGeometry(40, 22.5),
      new THREE.MeshBasicMaterial({ map: bgTex, transparent: true, opacity: 0.55 }));
    mid.position.set(0, 3.9, -8.5); this.scene.add(mid); this.mid = mid;
    // Sol en perspective, teinte chaude prélevée du décor
    const c = document.createElement('canvas'); c.width = 4; c.height = 256;
    const g = c.getContext('2d'); const grad = g.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, '#8a5a33'); grad.addColorStop(0.25, '#a06a3a'); grad.addColorStop(1, '#5e3c20');
    g.fillStyle = grad; g.fillRect(0, 0, 4, 256);
    const groundTex = new THREE.CanvasTexture(c); groundTex.colorSpace = THREE.SRGBColorSpace;
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(46, 8),
      new THREE.MeshBasicMaterial({ map: groundTex, transparent: true, opacity: 0.32, depthWrite: false }));
    ground.rotation.x = -Math.PI / 2; ground.position.set(0, 0, -1.2); ground.renderOrder = 1;
    this.scene.add(ground);
    // Poussière ambiante
    const N = 260, pos = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 26;
      pos[i * 3 + 1] = Math.random() * 7;
      pos[i * 3 + 2] = -6 + Math.random() * 8;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.dust = new THREE.Points(geo, new THREE.PointsMaterial({
      color: 0xffd9a0, size: 0.055, transparent: true, opacity: 0.55, depthWrite: false }));
    this.scene.add(this.dust);
  }

  buildParticles() {
    this.pMax = 420; this.pIdx = 0;
    this.pPos = new Float32Array(this.pMax * 3);
    this.pVel = new Float32Array(this.pMax * 3);
    this.pLife = new Float32Array(this.pMax);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pPos, 3));
    this.points = new THREE.Points(geo, new THREE.PointsMaterial({
      color: 0xffc94d, size: 0.14, transparent: true, opacity: 0.95,
      depthWrite: false, blending: THREE.AdditiveBlending }));
    this.points.renderOrder = 20; this.points.frustumCulled = false;
    this.scene.add(this.points);
  }
  burst(x, y, color, n = 22, speed = 4.2) {
    this.points.material.color.set(color);
    for (let k = 0; k < n; k++) {
      const i = this.pIdx = (this.pIdx + 1) % this.pMax;
      const a = Math.random() * Math.PI * 2, s = speed * (0.35 + Math.random());
      this.pPos.set([x, y, 0.4], i * 3);
      this.pVel.set([Math.cos(a) * s, Math.sin(a) * s + 1.4, 0], i * 3);
      this.pLife[i] = 0.45 + Math.random() * 0.3;
    }
  }
  stepParticles(dt) {
    for (let i = 0; i < this.pMax; i++) {
      if (this.pLife[i] <= 0) { this.pPos[i * 3 + 1] = -50; continue; }
      this.pLife[i] -= dt;
      this.pVel[i * 3 + 1] -= 9 * dt;
      this.pPos[i * 3] += this.pVel[i * 3] * dt;
      this.pPos[i * 3 + 1] += this.pVel[i * 3 + 1] * dt;
    }
    this.points.geometry.attributes.position.needsUpdate = true;
  }

  press(action) { this.pressed.add(action); }
  setHeld(action, on) { if (action in this.input) this.input[action] = on; }
  setPaused(p) { this.paused = p; this.last = performance.now(); }
  resize() {
    const w = this.canvas.clientWidth || innerWidth, h = this.canvas.clientHeight || innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // Reculer la caméra en portrait pour garder les deux combattants visibles
    this.camZ = this.camera.aspect < 1 ? 13.2 : this.camera.aspect < 1.5 ? 10.4 : 8.6;
    this.camera.updateProjectionMatrix();
  }
  destroy() {
    this.destroyed = true;
    this.scene.traverse(o => {
      o.geometry?.dispose?.();
      if (o.material) { o.material.map?.dispose?.(); o.material.dispose?.(); }
    });
    this.renderer.dispose();
  }

  startAttack(f, foe, kind) {
    if (f.busy || this.phase !== 'fight') return;
    if (kind === 'special') {
      if (f.meter < 100 || f.airborne) return;
      f.meter = 0;
      this.cb.onSpecial(f.def);
      this.cb.onEvent('special');
      this.slowmo = 0.25; this.slowmoT = 0.65;
    } else this.cb.onEvent('whoosh');
    f.state = kind; f.stateT = 0; f.attack = ATTACKS[kind]; f.hasHit = false;
    f.setPose(kind === 'special' ? 'special' : kind);
    if (!f.airborne) f.vx = f.facing * (kind === 'kick' ? 1.1 : 0.7);
  }

  applyHit(att, def, kind) {
    const atk = ATTACKS[kind];
    const blocked = def.blocking && !def.airborne && def.state !== 'hurt';
    let dmg = atk.dmg * att.def.power * (att === this.p2 ? this.diff.dmgMul : 1);
    if (blocked) dmg *= 0.12;
    def.hp = Math.max(0, def.hp - dmg);
    att.meter = Math.min(100, att.meter + atk.meter);
    def.meter = Math.min(100, def.meter + dmg * 0.55);
    def.vx = att.facing * atk.push * (blocked ? 0.55 : 1);
    def.flash = 0.09;
    const hx = (att.x + def.x) / 2, hy = 2.1 + def.y;
    this.burst(hx, hy, blocked ? 0x9fd8ff : (kind === 'special' ? att.def.color : 0xffc94d),
      kind === 'special' ? 46 : 22, kind === 'special' ? 6.5 : 4.2);
    this.shake = Math.max(this.shake, kind === 'special' ? 0.5 : blocked ? 0.1 : 0.24);
    this.hitstop = blocked ? 0.03 : kind === 'special' ? 0.12 : 0.06;
    this.cb.onEvent(blocked ? 'block' : kind);
    if (!blocked) {
      def.state = def.hp <= 0 ? 'ko' : 'hurt'; def.stateT = 0;
      def.setPose(def.hp <= 0 ? 'ko' : 'hurt');
      if (def.hp <= 0) this.endRound(att);
    }
    this.pushHud();
  }

  fireProjectile(f, foe) {
    const geo = new THREE.SphereGeometry(0.34, 18, 14);
    const mat = new THREE.MeshBasicMaterial({ color: f.def.color, transparent: true, opacity: 0.95,
      blending: THREE.AdditiveBlending, depthWrite: false });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(f.x + f.facing * 1.1, 2.0, 0.3); mesh.renderOrder = 15;
    const halo = new THREE.Mesh(new THREE.SphereGeometry(0.58, 18, 14),
      new THREE.MeshBasicMaterial({ color: f.def.color, transparent: true, opacity: 0.28,
        blending: THREE.AdditiveBlending, depthWrite: false }));
    mesh.add(halo); this.scene.add(mesh);
    this.projectiles.push({ mesh, vx: f.facing * 9.5, owner: f, foe, life: 1.6 });
  }

  stepFighter(f, foe, input, pressed, dt) {
    f.stateT += dt;
    f.flash = Math.max(0, f.flash - dt);
    const dist = foe.x - f.x;
    if (!f.busy && this.phase === 'fight') f.facing = dist >= 0 ? 1 : -1;
    f.blocking = false;

    if (f.state === 'ko') { f.vx *= 0.9; }
    else if (f.state === 'hurt') {
      if (f.stateT > 0.34) { f.state = 'idle'; f.setPose('idle'); }
    } else if (['punch', 'kick', 'special'].includes(f.state)) {
      const a = f.attack, total = a.startup + a.active + a.recover;
      if (f.state === 'special' && !f.hasHit && f.stateT >= a.startup) {
        f.hasHit = true; this.fireProjectile(f, foe);
      } else if (f.state !== 'special' && !f.hasHit &&
                 f.stateT >= a.startup && f.stateT <= a.startup + a.active) {
        const inRange = Math.abs(dist) <= a.range && Math.abs(foe.y - f.y) < 1.7 &&
                        Math.sign(dist || f.facing) === f.facing;
        if (inRange) { f.hasHit = true; this.applyHit(f, foe, f.state); }
      }
      if (f.stateT >= total) { f.state = 'idle'; f.setPose(f.airborne ? 'jump' : 'idle'); }
    } else if (this.phase === 'fight') {
      const back = f.facing > 0 ? input.left : input.right;
      if (pressed.has('special')) this.startAttack(f, foe, 'special');
      else if (pressed.has('punch')) this.startAttack(f, foe, 'punch');
      else if (pressed.has('kick')) this.startAttack(f, foe, 'kick');
      else if ((input.block || back) && !f.airborne && Math.abs(dist) < 3.4 && foe.busy) {
        f.blocking = true; f.state = 'block'; f.setPose('block'); f.vx = 0;
      } else if (input.block && !f.airborne) {
        f.blocking = true; f.state = 'block'; f.setPose('block'); f.vx = 0;
      } else {
        if (f.state === 'block') f.state = 'idle';
        let move = 0;
        if (input.left) move -= 1;
        if (input.right) move += 1;
        f.vx = move * f.def.speed;
        if (pressed.has('jump') && !f.airborne) {
          f.vy = 8.6; f.airborne = true; f.setPose('jump');
          if (f === this.p1) this.cb.onEvent('jump');
        }
        if (!f.airborne) f.setPose(move !== 0 ? 'walk' : 'idle');
        f.state = move !== 0 ? 'walk' : 'idle';
      }
    }
    // Physique
    if (f.airborne || f.y > 0) {
      f.vy += WORLD.gravity * dt; f.y += f.vy * dt;
      if (f.y <= 0) {
        f.y = 0; f.vy = 0; f.airborne = false;
        this.burst(f.x, 0.15, 0xd9a86a, 8, 1.6);
        if (!f.busy) f.setPose('idle');
      }
    }
    f.x += f.vx * dt;
    if (!f.busy && !f.airborne && f.state !== 'walk') f.vx *= 0.8;
    f.x = Math.max(WORLD.minX, Math.min(WORLD.maxX, f.x));
    // Séparation des corps
    const gap = foe.x - f.x;
    if (Math.abs(gap) < 0.95 && Math.abs(foe.y - f.y) < 1.6) {
      const push = (0.95 - Math.abs(gap)) / 2 * Math.sign(gap || 1);
      f.x -= push; foe.x += push;
    }
    f.sync(this.time);
  }

  stepAI(dt) {
    this.aiT -= dt;
    const me = this.p2, foe = this.p1, dist = foe.x - me.x, ad = Math.abs(dist);
    if (this.aiT > 0 || this.phase !== 'fight') return;
    this.aiT = this.diff.react * (0.7 + Math.random() * 0.6);
    this.aiInput = { left: false, right: false, jump: false, block: false };
    const toward = dist > 0 ? 'right' : 'left', away = dist > 0 ? 'left' : 'right';
    const r = Math.random();
    if (me.meter >= 100 && ad > 2.2 && r < this.diff.special) { this.aiPressed.add('special'); return; }
    if (foe.busy && ad < 2.6 && r < this.diff.block) { this.aiInput.block = true; return; }
    if (ad > 2.05) {
      this.aiInput[toward] = true;
      if (r < 0.12) this.aiPressed.add('jump');
    } else if (ad < 0.95 && r < 0.25) this.aiInput[away] = true;
    else if (r < this.diff.aggression) this.aiPressed.add(r < this.diff.aggression * 0.55 ? 'punch' : 'kick');
    else if (r < this.diff.aggression + 0.18) this.aiInput.block = true;
    else this.aiInput[toward] = true;
  }

  endRound(winner) {
    if (this.phase === 'roundEnd' || this.phase === 'matchEnd') return;
    winner.wins++;
    this.phase = 'roundEnd'; this.phaseT = 0;
    this.slowmo = 0.3; this.slowmoT = 1.1;
    this.cb.onAnnounce(winner.hp > 0 && this.timer <= 0 ? 'TEMPS !' : 'K.O. !');
    this.cb.onEvent('ko');
    this.pushHud();
  }
  nextRoundOrEnd() {
    const winner = this.p1.wins >= 2 ? this.p1 : this.p2.wins >= 2 ? this.p2 : null;
    if (winner) {
      this.phase = 'matchEnd';
      this.cb.onEnd(winner === this.p1 ? this.opts.p1 : this.opts.p2, winner === this.p1);
      return;
    }
    this.round++;
    this.p1.reset(); this.p2.reset();
    this.timer = this.opts.roundTime;
    this.projectiles.forEach(p => this.scene.remove(p.mesh)); this.projectiles = [];
    this.phase = 'intro'; this.phaseT = 0;
    this.cb.onAnnounce('MANCHE ' + this.round);
    this.cb.onEvent('round');
    this.pushHud();
  }
  pushHud() {
    this.cb.onHud({
      hp1: this.p1.hp / this.p1.maxHp, hp2: this.p2.hp / this.p2.maxHp,
      meter1: this.p1.meter, meter2: this.p2.meter,
      wins1: this.p1.wins, wins2: this.p2.wins, timer: Math.ceil(this.timer),
    });
  }

  loop(now) {
    if (this.destroyed) return;
    requestAnimationFrame(this.loop);
    let dt = Math.min(0.05, (now - this.last) / 1000); this.last = now;
    if (this.paused) { this.renderer.render(this.scene, this.camera); return; }
    if (this.hitstop > 0) { this.hitstop -= dt; dt *= 0.08; }
    if (this.slowmoT > 0) { this.slowmoT -= dt; dt *= this.slowmo; if (this.slowmoT <= 0) this.slowmo = 1; }
    this.time += dt; this.phaseT += dt;

    if (this.phase === 'intro' && this.phaseT > 1.25) {
      this.phase = 'fight'; this.phaseT = 0;
      this.cb.onAnnounce('COMBATTEZ !'); this.cb.onEvent('fight');
    } else if (this.phase === 'roundEnd' && this.phaseT > 2.1) this.nextRoundOrEnd();

    if (this.phase === 'fight') {
      this.timer -= dt;
      if (this.timer <= 0) {
        this.timer = 0;
        this.endRound(this.p1.hp >= this.p2.hp ? this.p1 : this.p2);
      }
      this.pushHud();
    }
    this.stepAI(dt);
    this.stepFighter(this.p1, this.p2, this.input, this.pressed, dt);
    this.stepFighter(this.p2, this.p1, this.aiInput, this.aiPressed, dt);
    this.pressed.clear(); this.aiPressed.clear();

    // Projectiles de spécial
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.mesh.position.x += p.vx * dt; p.life -= dt;
      p.mesh.scale.setScalar(1 + Math.sin(this.time * 26) * 0.16);
      this.burst(p.mesh.position.x, p.mesh.position.y, p.owner.def.color, 2, 1.1);
      const hit = Math.abs(p.mesh.position.x - p.foe.x) < 0.75 && Math.abs(p.foe.y - 0.6) < 2.2;
      if (hit && this.phase === 'fight') { this.applyHit(p.owner, p.foe, 'special'); p.life = 0; }
      if (p.life <= 0 || Math.abs(p.mesh.position.x) > 9) {
        this.scene.remove(p.mesh); this.projectiles.splice(i, 1);
      }
    }
    this.stepParticles(dt);
    this.dust.rotation.y = Math.sin(this.time * 0.05) * 0.04;
    this.dust.position.y = Math.sin(this.time * 0.4) * 0.12;

    // Caméra : suit le milieu du combat, parallaxe des couches
    const midX = (this.p1.x + this.p2.x) / 2;
    const spread = Math.abs(this.p2.x - this.p1.x);
    this.shake = Math.max(0, this.shake - dt * 1.7);
    const shX = (Math.random() - 0.5) * this.shake * 0.5;
    const shY = (Math.random() - 0.5) * this.shake * 0.35;
    this.camera.position.x += ((midX * 0.42 + shX) - this.camera.position.x) * 0.06;
    this.camera.position.y += ((2.15 + shY) - this.camera.position.y) * 0.1;
    this.camera.position.z += ((this.camZ + spread * 0.2) - this.camera.position.z) * 0.05;
    this.camera.lookAt(midX * 0.5, 1.78, 0);
    this.far.position.x = midX * 0.06;
    this.mid.position.x = midX * 0.16;
    this.renderer.render(this.scene, this.camera);
  }
}
