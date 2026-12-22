// Real-time 3D WebGL FPS weapon viewmodel powered by Three.js (bundled offline in public/vendor).
// Builds a detailed PBR 3D AK-47 (procedural walnut wood grain, blued stamped steel, curved 30-rd
// banana mag, bolt carrier + brass cartridge, slanted muzzle brake, dynamic orange muzzle PointLight,
// 3D tumbling brass shell casings, muzzle smoke puffs, and rock-and-lock reload animation!).
// Also includes sleek 3D sci-fi models for Pulse Rifle, Scatter Shotgun, Railgun, and Rapid SMG.

import * as THREE from '../vendor/three.module.min.js';

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function makeWoodTextures() {
  const w = 512;
  const h = 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');

  // Rich Russian laminated AK-47 walnut base
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#7d3f18');
  grad.addColorStop(0.5, '#a15423');
  grad.addColorStop(1, '#5e2c0f');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Flowing laminated wood grain rings
  for (let i = 0; i < 65; i++) {
    const y0 = (i / 65) * h;
    ctx.strokeStyle = i % 3 === 0 ? 'rgba(38, 15, 5, 0.42)' : 'rgba(210, 128, 62, 0.22)';
    ctx.lineWidth = 1.5 + Math.random() * 2.5;
    ctx.beginPath();
    for (let x = 0; x <= w; x += 24) {
      const wave = Math.sin(x * 0.018 + i * 0.6) * 5 + Math.cos(x * 0.008 - i) * 3;
      if (x === 0) ctx.moveTo(x, y0 + wave);
      else ctx.lineTo(x, y0 + wave);
    }
    ctx.stroke();
  }

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;

  const bc = document.createElement('canvas');
  bc.width = w;
  bc.height = h;
  const bctx = bc.getContext('2d');
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 80; i++) {
    const y0 = (i / 80) * h;
    bctx.strokeStyle = i % 2 === 0 ? 'rgba(40,40,40,0.45)' : 'rgba(200,200,200,0.35)';
    bctx.lineWidth = 1.4;
    bctx.beginPath();
    for (let x = 0; x <= w; x += 24) {
      const wave = Math.sin(x * 0.02 + i * 0.5) * 4;
      if (x === 0) bctx.moveTo(x, y0 + wave);
      else bctx.lineTo(x, y0 + wave);
    }
    bctx.stroke();
  }
  const bumpMap = new THREE.CanvasTexture(bc);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;

  return { map, bumpMap };
}

function makeSteelTextures() {
  const s = 256;
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#2d333d';
  ctx.fillRect(0, 0, s, s);

  for (let i = 0; i < 1400; i++) {
    const x = Math.random() * s;
    const y = Math.random() * s;
    const len = 6 + Math.random() * 24;
    const shade = Math.random() < 0.5 ? 255 : 0;
    ctx.strokeStyle = `rgba(${shade},${shade},${shade},${(Math.random() * 0.045).toFixed(3)})`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + len, y + (Math.random() - 0.5) * 1.5);
    ctx.stroke();
  }
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  return { map, bumpMap: map };
}

function makeGripTexture() {
  const s = 128;
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#472212';
  ctx.fillRect(0, 0, s, s);
  ctx.strokeStyle = 'rgba(20, 8, 2, 0.55)';
  ctx.lineWidth = 2;
  for (let i = -s; i < s * 2; i += 10) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + s, s);
    ctx.moveTo(i + s, 0);
    ctx.lineTo(i, s);
    ctx.stroke();
  }
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  return map;
}

