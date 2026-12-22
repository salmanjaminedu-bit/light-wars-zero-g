// Real-time 3D WebGL First-Person AK-47 WITH ARTICULATED 3D HANDS & FOREARMS!
// Uses bundled Three.js r170 (100% offline inside APK).
// Features:
//   - Realistic walnut wood + stamped blued steel + chrome bolt PBR AK-47
//   - Procedural PMREM studio reflection map (zero downloads, shiny steel & brass!)
//   - Articulated right hand on pistol grip + trigger finger moving on EVERY shot
//   - Animated left hand gripping wooden handguard -> drops curved mag -> inserts fresh mag -> racks bolt!
//   - Pre-allocated object pools for brass shells, smoke, and tracers (zero GC lag!)
//   - Landscape FPS shoulder stance + true centered Scope/ADS iron-sight view

import * as THREE from '../vendor/three.module.min.js';

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function makeWoodTexture() {
  const w = 256, h = 128;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#8d481b');
  g.addColorStop(0.5, '#b26128');
  g.addColorStop(1, '#58280c');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 42; i++) {
    const y0 = (i / 42) * h;
    ctx.strokeStyle = i % 3 === 0 ? 'rgba(34,13,4,0.45)' : 'rgba(225,142,72,0.24)';
    ctx.lineWidth = 1.4 + Math.random() * 1.5;
    ctx.beginPath();
    for (let x = 0; x <= w; x += 28) {
      const wave = Math.sin(x * 0.028 + i * 0.65) * 3.5;
      if (x === 0) ctx.moveTo(x, y0 + wave);
      else ctx.lineTo(x, y0 + wave);
    }
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function makeSteelTexture() {
  const s = 128;
  const c = document.createElement('canvas');
  c.width = s; c.height = s;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#333b48';
  ctx.fillRect(0, 0, s, s);
  for (let i = 0; i < 450; i++) {
    const shade = Math.random() < 0.5 ? 255 : 0;
    ctx.fillStyle = `rgba(${shade},${shade},${shade},0.055)`;
    ctx.fillRect(Math.random() * s, Math.random() * s, 10 + Math.random() * 16, 1);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeSleeveTexture() {
  const s = 128;
  const c = document.createElement('canvas');
  c.width = s; c.height = s;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#374238';
  ctx.fillRect(0, 0, s, s);
  // Subtle tactical ripstop camo weave
  ctx.strokeStyle = 'rgba(20,26,20,0.28)';
  ctx.lineWidth = 1;
  for (let i = 0; i < s; i += 8) {
    ctx.beginPath();
    ctx.moveTo(i, 0); ctx.lineTo(i, s);
    ctx.moveTo(0, i); ctx.lineTo(s, i);
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(72,82,64,0.28)';
  for (let i = 0; i < 18; i++) {
    ctx.fillRect(Math.random() * s, Math.random() * s, 18 + Math.random() * 20, 12 + Math.random() * 14);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function makeMuzzleFlashTexture() {
  const s = 128;
  const c = document.createElement('canvas');
  c.width = s; c.height = s;
  const ctx = c.getContext('2d');
  const cx = s / 2;
  const rad = ctx.createRadialGradient(cx, cx, 3, cx, cx, cx);
  rad.addColorStop(0, 'rgba(255,255,240,1)');
  rad.addColorStop(0.28, 'rgba(255,205,80,0.92)');
  rad.addColorStop(0.6, 'rgba(255,105,18,0.48)');
  rad.addColorStop(1, 'rgba(255,60,0,0)');
  ctx.fillStyle = rad;
  ctx.fillRect(0, 0, s, s);
  ctx.save();
  ctx.translate(cx, cx);
  for (let i = 0; i < 8; i++) {
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = 'rgba(255,220,130,0.78)';
    ctx.beginPath();
    ctx.moveTo(0, -6);
    ctx.lineTo(i % 2 === 0 ? cx * 0.96 : cx * 0.6, 0);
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
  c.width = s; c.height = s;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(s / 2, s / 2, 2, s / 2, s / 2, s / 2);
  g.addColorStop(0, 'rgba(220,224,232,0.42)');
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
      this.renderer.setClearColor(0x000000, 0);

      this.scene = new THREE.Scene();
      this.camera = new THREE.PerspectiveCamera(50, window.innerWidth / Math.max(1, window.innerHeight), 0.02, 24);

      // Lightweight procedural studio env map so steel, chrome & brass gleam cleanly offline!
      try {
        const pmrem = new THREE.PMREMGenerator(this.renderer);
        const envScene = new THREE.Scene();
        envScene.background = new THREE.Color(0x1f2530);
        const stripTop = new THREE.Mesh(new THREE.PlaneGeometry(6, 2), new THREE.MeshBasicMaterial({ color: 0xfff5e4 }));
        stripTop.position.set(0, 3, 0); stripTop.rotation.x = Math.PI / 2;
        const stripSide = new THREE.Mesh(new THREE.PlaneGeometry(4, 3), new THREE.MeshBasicMaterial({ color: 0x62d9ff }));
        stripSide.position.set(3.5, 1, -1); stripSide.rotation.y = -Math.PI / 2;
        envScene.add(stripTop, stripSide);
        this.scene.environment = pmrem.fromScene(envScene, 0.04).texture;
        pmrem.dispose();
      } catch {
        // Safe fallback on ultra-old WebGL1 drivers
      }

      const hemi = new THREE.HemisphereLight(0xeef5ff, 0x382a1f, 1.45);
      this.scene.add(hemi);
      const keyLight = new THREE.DirectionalLight(0xfff1db, 2.0);
      keyLight.position.set(-1.5, 2.4, 2.1);
      this.scene.add(keyLight);
      const rimLight = new THREE.DirectionalLight(0x6de3ff, 1.0);
      rimLight.position.set(2.2, 1.0, -1.4);
      this.scene.add(rimLight);

      this.muzzleLight = new THREE.PointLight(0xff8e2b, 0, 2.8, 1.6);
      this.scene.add(this.muzzleLight);

      const woodMap = makeWoodTexture();
      const steelMap = makeSteelTexture();
      const sleeveMap = makeSleeveTexture();
      this.flashTex = makeMuzzleFlashTexture();
      this.smokeTex = makeSmokeTexture();

      this.matWood = new THREE.MeshStandardMaterial({ map: woodMap, roughness: 0.36, metalness: 0.06 });
      this.matSteel = new THREE.MeshStandardMaterial({ map: steelMap, color: 0x3f4754, roughness: 0.30, metalness: 0.88 });
      this.matDarkSteel = new THREE.MeshStandardMaterial({ color: 0x1e242c, roughness: 0.42, metalness: 0.82 });
      this.matChrome = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.20, metalness: 0.96 });
      this.matGrip = new THREE.MeshStandardMaterial({ color: 0x4b2413, roughness: 0.65, metalness: 0.05 });
      this.matBrass = new THREE.MeshStandardMaterial({ color: 0xf5c44c, roughness: 0.22, metalness: 0.94 });
      this.matGlove = new THREE.MeshStandardMaterial({ color: 0x20252b, roughness: 0.72, metalness: 0.12 });
      this.matKnuckle = new THREE.MeshStandardMaterial({ color: 0x11151a, roughness: 0.35, metalness: 0.45 });
      this.matSkin = new THREE.MeshStandardMaterial({ color: 0xc28f6b, roughness: 0.65, metalness: 0.02 });
      this.matSleeve = new THREE.MeshStandardMaterial({ map: sleeveMap, roughness: 0.88, metalness: 0.02 });

      this.rig = new THREE.Group();
      this.scene.add(this.rig);

      this.buildAK47();
      this.buildPulse();
      this.buildScatter();
      this.buildRailgun();
      this.buildSMG();
      this.buildHands();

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

      this.initPools();
      this.applyQuality(this.quality);
      window.addEventListener('resize', () => this.resize());
      this.selectWeapon('ak47');
      this.ready = true;
    } catch (err) {
      console.warn('[Gun3D] WebGL failed:', err?.message || err);
      this.ready = false;
    }
  }

  /**
   * Articulated first-person 3D tactical gloved hands & forearms gripping the rifle!
   */
  buildHands() {
    // --- RIGHT HAND (grips pistol grip + index finger on trigger) ---
    this.rightHand = new THREE.Group();
    this.rightHand.position.set(0.0, -0.088, 0.055);

    const rPalm = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.068, 0.068), this.matGlove);
    rPalm.position.set(0.015, 0.0, 0.008);
    this.rightHand.add(rPalm);

    const rKnuckle = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.056, 0.052), this.matKnuckle);
    rKnuckle.position.set(0.044, 0.006, 0.002);
    this.rightHand.add(rKnuckle);

    // 3 wrapped fingers on front of pistol grip
    for (let i = 0; i < 3; i++) {
      const f = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.014, 0.018), this.matGlove);
      f.position.set(-0.008, -0.004 - i * 0.017, -0.025);
      this.rightHand.add(f);
    }

    // Trigger finger (moves backward synchronously when firing!)
    this.triggerFinger = new THREE.Group();
    this.triggerFinger.position.set(0.022, 0.028, -0.01);
    const tfSeg = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.014, 0.052), this.matGlove);
    tfSeg.position.set(-0.006, 0.006, -0.026);
    this.triggerFinger.add(tfSeg);
    this.rightHand.add(this.triggerFinger);

    // Thumb wrapped left side
    const rThumb = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.02, 0.046), this.matGlove);
    rThumb.position.set(-0.022, 0.028, -0.002);
    rThumb.rotation.x = 0.25;
    this.rightHand.add(rThumb);

    // Wrist skin peek + cuff strap + right tactical jacket sleeve
    const rWrist = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.032, 0.048, 8), this.matSkin);
    rWrist.rotation.x = 0.95;
    rWrist.rotation.z = -0.35;
    rWrist.position.set(0.038, -0.036, 0.068);
    this.rightHand.add(rWrist);

    const rStrap = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.022, 8), this.matKnuckle);
    rStrap.rotation.x = 0.95;
    rStrap.rotation.z = -0.35;
    rStrap.position.set(0.044, -0.042, 0.082);
    this.rightHand.add(rStrap);

    const rSleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.056, 0.34, 10), this.matSleeve);
    rSleeve.rotation.x = 0.98;
    rSleeve.rotation.z = -0.36;
    rSleeve.position.set(0.098, -0.118, 0.225);
    this.rightHand.add(rSleeve);

    this.rig.add(this.rightHand);

    // --- LEFT HAND (cups wooden handguard; animated during reload to swap mag & rack bolt!) ---
    this.leftArm = new THREE.Group();
    this.leftRestPos = new THREE.Vector3(-0.012, -0.036, -0.275);
    this.leftArm.position.copy(this.leftRestPos);

    const lPalm = new THREE.Mesh(new THREE.BoxGeometry(0.066, 0.034, 0.084), this.matGlove);
    lPalm.position.set(0, -0.008, 0);
    this.leftArm.add(lPalm);

    const lKnuckle = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.048, 0.068), this.matKnuckle);
    lKnuckle.position.set(-0.032, 0.006, 0);
    this.leftArm.add(lKnuckle);

    // 4 fingers curling up the right side of the walnut handguard
    for (let i = 0; i < 4; i++) {
      const f = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.042, 0.015), this.matGlove);
      f.position.set(0.028, 0.016, -0.028 + i * 0.019);
      f.rotation.z = 0.18;
      this.leftArm.add(f);
    }
    // Thumb hugging left side of handguard
    const lThumb = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.016, 0.048), this.matGlove);
    lThumb.position.set(-0.026, 0.03, -0.012);
    lThumb.rotation.y = -0.18;
    this.leftArm.add(lThumb);

    // Left forearm & tactical olive sleeve angled cleanly from bottom-left!
    const lWrist = new THREE.Mesh(new THREE.CylinderGeometry(0.027, 0.031, 0.045, 8), this.matSkin);
    lWrist.rotation.x = 0.55;
    lWrist.rotation.z = 0.72;
    lWrist.position.set(-0.038, -0.032, 0.056);
    this.leftArm.add(lWrist);

    const lSleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.056, 0.42, 10), this.matSleeve);
    lSleeve.rotation.x = 0.58;
    lSleeve.rotation.z = 0.72;
    lSleeve.position.set(-0.145, -0.14, 0.215);
    this.leftArm.add(lSleeve);

    this.rig.add(this.leftArm);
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
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.smokeTex, transparent: true, opacity: 0, depthWrite: false }));
      sprite.visible = false;
      this.scene.add(sprite);
      this.smokePool.push({ sprite, life: 0, maxLife: 0.48, vx: 0, vy: 0, vz: 0 });
    }
    const tracerGeo = new THREE.BoxGeometry(0.012, 0.012, 0.76);
    for (let i = 0; i < 6; i++) {
      const mesh = new THREE.Mesh(tracerGeo, new THREE.MeshBasicMaterial({ color: 0xffc14d, transparent: true, opacity: 0.95 }));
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
    if (this.muzzleLight) this.muzzleLight.visible = quality !== 'smooth';
    this.resize();
  }

  resize() {
    if (!this.renderer || !this.camera) return;
    const w = window.innerWidth;
    const h = Math.max(1, window.innerHeight);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.reloadZone = { x: w * 0.34, y: h * 0.48, w: w * 0.38, h: h * 0.34 };
  }

  isPointOnWeapon(sx, sy) {
    const z = this.reloadZone;
    return sx >= z.x && sx <= z.x + z.w && sy >= z.y && sy <= z.y + z.h;
  }

  selectWeapon(id) {
    this.weapon = this.models[id] ? id : 'ak47';
    for (const [k, grp] of Object.entries(this.models)) grp.visible = k === this.weapon;
    if (this.leftArm) {
      if (this.weapon === 'smg') this.leftRestPos.set(-0.01, -0.04, -0.17);
      else if (this.weapon === 'railgun') this.leftRestPos.set(-0.012, -0.036, -0.24);
      else this.leftRestPos.set(-0.012, -0.036, -0.275);
    }
  }

  buildAK47() {
    const root = new THREE.Group();
    const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.068, 0.26), this.matSteel);
    receiver.position.set(0, -0.004, -0.05);
    root.add(receiver);

    // Side rivets
    const rivetGeo = new THREE.SphereGeometry(0.003, 5, 5);
    for (const sx of [-0.0205, 0.0205]) {
      for (const [ry, rz] of [[0.012, -0.16], [-0.02, -0.16], [0.01, 0.04], [-0.022, 0.04]]) {
        const riv = new THREE.Mesh(rivetGeo, this.matChrome);
        riv.position.set(sx, ry, rz);
        root.add(riv);
      }
    }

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

    const selector = new THREE.Mesh(new THREE.BoxGeometry(0.005, 0.012, 0.095), this.matDarkSteel);
    selector.position.set(0.022, 0.005, -0.04);
    root.add(selector);
    const chamber = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.022, 0.095), new THREE.MeshBasicMaterial({ color: 0x050608 }));
    chamber.position.set(0.016, 0.019, -0.09);
    root.add(chamber);

    const boltGroup = new THREE.Group();
    const boltBody = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.022, 0.115), this.matChrome);
    boltBody.position.set(0.018, 0.02, -0.095);
    boltGroup.add(boltBody);
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.0055, 0.0045, 0.038, 6), this.matChrome);
    handle.rotation.z = Math.PI / 2;
    handle.position.set(0.038, 0.02, -0.12);
    boltGroup.add(handle);
    root.add(boltGroup);

    // Walnut wood stock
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

    // Curved 30-Round Banana Magazine (animated!)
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

    // Barrel, gas tube, gas block, cleaning rod, front sight & slanted muzzle brake
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.0105, 0.0115, 0.36, 8), this.matDarkSteel);
    barrel.rotation.x = Math.PI / 2; barrel.position.set(0, 0.012, -0.375); root.add(barrel);
    const gasTube = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.22, 8), this.matSteel);
    gasTube.rotation.x = Math.PI / 2; gasTube.position.set(0, 0.042, -0.295); root.add(gasTube);
    const gasBlock = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.052, 0.034), this.matDarkSteel);
    gasBlock.position.set(0, 0.027, -0.415); gasBlock.rotation.x = 0.25; root.add(gasBlock);
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.0032, 0.0032, 0.30, 6), this.matSteel);
    rod.rotation.x = Math.PI / 2; rod.position.set(0, -0.008, -0.365); root.add(rod);
    const sightBase = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.058, 0.024), this.matDarkSteel);
    sightBase.position.set(0, 0.038, -0.505); root.add(sightBase);
    const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.0024, 0.0024, 0.026, 6), this.matChrome);
    pin.position.set(0, 0.064, -0.505); root.add(pin);
    const brake = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.013, 0.052, 8), this.matSteel);
    brake.rotation.x = Math.PI / 2; brake.position.set(0, 0.012, -0.562); root.add(brake);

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
    const glow = new THREE.MeshBasicMaterial({ color: 0x00f0ff });
    root.add(Object.assign(new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.078, 0.42), this.matDarkSteel), { position: new THREE.Vector3(0, 0, -0.14) }));
    root.add(Object.assign(new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.014, 0.3), glow), { position: new THREE.Vector3(0.025, 0.018, -0.18) }));
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.016, 0.22, 8), this.matSteel);
    barrel.rotation.x = Math.PI / 2; barrel.position.set(0, 0.014, -0.42); root.add(barrel);
    const magPivot = new THREE.Group(); magPivot.position.set(0, -0.04, -0.08);
    magPivot.add(Object.assign(new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.14, 0.055), glow), { position: new THREE.Vector3(0, -0.06, 0) }));
    root.add(magPivot);
    this.models.pulse = root;
    this.parts.pulse = { magPivot, muzzleLocal: new THREE.Vector3(0, 0.014, -0.54) };
    this.rig.add(root);
  }

  buildScatter() {
    const root = new THREE.Group();
    const orange = new THREE.MeshBasicMaterial({ color: 0xff9d42 });
    root.add(Object.assign(new THREE.Mesh(new THREE.BoxGeometry(0.064, 0.088, 0.38), this.matSteel), { position: new THREE.Vector3(0, 0, -0.12) }));
    for (const sx of [-0.018, 0.018]) {
      const t = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.3, 8), this.matDarkSteel);
      t.rotation.x = Math.PI / 2; t.position.set(sx, 0.016, -0.38); root.add(t);
    }
    const magPivot = new THREE.Group(); magPivot.position.set(0, -0.04, -0.14);
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 0.075, 10), orange);
    drum.rotation.z = Math.PI / 2; drum.position.set(0, -0.04, 0); magPivot.add(drum);
    root.add(magPivot);
    this.models.scatter = root;
    this.parts.scatter = { magPivot, muzzleLocal: new THREE.Vector3(0, 0.016, -0.54) };
    this.rig.add(root);
  }

  buildRailgun() {
    const root = new THREE.Group();
    root.add(Object.assign(new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.082, 0.32), this.matDarkSteel), { position: new THREE.Vector3(0, -0.005, -0.04) }));
    for (const sy of [-0.016, 0.028]) {
      root.add(Object.assign(new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.022, 0.48), this.matSteel), { position: new THREE.Vector3(0, sy, -0.36) }));
    }
    root.add(Object.assign(new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.018, 0.46), new THREE.MeshBasicMaterial({ color: 0xe8ffff })), { position: new THREE.Vector3(0, 0.006, -0.35) }));
    this.models.railgun = root;
    this.parts.railgun = { muzzleLocal: new THREE.Vector3(0, 0.006, -0.62) };
    this.rig.add(root);
  }

  buildSMG() {
    const root = new THREE.Group();
    root.add(Object.assign(new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.068, 0.25), this.matSteel), { position: new THREE.Vector3(0, 0, -0.08) }));
    root.add(Object.assign(new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.012, 0.12), new THREE.MeshBasicMaterial({ color: 0xa8ff60 })), { position: new THREE.Vector3(0, 0.014, -0.14) }));
    const magPivot = new THREE.Group(); magPivot.position.set(0, -0.03, -0.08);
    magPivot.add(Object.assign(new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.16, 0.034), this.matDarkSteel), { position: new THREE.Vector3(0, -0.075, 0) }));
    root.add(magPivot);
    this.models.smg = root;
    this.parts.smg = { magPivot, muzzleLocal: new THREE.Vector3(0, 0.01, -0.34) };
    this.rig.add(root);
  }

  triggerShot(weapon) {
    if (!this.ready || !this.enabled) return;
    if (weapon && weapon !== this.weapon) this.selectWeapon(weapon);
    this.recoilZ = weapon === 'railgun' ? 0.11 : weapon === 'scatter' ? 0.10 : weapon === 'ak47' ? 0.062 : 0.036;
    this.recoilPitch = weapon === 'railgun' ? 0.18 : weapon === 'scatter' ? 0.17 : weapon === 'ak47' ? 0.095 : 0.044;
    this.recoilRoll = (Math.random() - 0.5) * 0.045;
    this.boltBack = 1.0;
    this.triggerPull = 1.0;
    this.muzzleTimer = weapon === 'railgun' ? 0.14 : weapon === 'scatter' ? 0.10 : 0.062;

    const part = this.parts[this.weapon];
    if (!part) return;
    this.flashGroup.position.copy(part.muzzleLocal);
    this.flashGroup.rotation.z = Math.random() * Math.PI * 2;
    this.flashGroup.scale.setScalar(weapon === 'railgun' ? 1.4 : weapon === 'scatter' ? 1.25 : weapon === 'ak47' ? 1.1 : 0.7);
    this.flashGroup.visible = true;

    const muzzleWorld = this.muzzleWorldVec.copy(part.muzzleLocal).applyMatrix4(this.rig.matrixWorld);
    if (this.muzzleLight.visible) {
      this.muzzleLight.position.copy(muzzleWorld);
      this.muzzleLight.color.setHex(weapon === 'pulse' ? 0x00f0ff : weapon === 'smg' ? 0x9eff55 : weapon === 'railgun' ? 0xffffff : 0xff8a22);
      this.muzzleLight.intensity = 6.5;
    }

    if ((weapon === 'ak47' || weapon === 'smg') && part.ejectLocal) {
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

    const p = this.smokePool[this.smokeIdx++ % this.smokePool.length];
    p.sprite.position.copy(muzzleWorld);
    p.sprite.scale.setScalar(0.11);
    p.sprite.material.opacity = 0.42;
    p.sprite.visible = true;
    p.vx = (Math.random() - 0.5) * 0.1; p.vy = 0.2 + Math.random() * 0.1; p.vz = -0.5;
    p.life = p.maxLife;

    const t = this.tracerPool[this.tracerIdx++ % this.tracerPool.length];
    t.mesh.material.color.setHex(weapon === 'ak47' ? 0xffc14d : weapon === 'pulse' ? 0x00f0ff : weapon === 'smg' ? 0xb4ff6e : 0xffffff);
    t.mesh.position.copy(muzzleWorld);
    this.targetVec.set(0, 0.12, -8);
    t.mesh.lookAt(this.targetVec);
    t.dir.copy(this.targetVec).sub(muzzleWorld).normalize();
    t.speed = weapon === 'railgun' ? 28 : 20;
    t.life = t.maxLife;
    t.mesh.visible = true;
  }

  getMuzzleScreenPos() { return this.lastMuzzleScreen; }

  render({ weapon = 'ak47', reloading = false, reloadFrac = 0, isPlaying = false, scoped = false, parallaxX = 0, parallaxY = 0, dt = 0.016 }) {
    if (!this.ready || !this.enabled) return;
    if (weapon !== this.weapon) this.selectWeapon(weapon);

    this.swayTime += dt;
    this.scopeLerp += ((scoped && isPlaying ? 1 : 0) - this.scopeLerp) * Math.min(1, dt * 13);
    this.recoilZ = Math.max(0, this.recoilZ - dt * 0.55);
    this.recoilPitch = Math.max(0, this.recoilPitch - dt * 0.9);
    this.recoilRoll *= Math.exp(-14 * dt);
    this.boltBack = Math.max(0, this.boltBack - dt * 11);
    this.triggerPull = Math.max(0, this.triggerPull - dt * 14);
    this.muzzleTimer = Math.max(0, this.muzzleTimer - dt);

    if (this.muzzleTimer <= 0) {
      this.flashGroup.visible = false;
      if (this.muzzleLight.visible) this.muzzleLight.intensity = 0;
    }

    // Landscape-tuned first-person shoulder stance (feels like holding a real AK-47!)
    const k = this.scopeLerp;
    const baseX = lerp(0.24, 0.0, k);
    const baseY = lerp(-0.20, -0.072, k);
    const baseZ = lerp(-0.56, -0.37, k);
    const baseRotX = lerp(0.04, 0.0, k);
    const baseRotY = lerp(0.18, 0.0, k);

    const swayAmt = 1 - k * 0.72;
    const swayX = (Math.sin(this.swayTime * 1.4) * 0.008 - parallaxX * 0.032) * swayAmt;
    const swayY = (Math.cos(this.swayTime * 2.2) * 0.005 - parallaxY * 0.022) * swayAmt;

    // 4-phase cinematic FPS reload choreography with LEFT HAND animated!
    let relRoll = 0, relPitch = 0, relLift = 0, magRotX = 0, magDropY = 0, relBolt = 0;
    let lhX = this.leftRestPos.x, lhY = this.leftRestPos.y, lhZ = this.leftRestPos.z;
    let lhRotZ = 0;

    if (reloading) {
      const p = clamp(reloadFrac, 0, 1);
      const env = p < 0.16 ? p / 0.16 : p > 0.86 ? (1 - p) / 0.14 : 1;
      relRoll = 0.44 * env;
      relPitch = 0.10 * env;
      relLift = 0.03 * env;

      if (p < 0.16) {
        // Phase 1: Left hand reaches back to grab curved magazine
        const t = p / 0.16;
        lhX = lerp(this.leftRestPos.x, -0.01, t);
        lhY = lerp(this.leftRestPos.y, -0.17, t);
        lhZ = lerp(this.leftRestPos.z, -0.13, t);
      } else if (p < 0.44) {
        // Phase 2: Left hand rocks magazine forward & pulls down out of frame
        const t = (p - 0.16) / 0.28;
        magRotX = 0.52 * t;
        magDropY = -0.44 * t * t;
        lhX = -0.01;
        lhY = -0.17 + magDropY;
        lhZ = -0.13 - t * 0.05;
      } else if (p < 0.48) {
        magRotX = 0.52;
        magDropY = -0.46;
        lhY = -0.60;
      } else if (p < 0.70) {
        // Phase 3: Left hand carries fresh magazine up & locks into magwell!
        const t = (p - 0.48) / 0.22;
        magRotX = 0.52 * (1 - t);
        magDropY = -0.44 * (1 - t) * (1 - t);
        lhX = -0.01;
        lhY = -0.17 + magDropY;
        lhZ = -0.13 - (1 - t) * 0.05;
      } else if (p < 0.90) {
        // Phase 4: Left hand sweeps over receiver to rack the brushed-steel charging handle!
        const t = (p - 0.70) / 0.20;
        const rack = Math.sin(t * Math.PI);
        relBolt = rack;
        lhX = lerp(-0.01, 0.048, Math.min(1, t * 2.5));
        lhY = lerp(-0.14, 0.032, Math.min(1, t * 2.5));
        lhZ = lerp(-0.13, -0.115, Math.min(1, t * 2.5)) + rack * 0.085;
        lhRotZ = -0.45 * rack;
      } else {
        // Return left hand smoothly onto ribbed walnut handguard
        const t = (p - 0.90) / 0.10;
        lhX = lerp(0.04, this.leftRestPos.x, t);
        lhY = lerp(0.02, this.leftRestPos.y, t);
        lhZ = lerp(-0.12, this.leftRestPos.z, t);
      }
    }

    if (!isPlaying) {
      this.rig.position.set(0.06, -0.15, -0.78);
      this.rig.rotation.set(0.07, 0.85 + Math.sin(this.swayTime * 0.5) * 0.24, -0.04);
    } else {
      this.rig.position.set(baseX + swayX, baseY + swayY + relLift, baseZ + this.recoilZ * (1 - k * 0.35));
      this.rig.rotation.set(
        baseRotX + this.recoilPitch * (1 - k * 0.4) + relPitch,
        baseRotY,
        -0.015 * (1 - k) + this.recoilRoll + relRoll
      );
    }

    if (this.triggerFinger) {
      this.triggerFinger.rotation.x = -this.triggerPull * 0.32;
    }
    if (this.leftArm) {
      this.leftArm.position.set(lhX, lhY, lhZ);
      this.leftArm.rotation.z = lhRotZ;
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
