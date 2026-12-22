// Zero-lag 3D WebGL FPS weapon viewmodel powered by Three.js (offline bundled).
// Optimized for Android 7+ & budget GPUs:
//   - Pre-allocated object pools for brass shells, smoke puffs, and tracers (zero GC spikes!)
//   - Quality presets (smooth: DPR 1.0 + no AA + fast lights; balanced: DPR 1.25; high: DPR 1.5 + AA)
//   - True 3D ADS/Scope iron-sight alignment when holding/toggling SCOPE
//   - Detailed classic walnut wood AK-47 + curved 30-rd banana mag + rock-and-lock reload!

import * as THREE from '../vendor/three.module.min.js';

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function makeWoodTextures() {
  const w = 256;
  const h = 128;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#85451b');
  grad.addColorStop(0.5, '#a85a26');
  grad.addColorStop(1, '#5a290d');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 36; i++) {
    const y0 = (i / 36) * h;
    ctx.strokeStyle = i % 3 === 0 ? 'rgba(38,15,5,0.42)' : 'rgba(218,136,68,0.22)';
    ctx.lineWidth = 1.4 + Math.random() * 1.6;
    ctx.beginPath();
    for (let x = 0; x <= w; x += 32) {
      const wave = Math.sin(x * 0.03 + i * 0.7) * 3.5;
      if (x === 0) ctx.moveTo(x, y0 + wave);
      else ctx.lineTo(x, y0 + wave);
    }
    ctx.stroke();
  }
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  return map;
}

function makeSteelTexture() {
  const s = 128;
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#313844';
  ctx.fillRect(0, 0, s, s);
  for (let i = 0; i < 400; i++) {
    const x = Math.random() * s;
    const y = Math.random() * s;
    const shade = Math.random() < 0.5 ? 255 : 0;
    ctx.fillStyle = `rgba(${shade},${shade},${shade},0.05)`;
    ctx.fillRect(x, y, 10 + Math.random() * 14, 1);
  }
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  return map;
}

