/* ProjectViva · Concept D4 · tile motion: light trails, sparks, shock rings, the ring pulse,
   and the pointer (hover, click, drag to spin). Our own code; flat additive sprites, no bloom.
   One Points pool (capped) and a few ring meshes are reused for every effect. */
import * as THREE from 'three';

const MAX = 520;                 // particle cap
const BLOCK = 'a,button,input,textarea,select,label,summary,[role=tab],[role=button],.row,.nav';
const TEXT = 'p,h1,h2,h3,h4,li,span,small,strong,em,dt,dd,blockquote,figcaption,svg';

export function makeMotion({ scene, camera, renderer, tiles, colors, glowTex }) {
  const n = tiles.length;
  const M = {
    op: 0,                       // orbit phase: replaces time in the orbit formulas
    rate: 1, vel: 0,             // orbit speed (hover slows it) and drag inertia
    hover: -1, hoverAmt: new Float32Array(n), kick: new Float32Array(n), flash: new Float32Array(n),
    pulse: null, orbitOf: () => []
  };
  const col = colors.map(c => new THREE.Color(c));

  /* ---------- particle pool ---------- */
  const P = new Float32Array(MAX * 3), V = new Float32Array(MAX * 3), C = new Float32Array(MAX * 3);
  const A = new Float32Array(MAX), SZ = new Float32Array(MAX), LIFE = new Float32Array(MAX), LMAX = new Float32Array(MAX).fill(1), DRAG = new Float32Array(MAX);
  let head = 0;
  const geo = new THREE.BufferGeometry();
  const aP = new THREE.BufferAttribute(P, 3).setUsage(THREE.DynamicDrawUsage);
  const aA = new THREE.BufferAttribute(A, 1).setUsage(THREE.DynamicDrawUsage);
  const aS = new THREE.BufferAttribute(SZ, 1).setUsage(THREE.DynamicDrawUsage);
  const aC = new THREE.BufferAttribute(C, 3).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', aP); geo.setAttribute('alpha', aA); geo.setAttribute('size', aS); geo.setAttribute('pcol', aC);
  const uScale = { value: 400 };
  const points = new THREE.Points(geo, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uScale },
    vertexShader: `attribute float alpha; attribute float size; attribute vec3 pcol; uniform float uScale; varying float vA; varying vec3 vC;
      void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.); vA = alpha; vC = pcol;
        gl_PointSize = alpha > 0. ? min(64., size * uScale / -mv.z) : 0.; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `varying float vA; varying vec3 vC;
      void main(){ float d = length(gl_PointCoord - .5) * 2.; if (d > 1.) discard;
        float a = vA * pow(1. - d, 1.8); gl_FragColor = vec4(mix(vC, vec3(1.), pow(1. - d, 6.) * .5), a); }`
  }));
  points.frustumCulled = false; points.visible = false; scene.add(points); /* no glow particles */

  function spawn(x, y, z, vx, vy, vz, c, size, life, drag = 1.2) {
    const i = head; head = (head + 1) % MAX;
    P[i * 3] = x; P[i * 3 + 1] = y; P[i * 3 + 2] = z; V[i * 3] = vx; V[i * 3 + 1] = vy; V[i * 3 + 2] = vz;
    C[i * 3] = c.r; C[i * 3 + 1] = c.g; C[i * 3 + 2] = c.b; SZ[i] = size; LIFE[i] = LMAX[i] = life; DRAG[i] = drag;
  }
  const rs = () => Math.random() * 2 - 1;
  const white = new THREE.Color(1, 0.92, 0.95), tc = new THREE.Color();
  function burst(p, c, count, speed, scale) {
    for (let k = 0; k < count; k++) {
      const v = new THREE.Vector3(rs(), rs(), rs() * 0.6).normalize().multiplyScalar(speed * (0.45 + Math.random() * 0.75));
      tc.copy(c).lerp(white, Math.random() * 0.5);
      spawn(p.x, p.y, p.z, v.x, v.y, v.z, tc, (0.06 + Math.random() * 0.07) * scale, 0.5 + Math.random() * 0.6, 2.6);
    }
  }

  /* ---------- shock rings ---------- */
  const ringGeo = new THREE.RingGeometry(0.95, 1, 72);
  const rings = Array.from({ length: 5 }, () => {
    const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
    m.visible = false; m.userData = { age: 9, s: 1 }; scene.add(m); return m;
  });
  let ringI = 0;
  function ring(p, c, s) { const m = rings[ringI++ % rings.length]; m.position.copy(p); m.material.color.copy(c); m.userData.age = 0; m.userData.s = s; m.visible = false; }

  /* ---------- the pulse head ---------- */
  const pulseHead = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false }));
  pulseHead.visible = false; scene.add(pulseHead);

  /* ---------- pointer ---------- */
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(9, 9);
  let needRay = false, overBlock = false, down = null, dragging = false, lastX = 0, lastT = 0, touchHoverT = 0;
  const html = document.documentElement;
  const toNdc = (e) => ndc.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  function pick() {
    const list = [];
    tiles.forEach((g, i) => { if (g.visible && g.scale.x > 0.12) list.push(g.children[0]); });
    ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObjects(list, false)[0];
    return hit ? tiles.findIndex(g => g.children[0] === hit.object) : -1;
  }
  addEventListener('pointermove', (e) => {
    toNdc(e); overBlock = !!(e.target.closest && e.target.closest(BLOCK));
    if (e.pointerType === 'mouse') needRay = true;
    if (!down) return;
    const dx = e.clientX - down.x;
    if (!dragging && Math.abs(dx) > 6 && Math.abs(dx) > Math.abs(e.clientY - down.y)) { dragging = true; html.classList.add('is-dragging'); }
    if (dragging) {
      const now = performance.now(), step = (e.clientX - lastX) / innerWidth * 26;
      M.op -= step; M.vel = M.vel * 0.5 - 0.5 * step / Math.max(0.008, (now - lastT) / 1000);
      lastX = e.clientX; lastT = now;
    }
  }, { passive: true });
  addEventListener('pointerdown', (e) => {
    if (e.button || (e.target.closest && e.target.closest(BLOCK))) return;
    toNdc(e);
    const tile = pick();
    const empty = !(e.target.closest && e.target.closest(TEXT));
    if (tile < 0 && !empty) return;
    down = { x: e.clientX, y: e.clientY, tile, empty }; lastX = e.clientX; lastT = performance.now(); M.vel = 0;
    if (e.pointerType === 'mouse') e.preventDefault(); // no text selection while spinning
  });
  const end = (e, cancel) => {
    if (!down) return;
    if (!dragging && !cancel) {
      if (down.tile >= 0) { M.click(down.tile); if (e.pointerType !== 'mouse') { M.hover = down.tile; touchHoverT = 0.9; } }
      else if (down.empty) M.startPulse();
    }
    if (dragging) M.vel = Math.max(-6, Math.min(6, M.vel));
    down = null; dragging = false; html.classList.remove('is-dragging');
  };
  addEventListener('pointerup', (e) => end(e, false));
  addEventListener('pointercancel', (e) => end(e, true));
  addEventListener('blur', () => { M.hover = -1; html.classList.remove('tile-hover'); });

  M.click = (i) => {
    const g = tiles[i]; M.kick[i] = 1; M.flash[i] = 1;
    burst(g.position, col[i], 34, 2.4 * g.scale.x / 0.5, g.scale.x / 0.5);
    ring(g.position, col[i], g.scale.x);
  };
  M.startPulse = () => {
    const ids = M.orbitOf();
    if (ids.length < 3) return;
    const c = new THREE.Vector3(); ids.forEach(i => c.add(tiles[i].position)); c.divideScalar(ids.length);
    const ang = (i) => Math.atan2(tiles[i].position.y - c.y, tiles[i].position.x - c.x);
    ids.sort((a, b) => ang(a) - ang(b));
    M.pulse = { ids, p: 0, seg: -1, per: 0.19 };
  };
  /* a card opening: sparks and a ring in the colour of the tile it came from */
  M.burst = (p, i, count, speed, scale) => burst(p, col[i] || col[0], count, speed, scale);
  M.ring = (p, i, s) => ring(p, col[i] || col[0], s);
  M.resize = (H) => { uScale.value = H * renderer.getPixelRatio() / (2 * Math.tan(camera.fov * Math.PI / 360)); };

  /* ---------- per frame ---------- */
  const tmp = new THREE.Vector3(), c0 = new THREE.Vector3(), a0 = new THREE.Vector3(), b0 = new THREE.Vector3();
  const prev = tiles.map(g => g.position.clone()), emitT = new Float32Array(n);
  M.update = (dt, t) => {
    /* hover */
    if (needRay && !down) {
      needRay = false; const h = overBlock ? -1 : pick();
      if (h !== M.hover) { M.hover = h; html.classList.toggle('tile-hover', h >= 0); }
    }
    if (touchHoverT > 0 && (touchHoverT -= dt) <= 0) M.hover = -1;
    /* orbit speed: slows while a tile is hovered; drag inertia decays */
    M.rate += ((M.hover >= 0 ? 0.18 : 1) - M.rate) * Math.min(1, dt * 4);
    if (!dragging) { M.op += M.vel * dt; M.vel *= Math.pow(0.12, dt); }
    M.op += dt * M.rate;
    for (let i = 0; i < n; i++) {
      M.hoverAmt[i] += ((M.hover === i ? 1 : 0) - M.hoverAmt[i]) * Math.min(1, dt * 9);
      M.kick[i] = Math.max(0, M.kick[i] - dt * 2.2); M.flash[i] = Math.max(0, M.flash[i] - dt * 1.8);
    }
    /* light trails: each tile throws soft light in its own colour */
    tiles.forEach((g, i) => {
      const s = g.scale.x, vx = (g.position.x - prev[i].x) / Math.max(dt, 1e-3), vy = (g.position.y - prev[i].y) / Math.max(dt, 1e-3);
      prev[i].copy(g.position);
      if (!g.visible || s < 0.15) return;
      emitT[i] += dt * (6 + 14 * M.hoverAmt[i] + 10 * M.flash[i]);
      while (emitT[i] > 1) {
        emitT[i] -= 1; const r = s * 0.45;
        spawn(g.position.x + rs() * r, g.position.y + rs() * r, g.position.z - 0.1 + rs() * 0.1,
          -vx * 0.18 + rs() * 0.05, -vy * 0.18 + 0.22 + Math.random() * 0.18, rs() * 0.05,
          col[i], (0.06 + Math.random() * 0.07) * (s / 0.5), 1.3 + Math.random() * 0.9, 0.6);
      }
    });
    /* the pulse runs round the ring, tile to tile */
    if (M.pulse) {
      const pu = M.pulse, ids = pu.ids, m = ids.length;
      pu.p += dt / pu.per;
      const k = Math.floor(pu.p);
      if (k >= m) { M.pulse = null; pulseHead.visible = false; }
      else {
        if (k !== pu.seg) { pu.seg = k; const i = ids[k]; M.flash[i] = 1; M.kick[i] = Math.max(M.kick[i], 0.45); burst(tiles[i].position, col[i], 10, 1.2, tiles[i].scale.x / 0.5); }
        const ia = ids[k], ib = ids[(k + 1) % m], f = pu.p - k;
        c0.set(0, 0, 0); ids.forEach(i => c0.add(tiles[i].position)); c0.divideScalar(m);
        a0.subVectors(tiles[ia].position, c0); b0.subVectors(tiles[ib].position, c0);
        let aa = Math.atan2(a0.y, a0.x), ab = Math.atan2(b0.y, b0.x); if (ab < aa) ab += Math.PI * 2;
        const an = aa + (ab - aa) * f, ra = Math.hypot(a0.x, a0.y) * (1 - f) + Math.hypot(b0.x, b0.y) * f;
        tmp.set(c0.x + Math.cos(an) * ra, c0.y + Math.sin(an) * ra, c0.z + a0.z * (1 - f) + b0.z * f);
        pulseHead.position.copy(tmp); pulseHead.visible = false;
        pulseHead.material.color.copy(col[ia]).lerp(col[ib], f);
        pulseHead.scale.setScalar(0.75 + 0.1 * Math.sin(t * 30));
        for (let q = 0; q < 3; q++) spawn(tmp.x + rs() * 0.04, tmp.y + rs() * 0.04, tmp.z, rs() * 0.12, rs() * 0.12 + 0.05, 0, pulseHead.material.color, 0.07 + Math.random() * 0.05, 0.5 + Math.random() * 0.4, 1.8);
      }
    }
    /* integrate particles */
    for (let i = 0; i < MAX; i++) {
      if (LIFE[i] <= 0) { A[i] = 0; continue; }
      LIFE[i] -= dt; const j = i * 3, d = Math.exp(-DRAG[i] * dt);
      V[j] *= d; V[j + 1] = V[j + 1] * d + 0.05 * dt; V[j + 2] *= d;
      P[j] += V[j] * dt; P[j + 1] += V[j + 1] * dt; P[j + 2] += V[j + 2] * dt;
      const l = LIFE[i] / LMAX[i];
      A[i] = Math.max(0, Math.min(1, (1 - l) * 8) * l * 0.65);
    }
    aP.needsUpdate = aA.needsUpdate = aS.needsUpdate = aC.needsUpdate = true;
    /* shock rings */
    rings.forEach(m => {
      const u = m.userData; if (!m.visible) return;
      u.age += dt; const e = u.age / 0.75;
      if (e >= 1) { m.visible = false; return; }
      m.quaternion.copy(camera.quaternion);
      m.scale.setScalar(u.s * (0.6 + (1 - Math.pow(1 - e, 3)) * 1.5));
      m.material.opacity = Math.pow(1 - e, 2) * 0.6;
    });
  };
  return M;
}