function makeMuzzleFlashTexture() {
  const s = 256;
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const ctx = c.getContext('2d');
  const cx = s / 2;
  const cy = s / 2;

  const rad = ctx.createRadialGradient(cx, cy, 4, cx, cy, cx);
  rad.addColorStop(0, 'rgba(255, 255, 240, 1)');
  rad.addColorStop(0.22, 'rgba(255, 210, 90, 0.95)');
  rad.addColorStop(0.55, 'rgba(255, 110, 20, 0.5)');
  rad.addColorStop(1, 'rgba(255, 60, 0, 0)');
  ctx.fillStyle = rad;
  ctx.fillRect(0, 0, s, s);

  ctx.save();
  ctx.translate(cx, cy);
  for (let i = 0; i < 8; i++) {
    ctx.rotate(Math.PI / 4);
    const len = i % 2 === 0 ? cx * 0.96 : cx * 0.62;
    const g = ctx.createLinearGradient(0, 0, len, 0);
    g.addColorStop(0, 'rgba(255, 250, 210, 0.95)');
    g.addColorStop(0.45, 'rgba(255, 145, 30, 0.65)');
    g.addColorStop(1, 'rgba(255, 80, 0, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, -10);
    ctx.lineTo(len, 0);
    ctx.lineTo(0, 10);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
  return new THREE.CanvasTexture(c);
}

function makeSmokeTexture() {
  const s = 128;
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(s / 2, s / 2, 4, s / 2, s / 2, s / 2);
  g.addColorStop(0, 'rgba(220, 224, 232, 0.42)');
  g.addColorStop(0.5, 'rgba(180, 186, 198, 0.18)');
  g.addColorStop(1, 'rgba(160, 166, 178, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s, s);
  return new THREE.CanvasTexture(c);
}

export class Gun3DViewmodel {
  constructor(canvas) {
    this.canvas = canvas;
    this.ready = false;
    this.weapon = 'ak47';
    this.team = 'cyan';

    this.recoilZ = 0;
    this.recoilPitch = 0;
    this.recoilRoll = 0;
    this.boltBack = 0;
    this.triggerPull = 0;
    this.muzzleTimer = 0;
    this.swayTime = 0;
    this.tiltX = 0;
    this.tiltY = 0;

    this.shells = [];
    this.smoke = [];
    this.tracers = [];
    this.models = {};
    this.parts = {};
    this.muzzleWorldVec = new THREE.Vector3();
    this.projVec = new THREE.Vector3();
    this.lastMuzzleScreen = { x: window.innerWidth * 0.5, y: window.innerHeight * 0.42 };
    this.reloadZone = { x: 0, y: 0, w: 0, h: 0 };

    this.init();
  }

  init() {
    if (!this.canvas) return;
    try {
      this.renderer = new THREE.WebGLRenderer({
        canvas: this.canvas,
        alpha: true,
        antialias: true,
        powerPreference: 'high-performance',
      });
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 1.22;
      this.renderer.setClearColor(0x000000, 0);

      this.scene = new THREE.Scene();
      this.camera = new THREE.PerspectiveCamera(48, window.innerWidth / Math.max(1, window.innerHeight), 0.02, 30);

      // 3-point realistic AR lighting + dynamic muzzle flash PointLight
      const hemi = new THREE.HemisphereLight(0xdcebff, 0x2b241c, 1.45);
      this.scene.add(hemi);

      const keyLight = new THREE.DirectionalLight(0xfff2db, 2.2);
      keyLight.position.set(-1.5, 2.4, 2.2);
      this.scene.add(keyLight);

      const rimLight = new THREE.DirectionalLight(0x6adfff, 1.15);
      rimLight.position.set(2.2, 1.1, -1.6);
      this.scene.add(rimLight);

      const fillLight = new THREE.DirectionalLight(0xffcb99, 0.55);
      fillLight.position.set(0.8, -1.2, 1.4);
      this.scene.add(fillLight);

      this.muzzleLight = new THREE.PointLight(0xff8e2b, 0, 2.8, 1.6);
      this.scene.add(this.muzzleLight);

      // Shared procedural PBR materials
      const woodTex = makeWoodTextures();
      const steelTex = makeSteelTextures();
      const gripMap = makeGripTexture();
      this.flashTex = makeMuzzleFlashTexture();
      this.smokeTex = makeSmokeTexture();

      this.matWood = new THREE.MeshStandardMaterial({
        map: woodTex.map,
        bumpMap: woodTex.bumpMap,
        bumpScale: 0.004,
        roughness: 0.36,
        metalness: 0.06,
      });

      this.matSteel = new THREE.MeshStandardMaterial({
        map: steelTex.map,
        bumpMap: steelTex.bumpMap,
        bumpScale: 0.0025,
        color: 0x3b424d,
        roughness: 0.34,
        metalness: 0.86,
      });

      this.matDarkSteel = new THREE.MeshStandardMaterial({
        map: steelTex.map,
        color: 0x1c2026,
        roughness: 0.42,
        metalness: 0.82,
      });

      this.matChrome = new THREE.MeshStandardMaterial({
        color: 0xd8e0ea,
        roughness: 0.22,
        metalness: 0.96,
      });

      this.matGrip = new THREE.MeshStandardMaterial({
        map: gripMap,
        roughness: 0.62,
        metalness: 0.08,
      });

      this.matBrass = new THREE.MeshStandardMaterial({
        color: 0xf0bd48,
        roughness: 0.22,
        metalness: 0.95,
      });

      // Root viewmodel rig
      this.rig = new THREE.Group();
      this.scene.add(this.rig);

      this.buildAK47();
      this.buildPulse();
      this.buildScatter();
      this.buildRailgun();
      this.buildSMG();

      // Volumetric multi-plane 3D muzzle flash attached per-frame to active muzzle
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
      const p3 = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.14), flashMat);
      p3.rotation.y = Math.PI / 2;
      p3.rotation.x = Math.PI / 2;
      this.flashGroup.add(p1, p2, p3);
      this.flashGroup.visible = false;
      this.rig.add(this.flashGroup);

      // Shared shell casing geometry
      this.shellGeo = new THREE.CylinderGeometry(0.0052, 0.0056, 0.036, 8);
      this.shellGeo.rotateZ(Math.PI / 2);

      // Listen softly to device orientation for subtle 3D parallax sway
      window.addEventListener('deviceorientation', this.handleTilt, { passive: true });
      window.addEventListener('resize', () => this.resize());

      this.selectWeapon('ak47');
      this.resize();
      this.ready = true;
    } catch (err) {
      console.warn('[Gun3D] WebGL initialization failed, falling back to 2D viewmodel:', err?.message || err);
      this.ready = false;
    }
  }

  handleTilt = (e) => {
    if (Number.isFinite(e.gamma)) this.tiltX = clamp(e.gamma / 40, -1, 1);
    if (Number.isFinite(e.beta)) this.tiltY = clamp((e.beta - 60) / 40, -1, 1);
  };

  resize() {
    if (!this.renderer || !this.camera) return;
    const w = window.innerWidth;
    const h = Math.max(1, window.innerHeight);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();

    // Update generous bottom-right tap-to-reload region covering the 3D AK-47 & magazine
    this.reloadZone = w < h
      ? { x: w * 0.25, y: h * 0.56, w: w * 0.72, h: h * 0.24 }
      : { x: w * 0.45, y: h * 0.48, w: w * 0.52, h: h * 0.34 };
  }

  isPointOnWeapon(sx, sy) {
    const z = this.reloadZone;
    return sx >= z.x && sx <= z.x + z.w && sy >= z.y && sy <= z.y + z.h;
  }

  selectWeapon(id) {
    this.weapon = this.models[id] ? id : 'ak47';
    for (const [k, grp] of Object.entries(this.models)) {
      grp.visible = k === this.weapon;
    }
  }

  buildAK47() {
    const root = new THREE.Group();

    // 1. Stamped Steel Receiver (z: +0.08 back -> -0.18 front)
    const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.039, 0.068, 0.26), this.matSteel);
    receiver.position.set(0, -0.004, -0.05);
    root.add(receiver);

    // Side rivets (authentic AKM stamped receiver look)
    const rivetGeo = new THREE.SphereGeometry(0.0032, 6, 6);
    for (const sx of [-0.02, 0.02]) {
      for (const [ry, rz] of [[0.012, -0.16], [-0.02, -0.16], [0.01, 0.04], [-0.022, 0.04], [-0.018, -0.07]]) {
        const riv = new THREE.Mesh(rivetGeo, this.matChrome);
        riv.position.set(sx, ry, rz);
        root.add(riv);
      }
    }

    // Ribbed top dust cover arch
    const dustGeo = new THREE.CylinderGeometry(0.0205, 0.0205, 0.242, 12, 1, false, 0, Math.PI);
    dustGeo.rotateX(Math.PI / 2);
    dustGeo.rotateZ(Math.PI / 2);
    const dust = new THREE.Mesh(dustGeo, this.matSteel);
    dust.position.set(0, 0.029, -0.043);
    root.add(dust);
    // Raised reinforcing ribs on dust cover
    for (let i = 0; i < 4; i++) {
      const rib = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.006, 0.012), this.matDarkSteel);
      rib.position.set(0, 0.048, -0.12 + i * 0.045);
      root.add(rib);
    }

    // Right-side safety selector lever
    const selector = new THREE.Mesh(new THREE.BoxGeometry(0.005, 0.012, 0.095), this.matDarkSteel);
    selector.position.set(0.022, 0.005, -0.04);
    selector.rotation.x = 0.08;
    root.add(selector);

    // Dark recessed chamber behind bolt
    const chamber = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.022, 0.095), new THREE.MeshBasicMaterial({ color: 0x050608 }));
    chamber.position.set(0.016, 0.019, -0.09);
    root.add(chamber);

    // Brass cartridge visible inside chamber when bolt kicks back
    const chamberRound = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.04, 8), this.matBrass);
    chamberRound.rotation.x = Math.PI / 2;
    chamberRound.position.set(0.012, 0.016, -0.095);
    root.add(chamberRound);

    // Animated brushed steel bolt carrier & charging handle
    const boltGroup = new THREE.Group();
    const boltBody = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.022, 0.115), this.matChrome);
    boltBody.position.set(0.018, 0.02, -0.095);
    boltGroup.add(boltBody);
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.0055, 0.0045, 0.036, 8), this.matChrome);
    handle.rotation.z = Math.PI / 2;
    handle.position.set(0.038, 0.02, -0.12);
    boltGroup.add(handle);
    root.add(boltGroup);

    // 2. Classic Russian Walnut Wood Buttstock (ExtrudeGeometry)
    const stockShape = new THREE.Shape();
    stockShape.moveTo(0.08, 0.024);
    stockShape.lineTo(0.32, -0.005);
    stockShape.lineTo(0.32, -0.105);
    stockShape.lineTo(0.25, -0.092);
    stockShape.lineTo(0.08, -0.036);
    stockShape.closePath();
    const stockGeo = new THREE.ExtrudeGeometry(stockShape, {
      depth: 0.036,
      bevelEnabled: true,
      bevelThickness: 0.004,
      bevelSize: 0.003,
      bevelSegments: 2,
    });
    // Map shape X (+Z rear) into -X rotated around Y so stock extends cleanly toward +Z (back)
    stockGeo.translate(0, 0, -0.018);
    stockGeo.rotateY(-Math.PI / 2);
    const stock = new THREE.Mesh(stockGeo, this.matWood);
    root.add(stock);
    // Steel buttplate
    const buttPlate = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.105, 0.01), this.matDarkSteel);
    buttPlate.position.set(0, -0.055, 0.324);
    root.add(buttPlate);

    // 3. Textured Bakelite/Wood Pistol Grip + Trigger Guard + Animated Trigger
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.031, 0.115, 0.044), this.matGrip);
    grip.position.set(0, -0.082, 0.045);
    grip.rotation.x = -0.34;
    root.add(grip);

    const guardBottom = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.005, 0.068), this.matDarkSteel);
    guardBottom.position.set(0, -0.068, -0.012);
    root.add(guardBottom);
    const guardFront = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.032, 0.005), this.matDarkSteel);
    guardFront.position.set(0, -0.052, -0.044);
    root.add(guardFront);
    const trigger = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.028, 0.007), this.matChrome);
    trigger.position.set(0, -0.048, 0.005);
    trigger.rotation.x = 0.28;
    root.add(trigger);

    // 4. Curved 30-Round Banana Magazine (inside magPivot for rock-and-lock reload!)
    const magPivot = new THREE.Group();
    magPivot.position.set(0, -0.032, -0.095);

    const magShape = new THREE.Shape();
    magShape.moveTo(-0.028, 0.004);
    magShape.lineTo(0.032, 0.004);
    magShape.quadraticCurveTo(0.055, -0.11, 0.105, -0.205);
    magShape.lineTo(0.048, -0.228);
    magShape.quadraticCurveTo(-0.008, -0.125, -0.028, 0.004);

    const magGeo = new THREE.ExtrudeGeometry(magShape, {
      depth: 0.028,
      bevelEnabled: true,
      bevelThickness: 0.003,
      bevelSize: 0.0025,
      bevelSegments: 2,
    });
    magGeo.translate(0, 0, -0.014);
    magGeo.rotateY(Math.PI / 2); // curves forward toward -Z!
    const magMesh = new THREE.Mesh(magGeo, this.matSteel);
    magPivot.add(magMesh);

    // Magazine steel floorplate
    const floorPlate = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.009, 0.064), this.matDarkSteel);
    floorPlate.position.set(0, -0.218, -0.075);
    floorPlate.rotation.x = 0.4;
    magPivot.add(floorPlate);

    root.add(magPivot);

    // 5. Rear Sight Leaf Block
    const rearSightBase = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.026, 0.072), this.matDarkSteel);
    rearSightBase.position.set(0, 0.038, -0.205);
    root.add(rearSightBase);

    // 6. Ribbed Wooden Handguards (upper & lower furniture)
    const lowerHand = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.038, 0.165), this.matWood);
    lowerHand.position.set(0, 0.0, -0.285);
    root.add(lowerHand);
    const upperHand = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.019, 0.135, 10), this.matWood);
    upperHand.rotation.x = Math.PI / 2;
    upperHand.position.set(0, 0.038, -0.282);
    root.add(upperHand);

    // Cooling vent slots along handguard sides
    for (let i = 0; i < 3; i++) {
      const vent = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.008, 0.02), this.matDarkSteel);
      vent.position.set(0, 0.024, -0.245 - i * 0.036);
      root.add(vent);
    }

    // Steel front retainer ferrule cap
    const ferrule = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.056, 0.018), this.matDarkSteel);
    ferrule.position.set(0, 0.012, -0.372);
    root.add(ferrule);

    // 7. Barrel, Gas Tube, Gas Block, Cleaning Rod, Front Sight Post & Slanted Muzzle Brake
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.0105, 0.0115, 0.36, 12), this.matDarkSteel);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.012, -0.375);
    root.add(barrel);

    const gasTube = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.22, 10), this.matSteel);
    gasTube.rotation.x = Math.PI / 2;
    gasTube.position.set(0, 0.042, -0.295);
    root.add(gasTube);

    const gasBlock = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.052, 0.034), this.matDarkSteel);
    gasBlock.position.set(0, 0.027, -0.415);
    gasBlock.rotation.x = 0.25;
    root.add(gasBlock);

    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.0032, 0.0032, 0.30, 8), this.matSteel);
    rod.rotation.x = Math.PI / 2;
    rod.position.set(0, -0.008, -0.365);
    root.add(rod);

    // Iconic AK-47 hooded triangle front sight post
    const sightBase = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.058, 0.024), this.matDarkSteel);
    sightBase.position.set(0, 0.038, -0.505);
    root.add(sightBase);
    const wingL = new THREE.Mesh(new THREE.BoxGeometry(0.0035, 0.028, 0.018), this.matDarkSteel);
    wingL.position.set(-0.01, 0.068, -0.505);
    root.add(wingL);
    const wingR = wingL.clone();
    wingR.position.x = 0.01;
    root.add(wingR);
    const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.0022, 0.0022, 0.026, 6), this.matChrome);
    pin.position.set(0, 0.064, -0.505);
    root.add(pin);

    // Slanted AKM muzzle brake
    const brake = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.013, 0.052, 10), this.matSteel);
    brake.rotation.x = Math.PI / 2;
    brake.position.set(0, 0.012, -0.562);
    root.add(brake);
    const bore = new THREE.Mesh(new THREE.CircleGeometry(0.009, 10), new THREE.MeshBasicMaterial({ color: 0x050608 }));
    bore.rotation.y = Math.PI;
    bore.position.set(0, 0.012, -0.589);
    root.add(bore);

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
    const glowMat = new THREE.MeshStandardMaterial({ color: 0x00f0ff, emissive: 0x00b8ff, emissiveIntensity: 1.5, roughness: 0.25 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.078, 0.42), this.matDarkSteel);
    body.position.set(0, 0, -0.14);
    root.add(body);
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.014, 0.3), glowMat);
    strip.position.set(0.025, 0.018, -0.18);
    root.add(strip);
    const stripL = strip.clone();
    stripL.position.x = -0.025;
    root.add(stripL);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.016, 0.22, 10), this.matSteel);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.014, -0.42);
    root.add(barrel);
    const magPivot = new THREE.Group();
    magPivot.position.set(0, -0.04, -0.08);
    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.14, 0.055), glowMat);
    mag.position.set(0, -0.06, 0);
    magPivot.add(mag);
    root.add(magPivot);
    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.082, 0.24), this.matSteel);
    stock.position.set(0, -0.02, 0.18);
    root.add(stock);
    this.models.pulse = root;
    this.parts.pulse = { magPivot, muzzleLocal: new THREE.Vector3(0, 0.014, -0.54) };
    this.rig.add(root);
  }

  buildScatter() {
    const root = new THREE.Group();
    const orangeMat = new THREE.MeshStandardMaterial({ color: 0xff9d42, emissive: 0xff6200, emissiveIntensity: 1.2, roughness: 0.3 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.064, 0.088, 0.38), this.matSteel);
    body.position.set(0, 0, -0.12);
    root.add(body);
    for (const sx of [-0.018, 0.018]) {
      const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.3, 10), this.matDarkSteel);
      tube.rotation.x = Math.PI / 2;
      tube.position.set(sx, 0.016, -0.38);
      root.add(tube);
    }
    const coil = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.03, 0.12), orangeMat);
    coil.position.set(0, 0.015, -0.22);
    root.add(coil);
    const magPivot = new THREE.Group();
    magPivot.position.set(0, -0.04, -0.14);
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 0.075, 14), orangeMat);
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
    const coreMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0x99eeff, emissiveIntensity: 2.0 });
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.082, 0.32), this.matDarkSteel);
    chassis.position.set(0, -0.005, -0.04);
    root.add(chassis);
    for (const sy of [-0.016, 0.028]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.022, 0.48), this.matSteel);
      rail.position.set(0, sy, -0.36);
      root.add(rail);
    }
    const beamCore = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.018, 0.46), coreMat);
    beamCore.position.set(0, 0.006, -0.35);
    root.add(beamCore);
    const scope = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.16, 12), this.matDarkSteel);
    scope.rotation.x = Math.PI / 2;
    scope.position.set(0, 0.068, -0.08);
    root.add(scope);
    this.models.railgun = root;
    this.parts.railgun = { muzzleLocal: new THREE.Vector3(0, 0.006, -0.62) };
    this.rig.add(root);
  }

  buildSMG() {
    const root = new THREE.Group();
    const limeMat = new THREE.MeshStandardMaterial({ color: 0xa8ff60, emissive: 0x62cc22, emissiveIntensity: 1.2 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.068, 0.25), this.matSteel);
    body.position.set(0, 0, -0.08);
    root.add(body);
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.012, 0.12), limeMat);
    strip.position.set(0, 0.014, -0.14);
    root.add(strip);
    const magPivot = new THREE.Group();
    magPivot.position.set(0, -0.03, -0.08);
    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.16, 0.034), this.matDarkSteel);
    mag.position.set(0, -0.075, 0);
    magPivot.add(mag);
    root.add(magPivot);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.14, 10), this.matDarkSteel);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.01, -0.25);
    root.add(barrel);
    this.models.smg = root;
    this.parts.smg = { magPivot, muzzleLocal: new THREE.Vector3(0, 0.01, -0.34) };
    this.rig.add(root);
  }

  triggerShot(weapon) {
    if (!this.ready) return;
    if (weapon && weapon !== this.weapon) this.selectWeapon(weapon);

    this.recoilZ = weapon === 'railgun' ? 0.13 : weapon === 'scatter' ? 0.12 : weapon === 'ak47' ? 0.075 : 0.04;
    this.recoilPitch = weapon === 'railgun' ? 0.24 : weapon === 'scatter' ? 0.22 : weapon === 'ak47' ? 0.125 : 0.055;
    this.recoilRoll = (Math.random() - 0.5) * (weapon === 'ak47' ? 0.07 : 0.04);
    this.boltBack = 1.0;
    this.triggerPull = 1.0;
    this.muzzleTimer = weapon === 'railgun' ? 0.16 : weapon === 'scatter' ? 0.12 : 0.068;

    const part = this.parts[this.weapon];
    if (!part) return;

    // Position volumetric muzzle flash + orange lighting right at the active barrel tip!
    const mLocal = part.muzzleLocal;
    this.flashGroup.position.copy(mLocal);
    this.flashGroup.rotation.z = Math.random() * Math.PI * 2;
    const fScale = weapon === 'railgun' ? 1.5 : weapon === 'scatter' ? 1.35 : weapon === 'ak47' ? 1.15 : 0.72;
    this.flashGroup.scale.setScalar(fScale * (0.85 + Math.random() * 0.35));
    this.flashGroup.visible = true;

    const muzzleWorld = mLocal.clone().applyMatrix4(this.rig.matrixWorld);
    this.muzzleLight.position.copy(muzzleWorld);
    this.muzzleLight.color.setHex(
      weapon === 'pulse' ? 0x00f0ff : weapon === 'smg' ? 0x9eff55 : weapon === 'railgun' ? 0xffffff : 0xff8a22
    );
    this.muzzleLight.intensity = weapon === 'railgun' ? 10 : 7.5;

    // Spawn 3D spinning brass 7.62×39mm shell casing for AK-47 / SMG!
    if ((weapon === 'ak47' || weapon === 'smg') && part.ejectLocal) {
      const eWorld = part.ejectLocal.clone().applyMatrix4(this.rig.matrixWorld);
      const shell = new THREE.Mesh(this.shellGeo, this.matBrass);
      shell.position.copy(eWorld);
      this.scene.add(shell);
      this.shells.push({
        mesh: shell,
        vx: 1.05 + Math.random() * 0.65,
        vy: 1.15 + Math.random() * 0.55,
        vz: 0.25 + (Math.random() - 0.5) * 0.4,
        rx: (Math.random() - 0.5) * 24,
        ry: 14 + Math.random() * 14,
        rz: (Math.random() - 0.5) * 18,
        life: 0.85,
      });
      if (this.shells.length > 20) {
        const old = this.shells.shift();
        this.scene.remove(old.mesh);
      }
    }

    // Spawn translucent curling 3D muzzle smoke puff
    const smokeMat = new THREE.SpriteMaterial({
      map: this.smokeTex,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    });
    const puff = new THREE.Sprite(smokeMat);
    puff.position.copy(muzzleWorld);
    puff.scale.setScalar(0.11);
    this.scene.add(puff);
    this.smoke.push({
      sprite: puff,
      vy: 0.22 + Math.random() * 0.14,
      vz: -0.6 - Math.random() * 0.35,
      vx: (Math.random() - 0.5) * 0.12,
      life: 0.55,
      maxLife: 0.55,
    });
    if (this.smoke.length > 14) {
      const old = this.smoke.shift();
      this.scene.remove(old.sprite);
      old.sprite.material.dispose();
    }

    // Spawn blazing 3D bullet tracer zooming down-range toward center crosshair!
    const tColor = weapon === 'ak47' ? 0xffc14d : weapon === 'pulse' ? 0x00f0ff : weapon === 'smg' ? 0xb4ff6e : weapon === 'scatter' ? 0xff9d42 : 0xffffff;
    const tLen = weapon === 'railgun' ? 2.4 : 0.72;
    const tracerGeo = new THREE.BoxGeometry(0.012, 0.012, tLen);
    const tracerMat = new THREE.MeshBasicMaterial({ color: tColor, transparent: true, opacity: 0.95 });
    const tracer = new THREE.Mesh(tracerGeo, tracerMat);
    tracer.position.copy(muzzleWorld);
    tracer.lookAt(0, 0.12, -8);
    this.scene.add(tracer);
    this.tracers.push({
      mesh: tracer,
      dir: new THREE.Vector3(0, 0.12, -8).sub(muzzleWorld).normalize(),
      speed: weapon === 'railgun' ? 26 : 19,
      life: weapon === 'railgun' ? 0.22 : 0.16,
      maxLife: weapon === 'railgun' ? 0.22 : 0.16,
    });
  }

  getMuzzleScreenPos() {
    return this.lastMuzzleScreen;
  }

  render({ weapon = 'ak47', team = 'cyan', reloading = false, reloadFrac = 0, isPlaying = false, dt = 0.016 }) {
    if (!this.ready) return;
    if (weapon !== this.weapon) this.selectWeapon(weapon);
    this.team = team;

    this.swayTime += dt;
    this.recoilZ = Math.max(0, this.recoilZ - dt * 0.58);
    this.recoilPitch = Math.max(0, this.recoilPitch - dt * 0.95);
    this.recoilRoll *= Math.exp(-14 * dt);
    this.boltBack = Math.max(0, this.boltBack - dt * 11);
    this.triggerPull = Math.max(0, this.triggerPull - dt * 14);
    this.muzzleTimer = Math.max(0, this.muzzleTimer - dt);

    if (this.muzzleTimer <= 0) {
      this.flashGroup.visible = false;
      this.muzzleLight.intensity = Math.max(0, this.muzzleLight.intensity - dt * 85);
    }

    const isPortrait = this.camera.aspect < 1;
    const basePos = isPortrait
      ? { x: 0.22, y: -0.25, z: -0.78 }
      : { x: 0.30, y: -0.25, z: -0.64 };
    const baseRot = isPortrait
      ? { x: 0.07, y: 0.16, z: -0.02 }
      : { x: 0.05, y: 0.21, z: -0.02 };

    // Idle breathing + gyro tilt parallax
    const swayX = Math.sin(this.swayTime * 1.4) * 0.008 - this.tiltX * 0.025;
    const swayY = Math.cos(this.swayTime * 2.2) * 0.006 - this.tiltY * 0.018;

    // Realistic 3D AK-47 rock-and-lock reload animation
    let relRoll = 0;
    let relPitch = 0;
    let relLift = 0;
    let magRotX = 0;
    let magDropY = 0;
    let relBolt = 0;

    if (reloading) {
      const p = clamp(reloadFrac, 0, 1);
      // Roll rifle inward so the right side & curved magazine are dramatically displayed!
      const rollEnv = p < 0.18 ? p / 0.18 : p > 0.82 ? (1 - p) / 0.18 : 1;
      relRoll = 0.42 * rollEnv;
      relPitch = 0.14 * rollEnv;
      relLift = 0.035 * rollEnv;

      // Authentic AK-47 rock-and-lock: rock bottom tip forward (+X) to unhook, drop down, insert fresh mag
      if (p >= 0.14 && p < 0.44) {
        const k = (p - 0.14) / 0.30;
        magRotX = 0.52 * k;
        magDropY = -0.45 * k * k;
      } else if (p >= 0.44 && p < 0.48) {
        magRotX = 0.52;
        magDropY = -0.48;
      } else if (p >= 0.48 && p < 0.72) {
        const k = (p - 0.48) / 0.24;
        magRotX = 0.52 * (1 - k);
        magDropY = -0.45 * (1 - k) * (1 - k);
      }

      // Rack steel bolt charging handle back & slam forward (0.74..0.93)
      if (p >= 0.74 && p <= 0.93) {
        relBolt = Math.sin(((p - 0.74) / 0.19) * Math.PI);
      }
    }

    // Lobby showcase mode gently displays the 3D AK-47 gleaming in the background!
    if (!isPlaying) {
      this.rig.position.set(0.08, -0.18, -0.82);
      this.rig.rotation.set(0.08, 0.88 + Math.sin(this.swayTime * 0.5) * 0.28, -0.04);
    } else {
      this.rig.position.set(
        basePos.x + swayX,
        basePos.y + swayY + relLift,
        basePos.z + this.recoilZ
      );
      this.rig.rotation.set(
        baseRot.x + this.recoilPitch + relPitch,
        baseRot.y,
        baseRot.z + this.recoilRoll + relRoll
      );
    }

    // Apply per-weapon animated subparts (bolt, curved mag, trigger)
    const activeParts = this.parts[this.weapon];
    if (activeParts) {
      if (activeParts.boltGroup) {
        activeParts.boltGroup.position.z = Math.max(this.boltBack, relBolt) * 0.085;
      }
      if (activeParts.trigger) {
        activeParts.trigger.rotation.x = 0.28 - this.triggerPull * 0.35;
      }
      if (activeParts.magPivot) {
        activeParts.magPivot.rotation.x = magRotX;
        activeParts.magPivot.position.y = (this.weapon === 'ak47' ? -0.032 : this.weapon === 'smg' ? -0.03 : -0.04) + magDropY;
      }
    }

    this.rig.updateMatrixWorld(true);

    // Project active muzzle tip into 2D screen coords for synchronized AR hit sparks
    if (activeParts?.muzzleLocal) {
      this.muzzleWorldVec.copy(activeParts.muzzleLocal).applyMatrix4(this.rig.matrixWorld);
      this.projVec.copy(this.muzzleWorldVec).project(this.camera);
      this.lastMuzzleScreen = {
        x: (this.projVec.x * 0.5 + 0.5) * window.innerWidth,
        y: (-this.projVec.y * 0.5 + 0.5) * window.innerHeight,
      };
    }

    // Update 3D spinning brass shells
    for (let i = this.shells.length - 1; i >= 0; i--) {
      const s = this.shells[i];
      s.life -= dt;
      if (s.life <= 0) {
        this.scene.remove(s.mesh);
        this.shells.splice(i, 1);
        continue;
      }
      s.vy -= 5.8 * dt;
      s.mesh.position.x += s.vx * dt;
      s.mesh.position.y += s.vy * dt;
      s.mesh.position.z += s.vz * dt;
      s.mesh.rotation.x += s.rx * dt;
      s.mesh.rotation.y += s.ry * dt;
      s.mesh.rotation.z += s.rz * dt;
    }

    // Update 3D curling smoke puffs
    for (let i = this.smoke.length - 1; i >= 0; i--) {
      const p = this.smoke[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.scene.remove(p.sprite);
        p.sprite.material.dispose();
        this.smoke.splice(i, 1);
        continue;
      }
      const prog = 1 - p.life / p.maxLife;
      p.sprite.position.x += p.vx * dt;
      p.sprite.position.y += p.vy * dt;
      p.sprite.position.z += p.vz * dt;
      p.sprite.scale.setScalar(0.11 + prog * 0.36);
      p.sprite.material.opacity = (1 - prog) * 0.45;
    }

    // Update 3D hot tracer bullets
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const t = this.tracers[i];
      t.life -= dt;
      if (t.life <= 0) {
        this.scene.remove(t.mesh);
        t.mesh.geometry.dispose();
        t.mesh.material.dispose();
        this.tracers.splice(i, 1);
        continue;
      }
      t.mesh.position.addScaledVector(t.dir, t.speed * dt);
      t.mesh.material.opacity = clamp(t.life / t.maxLife, 0, 1);
    }

    this.renderer.render(this.scene, this.camera);
  }
}
