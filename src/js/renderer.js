/* ============================================================
   PRO FOOTBALL 2026 — renderer.js
   Three.js low-poly stadium, players, ball, camera rig,
   goal replay, quality auto-scaling. Uses engine state only.
   ============================================================ */
'use strict';

function pitchTexture() {
  const cv = document.createElement('canvas');
  cv.width = 1536; cv.height = 1024;
  const g = cv.getContext('2d');
  // stripes
  const bands = 14;
  for (let i = 0; i < bands; i++) {
    g.fillStyle = i % 2 ? '#2e9142' : '#27823a';
    g.fillRect(i * (cv.width / bands), 0, cv.width / bands + 1, cv.height);
  }
  // subtle mow glow
  g.fillStyle = 'rgba(255,255,255,0.03)';
  g.fillRect(0, 0, cv.width, cv.height);
  const sx = cv.width / 105, sz = cv.height / 68;
  const X = (x) => (x + 52.5) * sx, Z = (z) => (z + 34) * sz;
  g.strokeStyle = 'rgba(255,255,255,0.92)';
  g.lineWidth = 4;
  g.strokeRect(X(-52.5) + 2, Z(-34) + 2, 105 * sx - 4, 68 * sz - 4);
  g.beginPath(); g.moveTo(X(0), Z(-34)); g.lineTo(X(0), Z(34)); g.stroke();
  g.beginPath(); g.arc(X(0), Z(0), 9.15 * sx, 0, Math.PI * 2); g.stroke();
  g.beginPath(); g.arc(X(0), Z(0), 5, 0, Math.PI * 2); g.fillStyle = '#fff'; g.fill();
  for (const s of [-1, 1]) {
    // penalty box
    g.strokeRect(X(s * 52.5) - (s * 16.5 * sx), Z(-20.15), 16.5 * sx, 40.3 * sz);
    // six-yard box
    g.strokeRect(X(s * 52.5) - (s * 5.5 * sx), Z(-9.16), 5.5 * sx, 18.32 * sz);
    // penalty spot
    g.beginPath(); g.arc(X(s * 41.5), Z(0), 5, 0, Math.PI * 2); g.fill();
    // D arc
    g.beginPath();
    if (s === 1) g.arc(X(41.5), Z(0), 9.15 * sx, Math.PI * 0.63, Math.PI * 1.37);
    else g.arc(X(-41.5), Z(0), 9.15 * sx, Math.PI * 1.63, Math.PI * 2.37);
    g.stroke();
    // corner arcs
    for (const cz of [-34, 34]) {
      g.beginPath();
      g.arc(X(s * 52.5), Z(cz), 1.2 * sx, 0, Math.PI * 2);
      g.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.anisotropy = 8;
  return tex;
}

function ballTexture() {
  const cv = document.createElement('canvas');
  cv.width = 256; cv.height = 128;
  const g = cv.getContext('2d');
  g.fillStyle = '#f5f5f5'; g.fillRect(0, 0, 256, 128);
  g.fillStyle = '#151515';
  const spots = [[30, 30], [90, 20], [150, 34], [210, 26], [60, 78], [120, 92], [186, 80], [16, 92], [240, 96]];
  for (const [x, y] of spots) { g.beginPath(); g.arc(x, y, 13, 0, Math.PI * 2); g.fill(); }
  return new THREE.CanvasTexture(cv);
}

function netTexture() {
  const cv = document.createElement('canvas');
  cv.width = 64; cv.height = 64;
  const g = cv.getContext('2d');
  g.clearRect(0, 0, 64, 64);
  g.strokeStyle = 'rgba(255,255,255,0.75)'; g.lineWidth = 1.4;
  for (let i = 0; i <= 64; i += 8) {
    g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 64); g.stroke();
    g.beginPath(); g.moveTo(0, i); g.lineTo(64, i); g.stroke();
  }
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

function adTexture(text, accent) {
  const cv = document.createElement('canvas');
  cv.width = 1024; cv.height = 96;
  const g = cv.getContext('2d');
  g.fillStyle = '#0d1420'; g.fillRect(0, 0, 1024, 96);
  g.fillStyle = accent;
  g.font = 'bold 54px Arial, sans-serif';
  g.textBaseline = 'middle';
  const w = g.measureText(text + '   ').width;
  for (let x = 10; x < 1024; x += w) g.fillText(text + '   ', x, 50);
  return new THREE.CanvasTexture(cv);
}

function gkKitColor(kitHex) {
  const c = new THREE.Color(kitHex);
  const hsl = {}; c.getHSL(hsl);
  hsl.h = (hsl.h + 0.5) % 1; hsl.s = clamp(hsl.s, 0.55, 0.95); hsl.l = 0.52;
  return '#' + new THREE.Color().setHSL(hsl.h, hsl.s, hsl.l).getHexString();
}

class Renderer3D {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#0a0f1e');
    this.scene.fog = new THREE.Fog('#0a0f1e', 130, 260);
    this.camera = new THREE.PerspectiveCamera(38, 1, 0.5, 400);
    this.cameraMode = SETTINGS.camera;
    this.zoomMul = 1;
    this._camSmooth = { x: 0, y: 24, z: 34, lx: 0, ly: 0, lz: 0 };
    this.playerMeshes = [];
    this._fps = 60; this._lowT = 0; this._qualityLow = false;
    this.replay = null; // {frames, t, dur, scorerIdx}
    this._buildLights();
    this._buildStadium();
    this._onResize = () => this.resize();
    window.addEventListener('resize', this._onResize);
    this.resize();
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  _buildLights() {
    const hemi = new THREE.HemisphereLight('#9db4ff', '#1c2b1e', 0.75);
    this.scene.add(hemi);
    const dir = new THREE.DirectionalLight('#ffffff', 1.35);
    dir.position.set(-45, 70, 30);
    dir.castShadow = true;
    dir.shadow.mapSize.set(2048, 2048);
    const d = 70;
    dir.shadow.camera.left = -d; dir.shadow.camera.right = d;
    dir.shadow.camera.top = d; dir.shadow.camera.bottom = -d;
    dir.shadow.camera.far = 180;
    dir.shadow.bias = -0.0015;
    this.scene.add(dir);
    this.dirLight = dir;
    const fill = new THREE.DirectionalLight('#cfe0ff', 0.4);
    fill.position.set(50, 50, -40);
    this.scene.add(fill);
  }

  _buildStadium() {
    const S = this.scene;
    // ground surround
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(150, 110), new THREE.MeshLambertMaterial({ color: '#1d4d2a' }));
    ground.rotation.x = -Math.PI / 2; ground.position.y = -0.05; ground.receiveShadow = true;
    S.add(ground);
    // pitch
    const pitch = new THREE.Mesh(new THREE.PlaneGeometry(105, 68), new THREE.MeshLambertMaterial({ map: pitchTexture() }));
    pitch.rotation.x = -Math.PI / 2; pitch.receiveShadow = true;
    S.add(pitch);
    // goals
    const postMat = new THREE.MeshLambertMaterial({ color: '#f2f2f2' });
    const netMat = new THREE.MeshBasicMaterial({ map: netTexture(), transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false });
    const net = netTexture(); net.repeat.set(9, 3.4);
    const netMatR = new THREE.MeshBasicMaterial({ map: net, transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false });
    for (const s of [-1, 1]) {
      const gGroup = new THREE.Group();
      const gh = FIELD.goalH, gw = FIELD.goalHalf;
      const post = (z) => {
        const p = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, gh, 8), postMat);
        p.position.set(0, gh / 2, z); p.castShadow = true;
        return p;
      };
      gGroup.add(post(-gw), post(gw));
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, gw * 2, 8), postMat);
      bar.rotation.x = Math.PI / 2; bar.position.set(0, gh, 0); gGroup.add(bar);
      // net: back + 2 sides + top
      const back = new THREE.Mesh(new THREE.PlaneGeometry(gw * 2, gh), netMatR);
      back.position.set(-s * 1.9, gh / 2, 0); back.rotation.y = Math.PI / 2; gGroup.add(back);
      for (const sz2 of [-1, 1]) {
        const side = new THREE.Mesh(new THREE.PlaneGeometry(2, gh), netMat);
        side.position.set(-s * 0.95, gh / 2, sz2 * gw); gGroup.add(side);
      }
      const top = new THREE.Mesh(new THREE.PlaneGeometry(2, gw * 2), netMat);
      top.rotation.x = Math.PI / 2; top.rotation.z = Math.PI / 2; top.position.set(-s * 0.95, gh, 0);
      gGroup.add(top);
      gGroup.position.x = s * FIELD.hL;
      S.add(gGroup);
      // corner flags
      for (const cz of [-1, 1]) {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.6, 6), postMat);
        pole.position.set(s * FIELD.hL, 0.8, cz * FIELD.hW);
        S.add(pole);
        const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.34), new THREE.MeshBasicMaterial({ color: '#ffd23f', side: THREE.DoubleSide }));
        flag.position.set(s * FIELD.hL + 0.26, 1.45, cz * FIELD.hW);
        S.add(flag);
      }
    }
    // ad boards — METRICOREX LED perimeter
    const ad1 = new THREE.MeshLambertMaterial({ map: adTexture('METRICOREX', '#3b82f6') });
    const ad2 = new THREE.MeshLambertMaterial({ map: adTexture('METRICOREX SPORTS', '#f59e0b') });
    const ad3 = new THREE.MeshLambertMaterial({ map: adTexture('METRICOREX · PLAY WITH POWER', '#00e676') });
    const mkAd = (len, x, z, ry, mat) => {
      const b = new THREE.Mesh(new THREE.BoxGeometry(len, 1.0, 0.2), mat);
      b.position.set(x, 0.5, z); b.rotation.y = ry;
      S.add(b);
      return b;
    };
    for (const s of [-1, 1]) {
      mkAd(54, -27, s * 38.5, 0, ad1);
      mkAd(54, 27, s * 38.5, 0, ad3);
      mkAd(72, s * 56.6, 0, Math.PI / 2, ad2);   // behind goals
    }
    // stands (4 sides, sloped boxes) + crowd
    const standMat = new THREE.MeshLambertMaterial({ color: '#141a2b' });
    const mkStand = (len, dist, ry) => {
      const grp = new THREE.Group();
      const stand = new THREE.Mesh(new THREE.BoxGeometry(len, 14, 22), standMat);
      stand.position.set(0, 7.5, 0);
      stand.rotation.x = 0.42;
      grp.add(stand);
      // roof strip (at the back, high)
      const roof = new THREE.Mesh(new THREE.BoxGeometry(len, 0.8, 5), new THREE.MeshLambertMaterial({ color: '#0b0f1a' }));
      roof.position.set(0, 17.5, 8);
      grp.add(roof);
      grp.position.y = 0;
      grp.rotation.y = ry;
      // position: dist = distance of stand inner edge from center
      const dirv = new THREE.Vector3(Math.sin(ry), 0, Math.cos(ry));
      grp.position.x = dirv.x * dist; grp.position.z = dirv.z * dist;
      // crowd
      const rows = 9, cols = Math.floor(len / 1.35);
      const total = rows * cols;
      const crowdGeo = new THREE.BoxGeometry(0.55, 1.05, 0.5);
      const crowdMat = new THREE.MeshLambertMaterial({ vertexColors: false });
      const inst = new THREE.InstancedMesh(crowdGeo, crowdMat, total);
      const m = new THREE.Matrix4(), col = new THREE.Color();
      const palette = ['#3d4a63', '#2c3850', '#584a3d', '#4a3d58', '#394a41', '#c9a227', '#e02b2b', '#1c4f8f', '#d3d9e4'];
      let i = 0;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const lx = -len / 2 + c * 1.35 + Math.random() * 0.4;
          const lz = -1.5 + r * 1.9;
          const y = (lz + 1.5) * Math.tan(0.42) + 1.15;
          m.makeTranslation(lx, y, lz);
          inst.setMatrixAt(i, m);
          col.set(palette[Math.floor(Math.random() * palette.length)]);
          inst.setColorAt(i, col);
          i++;
        }
      }
      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      grp.add(inst);
      this.scene.add(grp);
    };
    mkStand(120, 42.5, Math.PI / 2);   // +x side? (sin(π/2)=1 → x=+42.5) hmm need along z sides:
    mkStand(120, 42.5, -Math.PI / 2);
    mkStand(84, 50, Math.PI);          // -z? sin(π)=0, cos=-1 → z=-50
    mkStand(84, 50, 0);                // +z
    // floodlights
    const poleMat = new THREE.MeshLambertMaterial({ color: '#20293c' });
    const lampMat = new THREE.MeshBasicMaterial({ color: '#eef4ff' });
    for (const [px, pz] of [[-62, 46], [62, 46], [-62, -46], [62, -46]]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.7, 30, 8), poleMat);
      pole.position.set(px, 15, pz); S.add(pole);
      const panel = new THREE.Mesh(new THREE.BoxGeometry(7, 3.4, 1), lampMat);
      panel.position.set(px, 30, pz);
      panel.lookAt(0, 2, 0);
      S.add(panel);
    }
  }

  /* ---------- players & ball ---------- */
  buildTeams(match) {
    // remove old
    for (const pm of this.playerMeshes) {
      this.scene.remove(pm.g);
      this.scene.remove(pm.ring);
      this.scene.remove(pm.arrow);
    }
    this.playerMeshes = [];
    this.ball && this.scene.remove(this.ball.mesh);
    for (const p of match.players) {
      const T = match.teams[p.team];
      const kit = p.isGK ? gkKitColor(T.data.kit) : T.data.kit;
      const kit2 = p.isGK ? '#111111' : T.data.kit2;
      const shorts = p.isGK ? '#111111' : T.data.shorts;
      const skin = ['#c98e63', '#8a5a3b', '#5c3a24', '#e3b28c'][Math.floor(Math.random() * 4)];
      const g = new THREE.Group();
      const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.34, 0.55, 3, 8), new THREE.MeshLambertMaterial({ color: kit }));
      torso.position.y = 1.05; torso.castShadow = true; g.add(torso);
      const shortsM = new THREE.Mesh(new THREE.CylinderGeometry(0.33, 0.30, 0.34, 8), new THREE.MeshLambertMaterial({ color: shorts }));
      shortsM.position.y = 0.62; g.add(shortsM);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.20, 10, 8), new THREE.MeshLambertMaterial({ color: skin }));
      head.position.y = 1.68; head.castShadow = true; g.add(head);
      const hair = new THREE.Mesh(new THREE.SphereGeometry(0.205, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshLambertMaterial({ color: ['#1b1b1b', '#3a2a18', '#6b4a26', '#101418'][Math.floor(Math.random() * 4)] }));
      hair.position.y = 1.70; g.add(hair);
      const legMat = new THREE.MeshLambertMaterial({ color: skin });
      const sockMat = new THREE.MeshLambertMaterial({ color: kit2 });
      const mkLeg = (side) => {
        const leg = new THREE.Group();
        const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.095, 0.30, 2, 6), legMat);
        thigh.position.y = -0.18; leg.add(thigh);
        const sock = new THREE.Mesh(new THREE.CapsuleGeometry(0.085, 0.26, 2, 6), sockMat);
        sock.position.y = -0.52; leg.add(sock);
        const boot = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.09, 0.26), new THREE.MeshLambertMaterial({ color: '#181818' }));
        boot.position.set(0, -0.72, 0.05); leg.add(boot);
        leg.position.set(side * 0.13, 0.78, 0);
        return leg;
      };
      const legL = mkLeg(-1), legR = mkLeg(1);
      g.add(legL, legR);
      const armMat = new THREE.MeshLambertMaterial({ color: kit });
      const mkArm = (side) => {
        const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.38, 2, 6), armMat);
        arm.position.set(0, -0.28, 0);
        arm.rotation.z = side * 0.18;
        const pv = new THREE.Object3D(); pv.position.set(side * 0.38, 1.38, 0); pv.add(arm);
        return { pivot: pv, mesh: arm };
      };
      const aL = mkArm(-1), aR = mkArm(1);
      g.add(aL.pivot, aR.pivot);
      this.scene.add(g);
      // selection ring
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.72, 24), new THREE.MeshBasicMaterial({ color: '#00e676', transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false }));
      ring.rotation.x = -Math.PI / 2; ring.position.y = 0.03; ring.visible = false;
      this.scene.add(ring);
      // arrow above controlled player
      const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.4, 6), new THREE.MeshBasicMaterial({ color: '#00e676' }));
      arrow.rotation.x = Math.PI; arrow.position.y = 2.35; arrow.visible = false;
      this.scene.add(arrow);
      this.playerMeshes.push({ g, legL, legR, armL: aL.pivot, armR: aR.pivot, ring, arrow, src: p });
    }
    // referee (dark kit)
    {
      const g = new THREE.Group();
      const kitMat = new THREE.MeshLambertMaterial({ color: '#1f2733' });
      const trimMat = new THREE.MeshLambertMaterial({ color: '#facc15' });
      const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.34, 0.55, 3, 8), kitMat);
      torso.position.y = 1.05; torso.castShadow = true; g.add(torso);
      const trim = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 0.08, 8), trimMat);
      trim.position.y = 1.42; g.add(trim);
      const shortsM = new THREE.Mesh(new THREE.CylinderGeometry(0.33, 0.30, 0.34, 8), new THREE.MeshLambertMaterial({ color: '#111318' }));
      shortsM.position.y = 0.62; g.add(shortsM);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.20, 10, 8), new THREE.MeshLambertMaterial({ color: '#c98e63' }));
      head.position.y = 1.68; head.castShadow = true; g.add(head);
      const legL = new THREE.Mesh(new THREE.CapsuleGeometry(0.095, 0.55, 2, 6), new THREE.MeshLambertMaterial({ color: '#151515' }));
      legL.position.set(-0.13, 0.36, 0); g.add(legL);
      const legR = legL.clone(); legR.position.x = 0.13; g.add(legR);
      this.scene.add(g);
      this.playerMeshes.push({ g, legL, legR, armL: g, armR: g, ring: g, arrow: g, src: null, isRef: true });
    }
    // fight dust cloud (cartoon brawl puff)
    {
      const cloud = new THREE.Group();
      const puffMat = new THREE.MeshLambertMaterial({ color: '#cfd4dd' });
      for (let i = 0; i < 8; i++) {
        const puff = new THREE.Mesh(new THREE.SphereGeometry(0.5 + Math.random() * 0.55, 8, 6), puffMat);
        puff.userData.off = { x: Math.random() * 2.4 - 1.2, z: Math.random() * 2.4 - 1.2, ph: Math.random() * Math.PI * 2 };
        cloud.add(puff);
      }
      for (let i = 0; i < 4; i++) {
        const star = new THREE.Mesh(new THREE.SphereGeometry(0.16, 6, 5), new THREE.MeshBasicMaterial({ color: '#ffd23f' }));
        star.userData.off = { x: Math.random() * 3 - 1.5, z: Math.random() * 3 - 1.5, ph: Math.random() * Math.PI * 2, up: 1.6 + Math.random() * 0.8 };
        cloud.add(star);
      }
      cloud.visible = false;
      this.scene.add(cloud);
      this.fightCloud = cloud;
    }
    const ball = new THREE.Mesh(new THREE.SphereGeometry(FIELD.ballR, 20, 14), new THREE.MeshLambertMaterial({ map: ballTexture() }));
    ball.castShadow = true;
    this.scene.add(ball);
    this.ball = { mesh: ball, spinAxis: new THREE.Vector3(1, 0, 0), spinA: 0 };
  }

  /* ---------- camera ---------- */
  setCameraMode(m) { this.cameraMode = m; }

  _updateCamera(dt, match) {
    const b = match.ball;
    const T0 = match.teams[0];
    const zoom = this.zoomMul;
    let tx, ty, tz, lx, ly, lz;
    if (match.phase === 'goal' && match._goalScorer) {
      const s = match._goalScorer;
      const a = performance.now() / 1000 * 0.9;
      tx = s.x + Math.sin(a) * 11; ty = 5.2; tz = s.z + Math.cos(a) * 11;
      lx = s.x; ly = 1.2; lz = s.z;
    } else if (this.cameraMode === 'vertical') {
      const ownX = -FIELD.hL * T0.dir;
      tx = ownX - T0.dir * 26; ty = 19 * zoom; tz = b.z * 0.30;
      lx = b.x * 0.75 + ownX * 0.25; ly = 0; lz = b.z * 0.45;
    } else if (this.cameraMode === 'far') {
      tx = clamp(b.x * 0.55, -18, 18); ty = 34 * zoom; tz = 40 * zoom;
      lx = b.x * 0.5; ly = 0; lz = b.z * 0.25;
    } else if (this.cameraMode === 'broadcast') {
      tx = clamp(b.x * 0.82, -30, 30); ty = 21 * zoom; tz = 29 * zoom;
      lx = b.x * 0.55; ly = 0.8; lz = b.z * 0.30;
    } else { // dynamic
      const sway = Math.sin(b.z * 0.02) * 2.5;
      tx = clamp(b.x * 0.80, -28, 28) + sway * 0.3; ty = 22.5 * zoom; tz = (28 + sway) * zoom;
      lx = b.x * 0.6; ly = 1; lz = b.z * 0.35;
    }
    const cs = this._camSmooth;
    const k = 1 - Math.exp(-dt * 3.4);
    cs.x += (tx - cs.x) * k; cs.y += (ty - cs.y) * k; cs.z += (tz - cs.z) * k;
    cs.lx += (lx - cs.lx) * k * 1.3; cs.ly += (ly - cs.ly) * k * 1.3; cs.lz += (lz - cs.lz) * k * 1.3;
    if (this.replay) {
      // orbit around ball area during replay
      const fr = this.replay;
      const bx = fr.ball.x, bz = fr.ball.z;
      const a = fr.t * 0.5 + 1.2;
      this.camera.position.set(bx + Math.sin(a) * 13, 6.5 + Math.sin(fr.t * 0.4) * 2, bz + Math.cos(a) * 13);
      this.camera.lookAt(bx, 1.4, bz);
    } else if (this._fightShake > 0) {
      const j = this._fightShake;
      this.camera.position.set(cs.x + (Math.random() - 0.5) * j, cs.y + (Math.random() - 0.5) * j * 0.6, cs.z + (Math.random() - 0.5) * j);
      this.camera.lookAt(cs.lx, cs.ly, cs.lz);
      this._fightShake *= 0.985;
    } else {
      this.camera.position.set(cs.x, cs.y, cs.z);
      this.camera.lookAt(cs.lx, cs.ly, cs.lz);
    }
    // engine stick transform yaw
    const f = { x: cs.lx - cs.x, z: cs.lz - cs.z };
    match.cameraYaw = Math.atan2(f.x, f.z);
  }

  /* ---------- replay ---------- */
  startReplay(match, seconds) {
    const frames = match.getReplayFrames(seconds || 5.5);
    if (frames.length < 10) return false;
    const n = match.players.length;
    const last = frames[frames.length - 1];
    this.replay = {
      frames, t: 0, dur: (frames.length / 20) * 0.8, n,
      ball: { x: last[n * 2], y: last[n * 2 + 1] || 0.32, z: last[n * 2 + 2] },
    };
    return true;
  }

  skipReplay() { if (this.replay) this.replay.t = this.replay.dur; }

  _stepReplay(dt) {
    const r = this.replay;
    if (!r) return;
    r.t += dt;
    const idxF = clamp(r.t / r.dur, 0, 1) * (r.frames.length - 1);
    const i0 = Math.floor(idxF), i1 = Math.min(r.frames.length - 1, i0 + 1), ft = idxF - i0;
    const f0 = r.frames[i0], f1 = r.frames[i1];
    const n = r.n;
    for (let i = 0; i < n; i++) {
      const pm = this.playerMeshes[i];
      if (!pm) continue;
      pm.g.position.x = lerp(f0[i * 2], f1[i * 2], ft);
      pm.g.position.z = lerp(f0[i * 2 + 1], f1[i * 2 + 1], ft);
    }
    this.ball.mesh.position.set(lerp(f0[n * 2], f1[n * 2], ft), Math.max(0.32, lerp(f0[n * 2 + 1], f1[n * 2 + 1], ft)), lerp(f0[n * 2 + 2], f1[n * 2 + 2], ft));
    if (r.t >= r.dur) this.replay = null;
  }

  /* ---------- per-frame sync ---------- */
  sync(dt, match) {
    if (!this.ball || !this.playerMeshes.length) {
      // idle menu state: just camera drift over empty stadium
      if (match && match.teams && match.teams[0]) this._updateCamera(dt, match);
      this.renderer.render(this.scene, this.camera);
      return;
    }
    if (this.replay) { this._stepReplay(dt); this._updateCamera(dt, match); this.renderer.render(this.scene, this.camera); return; }
    const b = match.ball;
    // players
    for (let i = 0; i < this.playerMeshes.length; i++) {
      const pm = this.playerMeshes[i];
      if (pm.isRef) { // referee follows match.ref
        const R = match.ref;
        pm.g.position.set(R.x, 0, R.z);
        pm.g.rotation.y = R.face;
        const rsp = Math.hypot(R.vx, R.vz);
        const rsw = Math.sin(R.runPhase) * clamp(rsp / 6, 0.1, 1) * 0.7;
        pm.legL.rotation.x = rsw; pm.legR.rotation.x = -rsw;
        continue;
      }
      const p = pm.src;
      pm.g.visible = !p.sentOff;
      pm.g.position.x = p.x; pm.g.position.z = p.z;
      pm.g.rotation.y = p.face;
      // run cycle
      const sp = Math.hypot(p.vx, p.vz);
      const swing = Math.sin(p.runPhase) * clamp(sp / 6, 0.15, 1) * 0.75;
      pm.legL.rotation.x = swing; pm.legR.rotation.x = -swing;
      pm.armL.rotation.x = -swing * 0.7; pm.armR.rotation.x = swing * 0.7;
      // keeper dive lean
      if (p.isGK && p.diveT > 0) {
        pm.g.rotation.z = (p.diveZ > 0 ? -1 : 1) * 0.9 * (p.diveT / 0.55);
        pm.g.position.y = 0.25 * (p.diveT / 0.55);
      } else pm.g.rotation.z = 0, pm.g.position.y = 0;
      // stumble
      if (p.stumbleT > 0) pm.g.rotation.x = -0.6 * (p.stumbleT / 0.8); else pm.g.rotation.x = 0;
      // controlled indicator
      const isCtrl = match.controlled === p && match.userTeam >= 0;
      pm.ring.visible = isCtrl || (b.owner === p && match.userTeam >= 0 && match.controlled !== p);
      pm.ring.material.color.set(isCtrl ? '#00e676' : '#ffffff');
      pm.ring.material.opacity = isCtrl ? 0.95 : 0.45;
      pm.arrow.visible = isCtrl;
      pm.arrow.rotation.y = (performance.now() / 700) % (Math.PI * 2);
    }
    // ball
    this.ball.mesh.position.set(b.x, Math.max(FIELD.ballR, b.y), b.z);
    const speed = Math.hypot(b.vx, b.vy, b.vz);
    if (speed > 0.3) {
      const axis = new THREE.Vector3(b.vz, 0, -b.vx).normalize();
      this.ball.spinA += speed * dt / FIELD.ballR * 0.5;
      this.ball.mesh.rotateOnWorldAxis(axis, speed * dt / FIELD.ballR * 0.5);
    }
    // fight dust cloud
    if (match.phase === 'fight' && match.fightData && this.fightCloud) {
      const F = match.fightData;
      this.fightCloud.visible = true;
      this.fightCloud.position.set(F.cx, 0.8, F.cz);
      const t = performance.now() / 1000;
      this.fightCloud.children.forEach((c, i) => {
        const o = c.userData.off;
        const s = 1 + Math.sin(t * 10 + o.ph) * 0.35;
        c.scale.setScalar(s);
        c.position.set(o.x * Math.sin(t * 3 + i) + Math.cos(t * 7 + o.ph) * 0.5, c.userData.off.up || 0.4 + Math.sin(t * 9 + o.ph) * 0.4, o.z * Math.cos(t * 3 + i) + Math.sin(t * 7 + o.ph) * 0.5);
      });
      this._fightShake = 0.5;
    } else if (this.fightCloud) {
      this.fightCloud.visible = false;
      this._fightShake = 0;
    }
    this._updateCamera(dt, match);
    this._quality(dt);
    this.renderer.render(this.scene, this.camera);
  }

  _quality(dt) {
    const fps = 1 / Math.max(dt, 0.001);
    this._fps = this._fps * 0.95 + fps * 0.05;
    if (SETTINGS.quality !== 'auto') return;
    if (this._fps < 42) this._lowT += dt; else this._lowT = Math.max(0, this._lowT - dt * 0.5);
    if (this._lowT > 2.5 && !this._qualityLow) {
      this._qualityLow = true;
      this.renderer.shadowMap.enabled = false;
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.25));
      this.dirLight.castShadow = false;
      this.scene.traverse(o => { if (o.isMesh) o.receiveShadow = false; });
    }
  }

  /* ---------- penalty shootout rendering ---------- */
  syncShootout(dt, so, matchLike) {
    // camera behind kicker toward goal (goal at x = dir)
    const dir = 1; // goal at +x for visual consistency
    const gx = FIELD.hL;
    const cam = this.camera;
    if (so.state === 'shot' || so.state === 'result') {
      cam.position.set(gx - dir * 13, 3.4, 0);
      cam.lookAt(gx, 1.2, 0);
    } else {
      cam.position.set(gx - dir * 17, 4.2, 0);
      cam.lookAt(gx, 1.1, 0);
    }
    // ball flight anim
    if (so.shotAnim && (so.state === 'shot' || so.state === 'result')) {
      const t = clamp(so.stateT / 1.05, 0, 1);
      const a = so.shotAnim;
      const tz = a.nx * (FIELD.goalHalf + 0.6);
      const ty = 0.32 + a.ny * (FIELD.goalH + 0.2);
      const tx = gx - dir * 0.35;
      // simple arc: start spot → target
      const sx0 = gx - 11, sy0 = 0.32, sz0 = 0;
      this.ball.mesh.position.set(lerp(sx0, tx, t), lerp(sy0, ty, t) + Math.sin(t * Math.PI) * 1.1, lerp(sz0, tz, t));
      if (a.result === 'miss') { this.ball.mesh.position.y += Math.sin(t * Math.PI) * 0.9; }
      if (a.result === 'save' && t > 0.85) {
        // bounce back from keeper line
        this.ball.mesh.position.x = gx - dir * (0.8 + (t - 0.85) * 6);
      }
      if (a.result === 'goal' && t > 0.92) this.ball.mesh.position.x = gx + dir * ((t - 0.92) * 2.2);
    } else {
      this.ball.mesh.position.set(gx - 11, FIELD.ballR, 0);
    }
    // kicker + keeper stand-ins picked by kicking team
    const n = this.playerMeshes.length;
    const mid = 11; // team0 meshes are 0..10, team1 are 11..21
    const kicker = this.playerMeshes[so.turn === 0 ? 0 : mid];
    const keeper = this.playerMeshes[so.turn === 0 ? 2 * mid - 1 : mid - 1];
    if (kicker) {
      kicker.g.position.set(so.state === 'shot' ? lerp(gx - 13, gx - 8.5, clamp(so.stateT / 0.6, 0, 1)) : gx - 13, 0, 0.6);
      kicker.g.rotation.y = Math.PI / 2;
      kicker.g.visible = true;
    }
    if (keeper) {
      let kz = 0, dive = 0;
      if (so.shotAnim && (so.state === 'shot' || so.state === 'result')) {
        const a = so.shotAnim;
        const side = a.keeper === 'L' ? -1 : a.keeper === 'R' ? 1 : 0;
        kz = side * 2.6 * clamp(so.stateT / 0.5, 0, 1);
        dive = side * 1.15 * clamp(so.stateT / 0.4, 0, 1);
      }
      keeper.g.position.set(gx - 0.6, 0, kz);
      keeper.g.rotation.y = -Math.PI / 2;
      keeper.g.rotation.z = dive;
      keeper.g.visible = true;
    }
    // hide everyone else (incl. referee) + selection indicators
    const kickerIdx = so.turn === 0 ? 0 : mid;
    const keeperIdx = so.turn === 0 ? n - 1 : mid - 1;
    for (let i = 0; i < n; i++) {
      if (i !== kickerIdx && i !== keeperIdx) this.playerMeshes[i].g.visible = false;
      this.playerMeshes[i].ring.visible = false;
      this.playerMeshes[i].arrow.visible = false;
    }
    this._quality(dt);
    this.renderer.render(this.scene, this.camera);
  }

  showAllPlayers() {
    for (const pm of this.playerMeshes) pm.g.visible = true;
  }
}