function makeMuzzleFlashTexture() {
  const s = 128;
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const ctx = c.getContext('2d');
  const cx = s / 2;
  const rad = ctx.createRadialGradient(cx, cx, 3, cx, cx, cx);
  rad.addColorStop(0, 'rgba(255,255,235,1)');
  rad.addColorStop(0.28, 'rgba(255,205,80,0.9)');
  rad.addColorStop(0.6, 'rgba(255,105,18,0.45)');
  rad.addColorStop(1, 'rgba(255,60,0,0)');
  ctx.fillStyle = rad;
  ctx.fillRect(0, 0, s, s);
  ctx.save();
  ctx.translate(cx, cx);
  for (let i = 0; i < 8; i++) {
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = 'rgba(255,220,130,0.72)';
    ctx.beginPath();
    ctx.moveTo(0, -6);
    ctx.lineTo(i % 2 === 0 ? cx * 0.94 : cx * 0.58, 0);
    ctx.lineTo(0, 6);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
  return new THREE.CanvasTexture(c);
}

function makeSmokeTexture() {
  const s = 64;
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(s / 2, s / 2, 2, s / 2, s / 2, s / 2);
  g.addColorStop(0, 'rgba(220,224,232,0.4)');
  g.addColorStop(1, 'rgba(180,185,196,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s, s);
  return new THREE.CanvasTexture(c);
}

export class Gun3DViewmodel {
  constructor(canvas, quality = 'smooth') {
    this.canvas = canvas;
    this.quality = quality;
    this.ready = false;
    this.enabled = true;
    this.weapon = 'ak47';

    this.recoilZ = 0;
    this.recoilPitch = 0;
    this.recoilRoll = 0;
    this.boltBack = 0;
    this.triggerPull = 0;
    this.muzzleTimer = 0;
    this.swayTime = 0;
    this.scopeLerp = 0;

    this.models = {};
    this.parts = {};
    this.shellPool = [];
    this.smokePool = [];
    this.tracerPool = [];
    this.shellIdx = 0;
    this.smokeIdx = 0;
    this.tracerIdx = 0;

    this.muzzleWorldVec = new THREE.Vector3();
    this.projVec = new THREE.Vector3();
    this.targetVec = new THREE.Vector3();
    this.lastMuzzleScreen = { x: window.innerWidth * 0.5, y: window.innerHeight * 0.42 };
    this.reloadZone = { x: 0, y: 0, w: 0, h: 0 };

    this.init();
  }

  init() {
    if (!this.canvas) return;
    try {
      const isSmooth = this.quality === 'smooth';
      this.renderer = new THREE.WebGLRenderer({
        canvas: this.canvas,
        alpha: true,
        antialias: !isSmooth,
        powerPreference: isSmooth ? 'low-power' : 'high-performance',
      });
      this.applyQuality(this.quality);
      this.renderer.setClearColor(0x000000, 0);

      this.scene = new THREE.Scene();
      this.camera = new THREE.PerspectiveCamera(48, window.innerWidth / Math.max(1, window.innerHeight), 0.02, 24);

      // Lean high-contrast lighting (fast even on Mali-400 / Adreno 505 Android 7 GPUs!)
      const hemi = new THREE.HemisphereLight(0xe4f0ff, 0x382d22, 1.55);
      this.scene.add(hemi);

      const keyLight = new THREE.DirectionalLight(0xfff1d6, 2.0);
      keyLight.position.set(-1.4, 2.2, 2.0);
      this.scene.add(keyLight);

      const rimLight = new THREE.DirectionalLight(0x70e3ff, 0.95);
      rimLight.position.set(2.0, 0.9, -1.4);
      this.scene.add(rimLight);

      // Only add expensive per-pixel PointLight on balanced/high modes
      this.muzzleLight = new THREE.PointLight(0xff8e2b, 0, 2.6, 1.6);
      this.muzzleLight.visible = !isSmooth;
      this.scene.add(this.muzzleLight);

      const woodMap = makeWoodTextures();
      const steelMap = makeSteelTexture();
      this.flashTex = makeMuzzleFlashTexture();
      this.smokeTex = makeSmokeTexture();

      // Lambert / fast Standard materials look great at huge FPS savings
      this.matWood = new THREE.MeshLambertMaterial({ map: woodMap });
      this.matSteel = new THREE.MeshStandardMaterial({ map: steelMap, color: 0x3c4452, roughness: 0.36, metalness: 0.82 });
      this.matDarkSteel = new THREE.MeshLambertMaterial({ color: 0x1e232a });
      this.matChrome = new THREE.MeshStandardMaterial({ color: 0xdce4ee, roughness: 0.24, metalness: 0.92 });
      this.matGrip = new THREE.MeshLambertMaterial({ color: 0x4b2413 });
      this.matBrass = new THREE.MeshStandardMaterial({ color: 0xf0be48, roughness: 0.25, metalness: 0.9 });

      this.rig = new THREE.Group();
      this.scene.add(this.rig);

      this.buildAK47();
      this.buildPulse();
      this.buildScatter();
      this.buildRailgun();
      this.buildSMG();

      // Volumetric muzzle flash planes
      this.flashGroup = new THREE.Group();
      const flashMat = new THREE.MeshBasicMaterial({
        map: this.flashTex,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const p1 = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.24), flashMat);
      const p2 = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.14), flashMat);
      p2.rotation.y = Math.PI / 2;
      this.flashGroup.add(p1, p2);
      this.flashGroup.visible = false;
      this.rig.add(this.flashGroup);

      // Pre-allocate object pools (ZERO runtime GC!)
      this.initPools();

      window.addEventListener('resize', () => this.resize());
      this.selectWeapon('ak47');
      this.resize();
      this.ready = true;
    } catch (err) {
      console.warn('[Gun3D] WebGL unavailable:', err?.message || err);
      this.ready = false;
    }
  }

  initPools() {
    const shellGeo = new THREE.CylinderGeometry(0.0052, 0.0056, 0.036, 6);
    shellGeo.rotateZ(Math.PI / 2);
    for (let i = 0; i < 8; i++) {
      const mesh = new THREE.Mesh(shellGeo, this.matBrass);
      mesh.visible = false;
      this.scene.add(mesh);
      this.shellPool.push({ mesh, life: 0, vx: 0, vy: 0, vz: 0, rx: 0, ry: 0 });
    }

    for (let i = 0; i < 6; i++) {
      const mat = new THREE.SpriteMaterial({
        map: this.smokeTex,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.visible = false;
      this.scene.add(sprite);
      this.smokePool.push({ sprite, life: 0, maxLife: 0.48, vx: 0, vy: 0, vz: 0 });
    }

    const tracerGeo = new THREE.BoxGeometry(0.012, 0.012, 0.72);
    for (let i = 0; i < 6; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xffc14d, transparent: true, opacity: 0.95 });
      const mesh = new THREE.Mesh(tracerGeo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.tracerPool.push({ mesh, life: 0, maxLife: 0.14, dir: new THREE.Vector3(0, 0, -1), speed: 20 });
    }
  }

  setEnabled(enabled) {
    this.enabled = Boolean(enabled);
    if (this.canvas) this.canvas.style.display = this.enabled && this.ready ? 'block' : 'none';
  }

  applyQuality(quality) {
    this.quality = quality || 'smooth';
    if (!this.renderer) return;
    const maxDpr = quality === 'high' ? 1.5 : quality === 'balanced' ? 1.25 : 1.0;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
    if (this.muzzleLight) {
      this.muzzleLight.visible = quality !== 'smooth';
    }
    this.resize();
  }

  resize() {
    if (!this.renderer || !this.camera) return;
    const w = window.innerWidth;
    const h = Math.max(1, window.innerHeight);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();

    // Tappable zone right over the lower-right AK-47 magazine/body for tap-to-reload
    this.reloadZone = w < h
      ? { x: w * 0.28, y: h * 0.56, w: w * 0.52, h: h * 0.24 }
      : { x: w * 0.42, y: h * 0.50, w: w * 0.34, h: h * 0.36 };
  }

  isPointOnWeapon(sx, sy) {
    const z = this.reloadZone;
    return sx >= z.x && sx <= z.x + z.w && sy >= z.y && sy <= z.y + z.h;
  }

  selectWeapon(id) {
    this.weapon = this.models[id] ? id : 'ak47';
    for (const [k, grp] of Object.entries(this.models)) grp.visible = k === this.weapon;
  }

  buildAK47() {
    const root = new THREE.Group();

    // Receiver
    const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.068, 0.26), this.matSteel);
    receiver.position.set(0, -0.004, -0.05);
    root.add(receiver);

    // Ribbed top dust cover arch
    const dustGeo = new THREE.CylinderGeometry(0.0205, 0.0205, 0.242, 10, 1, false, 0, Math.PI);
    dustGeo.rotateX(Math.PI / 2);
    dustGeo.rotateZ(Math.PI / 2);
    const dust = new THREE.Mesh(dustGeo, this.matSteel);
    dust.position.set(0, 0.029, -0.043);
    root.add(dust);
    for (let i = 0; i < 3; i++) {
      const rib = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.006, 0.014), this.matDarkSteel);
      rib.position.set(0, 0.048, -0.11 + i * 0.055);
      root.add(rib);
    }

    // Safety lever & ejection chamber
    const selector = new THREE.Mesh(new THREE.BoxGeometry(0.005, 0.012, 0.095), this.matDarkSteel);
    selector.position.set(0.022, 0.005, -0.04);
    root.add(selector);
    const chamber = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.022, 0.095), new THREE.MeshBasicMaterial({ color: 0x050608 }));
    chamber.position.set(0.016, 0.019, -0.09);
    root.add(chamber);

    // Animated brushed steel bolt carrier + charging handle
    const boltGroup = new THREE.Group();
    const boltBody = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.022, 0.115), this.matChrome);
    boltBody.position.set(0.018, 0.02, -0.095);
    boltGroup.add(boltBody);
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.0055, 0.0045, 0.036, 6), this.matChrome);
    handle.rotation.z = Math.PI / 2;
    handle.position.set(0.038, 0.02, -0.12);
    boltGroup.add(handle);
    root.add(boltGroup);

    // Wooden Buttstock
    const stockShape = new THREE.Shape();
    stockShape.moveTo(0.08, 0.024);
    stockShape.lineTo(0.32, -0.005);
    stockShape.lineTo(0.32, -0.105);
    stockShape.lineTo(0.25, -0.092);
    stockShape.lineTo(0.08, -0.036);
    stockShape.closePath();
    const stockGeo = new THREE.ExtrudeGeometry(stockShape, { depth: 0.036, bevelEnabled: false });
    stockGeo.translate(0, 0, -0.018);
    stockGeo.rotateY(-Math.PI / 2);
    root.add(new THREE.Mesh(stockGeo, this.matWood));
    const buttPlate = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.105, 0.01), this.matDarkSteel);
    buttPlate.position.set(0, -0.055, 0.324);
    root.add(buttPlate);

    // Pistol grip + trigger guard + animated trigger
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.031, 0.115, 0.044), this.matGrip);
    grip.position.set(0, -0.082, 0.045);
    grip.rotation.x = -0.34;
    root.add(grip);
    const guardBottom = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.005, 0.068), this.matDarkSteel);
    guardBottom.position.set(0, -0.068, -0.012);
    root.add(guardBottom);
    const trigger = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.028, 0.007), this.matChrome);
    trigger.position.set(0, -0.048, 0.005);
    trigger.rotation.x = 0.28;
    root.add(trigger);

    // Curved 30-Round Banana Magazine (rock-and-lock pivot)
    const magPivot = new THREE.Group();
    magPivot.position.set(0, -0.032, -0.095);
    const magShape = new THREE.Shape();
    magShape.moveTo(-0.028, 0.004);
    magShape.lineTo(0.032, 0.004);
    magShape.quadraticCurveTo(0.055, -0.11, 0.105, -0.205);
    magShape.lineTo(0.048, -0.228);
    magShape.quadraticCurveTo(-0.008, -0.125, -0.028, 0.004);
    const magGeo = new THREE.ExtrudeGeometry(magShape, { depth: 0.028, bevelEnabled: false });
    magGeo.translate(0, 0, -0.014);
    magGeo.rotateY(Math.PI / 2);
    magPivot.add(new THREE.Mesh(magGeo, this.matSteel));
    const floorPlate = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.009, 0.064), this.matDarkSteel);
    floorPlate.position.set(0, -0.218, -0.075);
    floorPlate.rotation.x = 0.4;
    magPivot.add(floorPlate);
    root.add(magPivot);

    // Rear iron sight + wooden handguards
    const rearSight = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.026, 0.07), this.matDarkSteel);
    rearSight.position.set(0, 0.038, -0.205);
    root.add(rearSight);
    const lowerHand = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.038, 0.165), this.matWood);
    lowerHand.position.set(0, 0, -0.285);
    root.add(lowerHand);
    const upperHand = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.019, 0.135, 8), this.matWood);
    upperHand.rotation.x = Math.PI / 2;
    upperHand.position.set(0, 0.038, -0.282);
    root.add(upperHand);
    const ferrule = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.056, 0.018), this.matDarkSteel);
    ferrule.position.set(0, 0.012, -0.372);
    root.add(ferrule);

    // Barrel, gas tube, gas block, cleaning rod, front sight post & slanted AKM muzzle brake
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.0105, 0.0115, 0.36, 8), this.matDarkSteel);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.012, -0.375);
    root.add(barrel);
    const gasTube = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.22, 8), this.matSteel);
    gasTube.rotation.x = Math.PI / 2;
    gasTube.position.set(0, 0.042, -0.295);
    root.add(gasTube);
    const gasBlock = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.052, 0.034), this.matDarkSteel);
    gasBlock.position.set(0, 0.027, -0.415);
    gasBlock.rotation.x = 0.25;
    root.add(gasBlock);
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.0032, 0.0032, 0.30, 6), this.matSteel);
    rod.rotation.x = Math.PI / 2;
    rod.position.set(0, -0.008, -0.365);
    root.add(rod);

    const sightBase = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.058, 0.024), this.matDarkSteel);
    sightBase.position.set(0, 0.038, -0.505);
    root.add(sightBase);
    const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.0024, 0.0024, 0.026, 6), this.matChrome);
    pin.position.set(0, 0.064, -0.505);
    root.add(pin);
    const brake = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.013, 0.052, 8), this.matSteel);
    brake.rotation.x = Math.PI / 2;
    brake.position.set(0, 0.012, -0.562);
    root.add(brake);

    this.models.ak47 = root;
    this.parts.ak47 = {
      boltGroup,
      magPivot,
      trigger,
      muzzleLocal: new THREE.Vector3(0, 0.012, -0.60),
      ejectLocal: new THREE.Vector3(0.04, 0.024, -0.095),
    };
    this.rig.add(root);
  }

  buildPulse() {
    const root = new THREE.Group();
    const glowMat = new THREE.MeshBasicMaterial({ color: 0x00f0ff });
    root.add(Object.assign(new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.078, 0.42), this.matDarkSteel), { position: new THREE.Vector3(0, 0, -0.14) }));
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.014, 0.3), glowMat);
    strip.position.set(0.025, 0.018, -0.18);
    root.add(strip);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.016, 0.22, 8), this.matSteel);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.014, -0.42);
    root.add(barrel);
    const magPivot = new THREE.Group();
    magPivot.position.set(0, -0.04, -0.08);
    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.14, 0.055), glowMat);
    mag.position.set(0, -0.06, 0);
    magPivot.add(mag);
    root.add(magPivot);
    this.models.pulse = root;
    this.parts.pulse = { magPivot, muzzleLocal: new THREE.Vector3(0, 0.014, -0.54) };
    this.rig.add(root);
  }

  buildScatter() {
    const root = new THREE.Group();
    const orangeMat = new THREE.MeshBasicMaterial({ color: 0xff9d42 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.064, 0.088, 0.38), this.matSteel);
    body.position.set(0, 0, -0.12);
    root.add(body);
    for (const sx of [-0.018, 0.018]) {
      const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.3, 8), this.matDarkSteel);
      tube.rotation.x = Math.PI / 2;
      tube.position.set(sx, 0.016, -0.38);
      root.add(tube);
    }
    const magPivot = new THREE.Group();
    magPivot.position.set(0, -0.04, -0.14);
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 0.075, 10), orangeMat);
    drum.rotation.z = Math.PI / 2;
    drum.position.set(0, -0.04, 0);
    magPivot.add(drum);
    root.add(magPivot);
    this.models.scatter = root;
    this.parts.scatter = { magPivot, muzzleLocal: new THREE.Vector3(0, 0.016, -0.54) };
    this.rig.add(root);
  }

  buildRailgun() {
    const root = new THREE.Group();
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.082, 0.32), this.matDarkSteel);
    chassis.position.set(0, -0.005, -0.04);
    root.add(chassis);
    for (const sy of [-0.016, 0.028]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.022, 0.48), this.matSteel);
      rail.position.set(0, sy, -0.36);
      root.add(rail);
    }
    const core = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.018, 0.46), new THREE.MeshBasicMaterial({ color: 0xe6ffff }));
    core.position.set(0, 0.006, -0.35);
    root.add(core);
    this.models.railgun = root;
    this.parts.railgun = { muzzleLocal: new THREE.Vector3(0, 0.006, -0.62) };
    this.rig.add(root);
  }

  buildSMG() {
    const root = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.068, 0.25), this.matSteel);
    body.position.set(0, 0, -0.08);
    root.add(body);
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.012, 0.12), new THREE.MeshBasicMaterial({ color: 0xa8ff60 }));
    strip.position.set(0, 0.014, -0.14);
    root.add(strip);
    const magPivot = new THREE.Group();
    magPivot.position.set(0, -0.03, -0.08);
    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.16, 0.034), this.matDarkSteel);
    mag.position.set(0, -0.075, 0);
    magPivot.add(mag);
    root.add(magPivot);
    this.models.smg = root;
    this.parts.smg = { magPivot, muzzleLocal: new THREE.Vector3(0, 0.01, -0.34) };
    this.rig.add(root);
  }

  triggerShot(weapon) {
    if (!this.ready || !this.enabled) return;
    if (weapon && weapon !== this.weapon) this.selectWeapon(weapon);

    this.recoilZ = weapon === 'railgun' ? 0.12 : weapon === 'scatter' ? 0.11 : weapon === 'ak47' ? 0.068 : 0.038;
    this.recoilPitch = weapon === 'railgun' ? 0.20 : weapon === 'scatter' ? 0.19 : weapon === 'ak47' ? 0.105 : 0.048;
    this.recoilRoll = (Math.random() - 0.5) * 0.05;
    this.boltBack = 1.0;
    this.triggerPull = 1.0;
    this.muzzleTimer = weapon === 'railgun' ? 0.14 : weapon === 'scatter' ? 0.10 : 0.062;

    const part = this.parts[this.weapon];
    if (!part) return;

    const mLocal = part.muzzleLocal;
    this.flashGroup.position.copy(mLocal);
    this.flashGroup.rotation.z = Math.random() * Math.PI * 2;
    this.flashGroup.scale.setScalar(weapon === 'railgun' ? 1.45 : weapon === 'scatter' ? 1.3 : weapon === 'ak47' ? 1.12 : 0.72);
    this.flashGroup.visible = true;

    const muzzleWorld = this.muzzleWorldVec.copy(mLocal).applyMatrix4(this.rig.matrixWorld);
    if (this.muzzleLight.visible) {
      this.muzzleLight.position.copy(muzzleWorld);
      this.muzzleLight.color.setHex(
        weapon === 'pulse' ? 0x00f0ff : weapon === 'smg' ? 0x9eff55 : weapon === 'railgun' ? 0xffffff : 0xff8a22
      );
      this.muzzleLight.intensity = 6.5;
    }

    // Reuse pooled brass shell casing
    if ((weapon === 'ak47' || weapon === 'smg') && part.ejectLocal && this.shellPool.length > 0) {
      const s = this.shellPool[this.shellIdx++ % this.shellPool.length];
      s.mesh.position.copy(part.ejectLocal).applyMatrix4(this.rig.matrixWorld);
      s.mesh.visible = true;
      s.vx = 1.0 + Math.random() * 0.5;
      s.vy = 1.05 + Math.random() * 0.45;
      s.vz = 0.2;
      s.rx = (Math.random() - 0.5) * 20;
      s.ry = 14 + Math.random() * 10;
      s.life = 0.75;
    }

    // Reuse pooled smoke puff
    if (this.smokePool.length > 0) {
      const p = this.smokePool[this.smokeIdx++ % this.smokePool.length];
      p.sprite.position.copy(muzzleWorld);
      p.sprite.scale.setScalar(0.11);
      p.sprite.material.opacity = 0.42;
      p.sprite.visible = true;
      p.vx = (Math.random() - 0.5) * 0.1;
      p.vy = 0.2 + Math.random() * 0.1;
      p.vz = -0.5;
      p.life = p.maxLife;
    }

    // Reuse pooled glowing tracer
    if (this.tracerPool.length > 0) {
      const t = this.tracerPool[this.tracerIdx++ % this.tracerPool.length];
      const hex = weapon === 'ak47' ? 0xffc14d : weapon === 'pulse' ? 0x00f0ff : weapon === 'smg' ? 0xb4ff6e : 0xffffff;
      t.mesh.material.color.setHex(hex);
      t.mesh.position.copy(muzzleWorld);
      this.targetVec.set(0, 0.12, -8);
      t.mesh.lookAt(this.targetVec);
      t.dir.copy(this.targetVec).sub(muzzleWorld).normalize();
      t.speed = weapon === 'railgun' ? 28 : 20;
      t.life = t.maxLife;
      t.mesh.visible = true;
    }
  }

  getMuzzleScreenPos() {
    return this.lastMuzzleScreen;
  }

  render({
    weapon = 'ak47',
    reloading = false,
    reloadFrac = 0,
    isPlaying = false,
    scoped = false,
    parallaxX = 0,
    parallaxY = 0,
    dt = 0.016,
  }) {
    if (!this.ready || !this.enabled) return;
    if (weapon !== this.weapon) this.selectWeapon(weapon);

    this.swayTime += dt;
    this.scopeLerp += ((scoped && isPlaying ? 1 : 0) - this.scopeLerp) * Math.min(1, dt * 13);
    this.recoilZ = Math.max(0, this.recoilZ - dt * 0.58);
    this.recoilPitch = Math.max(0, this.recoilPitch - dt * 0.95);
    this.recoilRoll *= Math.exp(-14 * dt);
    this.boltBack = Math.max(0, this.boltBack - dt * 11);
    this.triggerPull = Math.max(0, this.triggerPull - dt * 14);
    this.muzzleTimer = Math.max(0, this.muzzleTimer - dt);

    if (this.muzzleTimer <= 0) {
      this.flashGroup.visible = false;
      if (this.muzzleLight.visible) this.muzzleLight.intensity = 0;
    }

    const isPortrait = this.camera.aspect < 1;
    // Hipfire stance -> smoothly glides straight to centered Iron-Sight / Scope ADS pose!
    const hipX = isPortrait ? 0.22 : 0.30;
    const hipY = isPortrait ? -0.25 : -0.24;
    const hipZ = isPortrait ? -0.78 : -0.64;
    const adsX = 0.0;
    const adsY = -0.072;
    const adsZ = isPortrait ? -0.44 : -0.38;

    const k = this.scopeLerp;
    const baseX = hipX + (adsX - hipX) * k;
    const baseY = hipY + (adsY - hipY) * k;
    const baseZ = hipZ + (adsZ - hipZ) * k;

    const hipRotX = isPortrait ? 0.07 : 0.05;
    const hipRotY = isPortrait ? 0.16 : 0.21;
    const baseRotX = hipRotX * (1 - k);
    const baseRotY = hipRotY * (1 - k);

    const swayAmt = 1 - k * 0.72;
    const swayX = (Math.sin(this.swayTime * 1.4) * 0.008 - parallaxX * 0.032) * swayAmt;
    const swayY = (Math.cos(this.swayTime * 2.2) * 0.005 - parallaxY * 0.022) * swayAmt;

    // Reload choreography
    let relRoll = 0, relPitch = 0, relLift = 0, magRotX = 0, magDropY = 0, relBolt = 0;
    if (reloading) {
      const p = clamp(reloadFrac, 0, 1);
      const env = p < 0.18 ? p / 0.18 : p > 0.82 ? (1 - p) / 0.18 : 1;
      relRoll = 0.42 * env;
      relPitch = 0.12 * env;
      relLift = 0.035 * env;
      if (p >= 0.14 && p < 0.44) {
        const t = (p - 0.14) / 0.30;
        magRotX = 0.52 * t;
        magDropY = -0.44 * t * t;
      } else if (p >= 0.44 && p < 0.48) {
        magRotX = 0.52;
        magDropY = -0.46;
      } else if (p >= 0.48 && p < 0.72) {
        const t = (p - 0.48) / 0.24;
        magRotX = 0.52 * (1 - t);
        magDropY = -0.44 * (1 - t) * (1 - t);
      }
      if (p >= 0.74 && p <= 0.93) relBolt = Math.sin(((p - 0.74) / 0.19) * Math.PI);
    }

    if (!isPlaying) {
      this.rig.position.set(0.08, -0.18, -0.82);
      this.rig.rotation.set(0.08, 0.88 + Math.sin(this.swayTime * 0.5) * 0.26, -0.04);
    } else {
      this.rig.position.set(baseX + swayX, baseY + swayY + relLift, baseZ + this.recoilZ * (1 - k * 0.35));
      this.rig.rotation.set(
        baseRotX + this.recoilPitch * (1 - k * 0.4) + relPitch,
        baseRotY,
        -0.02 * (1 - k) + this.recoilRoll + relRoll
      );
    }

    const active = this.parts[this.weapon];
    if (active) {
      if (active.boltGroup) active.boltGroup.position.z = Math.max(this.boltBack, relBolt) * 0.085;
      if (active.trigger) active.trigger.rotation.x = 0.28 - this.triggerPull * 0.35;
      if (active.magPivot) {
        active.magPivot.rotation.x = magRotX;
        active.magPivot.position.y = (this.weapon === 'ak47' ? -0.032 : this.weapon === 'smg' ? -0.03 : -0.04) + magDropY;
      }
    }

    this.rig.updateMatrixWorld(true);
    if (active?.muzzleLocal) {
      this.muzzleWorldVec.copy(active.muzzleLocal).applyMatrix4(this.rig.matrixWorld);
      this.projVec.copy(this.muzzleWorldVec).project(this.camera);
      this.lastMuzzleScreen.x = (this.projVec.x * 0.5 + 0.5) * window.innerWidth;
      this.lastMuzzleScreen.y = (-this.projVec.y * 0.5 + 0.5) * window.innerHeight;
    }

    for (const s of this.shellPool) {
      if (s.life <= 0) continue;
      s.life -= dt;
      if (s.life <= 0) { s.mesh.visible = false; continue; }
      s.vy -= 5.8 * dt;
      s.mesh.position.x += s.vx * dt;
      s.mesh.position.y += s.vy * dt;
      s.mesh.position.z += s.vz * dt;
      s.mesh.rotation.x += s.rx * dt;
      s.mesh.rotation.y += s.ry * dt;
    }

    for (const p of this.smokePool) {
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) { p.sprite.visible = false; continue; }
      const prog = 1 - p.life / p.maxLife;
      p.sprite.position.x += p.vx * dt;
      p.sprite.position.y += p.vy * dt;
      p.sprite.position.z += p.vz * dt;
      p.sprite.scale.setScalar(0.11 + prog * 0.34);
      p.sprite.material.opacity = (1 - prog) * 0.4;
    }

    for (const t of this.tracerPool) {
      if (t.life <= 0) continue;
      t.life -= dt;
      if (t.life <= 0) { t.mesh.visible = false; continue; }
      t.mesh.position.addScaledVector(t.dir, t.speed * dt);
      t.mesh.material.opacity = clamp(t.life / t.maxLife, 0, 1);
    }

    this.renderer.render(this.scene, this.camera);
  }
}
