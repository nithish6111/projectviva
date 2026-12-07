/* ProjectViva · Concept D4 · the stage (D2 + animated, interactive tiles).
   One fixed WebGL canvas behind the page: the extruded ProjectViva mark with a spark at its tip,
   floating code / question tiles drawn in code, and a light-ray tunnel. Everything is procedural. */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { makeHero } from './hero.js?v=26';
import { drawIcon } from './icons.js?v=24';
import { makeMotion } from './motion.js?v=22';
import { drawCard, drawChip, CHIPS } from './cards.js?v=24';

const S = window.PVD || { sec: 'top', idx: 0, local: 0 };
const isStatic = document.documentElement.classList.contains('static');
const canvas = document.getElementById('stage');

let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
} catch (e) { document.documentElement.classList.add('no-gl'); }

if (renderer) start();

function start() {
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.autoClear = false;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 100);
  camera.position.set(0, 0, 9);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.35;


  /* ---------- D5 background: drifting dust and soft bokeh discs ---------- */
  const dustScene = new THREE.Scene();
  const dustCam = new THREE.PerspectiveCamera(35, 1, 0.1, 100); dustCam.position.set(0, 0, 10);
  const dustPhone = matchMedia('(max-width: 760px)').matches;
  const DN = dustPhone ? 260 : 520, dpos = new Float32Array(DN * 3), dsz = new Float32Array(DN);
  for (let i = 0; i < DN; i++) {
    dpos.set([(Math.random() - 0.5) * 22, (Math.random() - 0.5) * 14, -2 - Math.random() * 10], i * 3);
    dsz[i] = i < 14 ? 90 + Math.random() * 140 : 1.2 + Math.random() * 2.2;
  }
  const dgeo = new THREE.BufferGeometry();
  dgeo.setAttribute('position', new THREE.BufferAttribute(dpos, 3));
  dgeo.setAttribute('aS', new THREE.BufferAttribute(dsz, 1));
  const dustU = { uTime: { value: 0 }, uPx: { value: 1 }, uScroll: { value: 0 } };
  const dust = new THREE.Points(dgeo, new THREE.ShaderMaterial({
    uniforms: dustU, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
    vertexShader: `uniform float uTime, uPx, uScroll; attribute float aS; varying float vB;
      void main(){ vec3 p = position; p.y = mod(p.y + uTime * 0.05 + uScroll * (0.6 + 0.1 * p.z) + 7.0, 14.0) - 7.0;
        vB = step(30.0, aS); vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = aS * uPx * (10.0 / -mv.z) * (vB > 0.5 ? 0.5 : 1.0); }`,
    fragmentShader: `varying float vB; void main(){ float d = length(gl_PointCoord - 0.5); if (d > 0.5) discard;
        float a = vB > 0.5 ? smoothstep(0.5, 0.0, d) * 0.07 : smoothstep(0.5, 0.1, d) * 0.9;
        gl_FragColor = vec4(vec3(0.95, 0.42, 0.42) * a, 1.0); }`
  }));
  dust.frustumCulled = false; dustScene.add(dust);
  /* ---------- light-ray tunnel (screen-space shader) ---------- */
  const bgScene = new THREE.Scene();
  const bgCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const bgU = {
    uTime: { value: 0 }, uAspect: { value: 1 }, uFocus: { value: new THREE.Vector2(0.5, 0.55) },
    uA: { value: new THREE.Color('#1C1C20') }, uB: { value: new THREE.Color('#3A3A3E') }, uPow: { value: 1 }
  };
  bgScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: bgU, depthWrite: false, depthTest: false,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: `
      precision highp float; varying vec2 vUv;
      uniform float uTime, uAspect, uPow; uniform vec2 uFocus; uniform vec3 uA, uB;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      void main(){
        vec2 p = vUv - uFocus; p.x *= uAspect;
        float d = length(p), a = atan(p.y, p.x) + d * .55;
        float r = pow(.5 + .5 * sin(a * 11. + uTime * .07 + sin(a * 3. + uTime * .05) * 2.2), 7.)
                + .6 * pow(.5 + .5 * sin(a * 23. - uTime * .05 + 1.7), 12.)
                + .4 * pow(.5 + .5 * sin(a * 5. + uTime * .03), 4.);
        r *= smoothstep(.02, .32, d) * exp(-d * 1.15) * uPow;
        vec3 base = mix(vec3(.008, .008, .009), uA * .30, smoothstep(1.35, 0., d));
        vec3 col = base + mix(uA * 1.5, uB, .35 + .3 * sin(a * 2. + uTime * .04)) * r * .34;
        col += uB * exp(-d * 9.) * .35 + vec3(1., .98, .96) * exp(-d * 30.) * .25;
        col = vec3(.008, .008, .009); /* no glow: flat black */
        vec2 gp = gl_FragCoord.xy / 3.;
        vec2 g = floor(gp);
        float st = step(.9985, h(g)) * smoothstep(.5, .1, length(fract(gp) - .5)) * (.45 + .55 * sin(uTime * .8 + h(g + 3.) * 30.));
        col += vec3(st) * .5 * smoothstep(.15, .7, d);
        col *= 1. - .35 * smoothstep(.45, 1.3, length((vUv - .5) * vec2(uAspect, 1.)));
        gl_FragColor = vec4(col, 1.);
      }`
  })));

  /* ---------- lights ---------- */
  scene.add(new THREE.AmbientLight('#4a3a6a', 0.6));
  const key = new THREE.DirectionalLight('#ffffff', 1.6); key.position.set(-3, 4, 6); scene.add(key);
  const rimR = new THREE.PointLight('#ff3048', 40, 16); rimR.position.set(4, 1, -2); scene.add(rimR);
  const rimV = new THREE.PointLight('#7a5cff', 36, 16); rimV.position.set(-4, -2, 1); scene.add(rimV);
  const tipLight = new THREE.PointLight('#ffd9de', 10, 6); scene.add(tipLight);

  /* ---------- the mark: ProjectViva chevron, extruded ---------- */
  const pts = [[83.2, 65.1], [33.2, 115.1], [103, 184.9], [222.8, 65.1], [183.2, 65.1], [103, 145.3], [72.8, 115.1], [122.8, 65.1]]
    .map(([x, y]) => new THREE.Vector2((x - 128) / 60, -(y - 125) / 60));
  const markGeo = new THREE.ExtrudeGeometry(new THREE.Shape(pts), { depth: 0.42, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.06, bevelSegments: 4, curveSegments: 4 });
  markGeo.translate(0, 0, -0.21);
  const mark = new THREE.Mesh(markGeo, new THREE.MeshPhysicalMaterial({ color: '#C8142A', roughness: 0.3, metalness: 0.15, clearcoat: 1, clearcoatRoughness: 0.18, emissive: '#3a0008', emissiveIntensity: 0.4 }));
  const markG = new THREE.Group(); markG.add(mark); scene.add(markG);
  const TIP = new THREE.Vector3(1.25, 1.02, 0.3); // top of the right arm

  /* spark at the tip */
  const sparkTex = new THREE.CanvasTexture(drawSpark());
  sparkTex.colorSpace = THREE.SRGBColorSpace;
  const spark = new THREE.Sprite(new THREE.SpriteMaterial({ map: sparkTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false }));
  spark.scale.setScalar(2.4); scene.add(spark); scene.add(tipLight);
  /* the hero object (hand or globe) lives in hero.js */
  const hero = makeHero(scene, renderer, () => { if (isStatic) frame(performance.now(), true); });
  const tipW = new THREE.Vector3();

  /* ---------- tiles: our own icons drawn with canvas paths ---------- */
  const ICONS = ['braces', 'question', 'file', 'branch', 'check', 'terminal', 'lang', 'heat', 'clock', 'lock'];
  /* each tile's own light colour, all from the D2 red / violet range */
  const RIMS = ['#7a5cff', '#ff4a5e', '#b07bff', '#ff7a8c', '#6f8cff', '#9a6bff', '#ff5a3c', '#8a6dff', '#d46bff', '#ff6b9a'];
  const glowTex = new THREE.CanvasTexture(glowCanvas()); glowTex.colorSpace = THREE.SRGBColorSpace;
  const boxGeo = (() => { const w = 0.96, r = 0.2, h = w / 2, sh = new THREE.Shape();
    sh.moveTo(-h + r, -h); sh.lineTo(h - r, -h); sh.quadraticCurveTo(h, -h, h, -h + r); sh.lineTo(h, h - r); sh.quadraticCurveTo(h, h, h - r, h);
    sh.lineTo(-h + r, h); sh.quadraticCurveTo(-h, h, -h, h - r); sh.lineTo(-h, -h + r); sh.quadraticCurveTo(-h, -h, -h + r, -h);
    const gm = new THREE.ExtrudeGeometry(sh, { depth: 0.05, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 3, curveSegments: 10 });
    gm.translate(0, 0, -0.025); gm.computeVertexNormals(); return gm; })(); /* thin card */
  const rimGeo = new RoundedBoxGeometry(1.06, 1.06, 0.2, 4, 0.23);
  const faceGeo = (() => { const w = 0.99, r = 0.215, h = w / 2, sh = new THREE.Shape(); /* face covers the whole front: no frame */
    sh.moveTo(-h + r, -h); sh.lineTo(h - r, -h); sh.quadraticCurveTo(h, -h, h, -h + r); sh.lineTo(h, h - r); sh.quadraticCurveTo(h, h, h - r, h);
    sh.lineTo(-h + r, h); sh.quadraticCurveTo(-h, h, -h, h - r); sh.lineTo(-h, -h + r); sh.quadraticCurveTo(-h, -h, -h + r, -h);
    const gm = new THREE.ShapeGeometry(sh, 16), uv = gm.attributes.uv, ps = gm.attributes.position;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (ps.getX(i) + h) / w, (ps.getY(i) + h) / w);
    return gm; })();
  const bodyMat = new THREE.MeshBasicMaterial({ color: '#0D0B13' }); /* flat: no coloured light or reflection on the edges */

  function makeTile(tex, rim) {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(boxGeo, bodyMat));
    const f = new THREE.Mesh(faceGeo, new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false }));
    f.position.z = 0.05; g.add(f);
    if (rim) { /* the tile's own light, behind it */
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: rim, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.16, toneMapped: false }));
      glow.position.z = -0.3; glow.scale.setScalar(2.1); glow.visible = false; g.add(glow);
    }
    return g;
  }
  const tiles = ICONS.map((name, i) => {
    const cv = document.createElement('canvas'); cv.width = cv.height = 256; const cx = cv.getContext('2d');
    drawIcon(cx, name, isStatic ? null : 0);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    const g = makeTile(t, RIMS[i]);
    g.userData = { seed: i * 1.731 + 0.4, pos: new THREE.Vector3(), rot: new THREE.Euler(), s: 1, cx, tex: t, name };
    scene.add(g); return g;
  });
  /* motion: trails, sparks, rings, the pulse, hover / click / drag (off for reduced motion) */
  const M = isStatic ? null : makeMotion({ scene, camera, renderer, tiles, colors: RIMS, glowTex });
  if (M) S.motion = M; /* read-only handle for checks */
  const orbT = () => M ? M.op : t;

  /* the focus card: one big tile that flies out of a small one and opens into a live screen */
  const focusCanvas = document.createElement('canvas'); focusCanvas.width = focusCanvas.height = 512;
  const focusTex = new THREE.CanvasTexture(focusCanvas); focusTex.colorSpace = THREE.SRGBColorSpace; focusTex.anisotropy = 4;
  const focus = makeTile(focusTex, null);
  focus.children[1].scale.setScalar(1);
  scene.add(focus);
  /* the card's own light behind it */
  const fGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0, toneMapped: false }));
  fGlow.position.z = -0.4; fGlow.scale.setScalar(2.7); fGlow.visible = false; focus.add(fGlow);
  /* labels that pop out of the card in depth */
  const chipGeo = new THREE.PlaneGeometry(0.54, 0.135);
  const SLOTS = [[0.6, 0.4, 0.42], [-0.6, -0.14, 0.55], [0.56, -0.47, 0.3]];
  const chips = SLOTS.map(() => {
    const cv = document.createElement('canvas'); cv.width = 384; cv.height = 96;
    const tx = new THREE.CanvasTexture(cv); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 4;
    const m = new THREE.Mesh(chipGeo, new THREE.MeshBasicMaterial({ map: tx, transparent: true, toneMapped: false, depthWrite: false }));
    m.userData = { cv, tx, on: false }; m.scale.setScalar(0.001); focus.add(m); return m;
  });
  const shown = { key: '', src: -1, t0: 0, burst: false };
  /* which small tile each card comes out of: braces 0, question 1, file 2, branch 3, check 4,
     terminal 5, lang 6, heat 7, clock 8, lock 9 */
  const srcOf = (sec, idx) => ({ viva: [2, 1, 0, 6, 7][idx], trainers: [7, 4, 3][idx], steps: [2, 1, 4][idx], ways: [2, 7][idx], bring: 0, foot: 9 })[sec] ?? 2;
  const keyOf = (sec, idx) => sec + ':' + (sec === 'ways' ? (S.way || 0) : (sec === 'viva' || sec === 'trainers' || sec === 'steps') ? idx : 0);

  /* ---------- globe clearance ----------
     The globe is a sphere of radius hero.R * scale. A tile is a 1 x 1 x 0.3 box, so its half-size
     (centre to corner) is TH * scale. Rule: |tile - globe centre| > globe radius + tile half-size + CLR.
     The focus card is tested as its real box: the nearest point of the box stays CLR outside the sphere. */
  const TH = Math.hypot(0.5, 0.5, 0.05), CLR = 0.08;
  const gTmp = new THREE.Vector3(), gLoc = new THREE.Vector3();
  const globeR = () => hero.R * hero.group.scale.x;
  function clearTile(g) {
    const Rg = globeR(), need = Rg + TH * g.scale.x + CLR;
    gTmp.subVectors(g.position, hero.group.position); let d = gTmp.length();
    if (d >= need) return d - need + CLR;
    if (d < 1e-4) { gTmp.set(0, 1, 0); d = 1; }
    g.position.addScaledVector(gTmp, (need - d) / d); S.clamps = (S.clamps || 0) + 1;
    return CLR;
  }
  function boxGap() { /* distance from the globe centre to the card's box, minus the globe radius */
    focus.updateMatrixWorld();
    gLoc.copy(hero.group.position); focus.worldToLocal(gLoc);
    const q = gTmp.set(Math.max(-0.5, Math.min(0.5, gLoc.x)), Math.max(-0.5, Math.min(0.5, gLoc.y)), Math.max(-0.05, Math.min(0.05, gLoc.z)));
    return gLoc.sub(q).length() * focus.scale.x - globeR();
  }
  function clearFocus() {
    for (let it = 0; it < 4; it++) {
      const gap = boxGap(); if (gap >= CLR) return gap;
      gTmp.subVectors(focus.position, hero.group.position); if (gTmp.lengthSq() < 1e-6) gTmp.set(0, 0, 1);
      focus.position.addScaledVector(gTmp.normalize(), CLR - gap + 0.01); S.clamps = (S.clamps || 0) + 1;
    }
    return boxGap();
  }

  /* ---------- layouts per section (desktop units; phones are remapped) ---------- */
  /* scroll reaction: the ring spins and tilts with scroll speed (set per frame) */
  let tilt = 0, roll = 0;
  const turn = (o) => { /* tilt the orbit offset about x, then roll about z: distances stay the same */
    const cx = Math.cos(tilt), sx = Math.sin(tilt), cz = Math.cos(roll), sz = Math.sin(roll);
    const y = o[1] * cx - o[2] * sx, z = o[1] * sx + o[2] * cx;
    return [o[0] * cz - y * sz, o[0] * sz + y * cz, z];
  };
  /* where each section's card sits [x, y, z, size] and how it leans */
  const SPOT = { viva: [1.5, 0.45, 0.9, 1.9], trainers: [-1.4, 0.05, 1.1, 2.0], steps: [2.4, -0.05, 0.9, 1.6],
    ways: [0, -0.2, 0.9, 1.45], bring: [2.5, -0.25, 0.9, 1.6], foot: [0.1, 1.15, 0.6, 1.1] };
  /* orbit width and globe size: narrower where copy sits on both sides */
  const ORBP = { ways: [1.75, 0.92], foot: [1.6, 0.85] };
  const LEAN = { viva: [0.05, -0.22, 0.02], trainers: [-0.02, 0.28, -0.03], steps: [0.04, -0.2, 0.02], ways: [0.04, 0, 0],
    bring: [0.04, -0.24, 0.02], foot: [0.06, -0.26, 0.02] };
  function layout(sec, idx, mobile) {
    const L = { hero: null, mark: [0, -1.7, -1], markRot: [0.1, -0.35, 0.05], markS: 0.001, focus: null, tiles: [] };
    const n = tiles.length;
    if (!SPOT[sec]) { /* hero: tiles ride the globe's orbit */
      L.hero = hero.pose(mobile);
      const c = L.hero.p;
      for (let i = 0; i < n; i++) { const d = hero.tileAt(i, n, orbT(), mobile);
        const o = turn([d.p[0] - c[0], d.p[1] - c[1], d.p[2] - c[2]]);
        L.tiles.push({ ...d, p: [c[0] + o[0], c[1] + o[1], c[2] + o[2]], j: i }); }
    } else {
      /* every other section: the card in front, the globe behind it, all tiles orbiting the globe */
      const sp = SPOT[sec], C = sp.slice(0, 3);
      if (mobile) C[0] = 0;
      L.focus = { p: C.slice(), s: sp[3], r: LEAN[sec] };
      const gz = C[2] - 2.3;
      const op = ORBP[sec] || [2.15, 1.1];
      L.hero = { p: [C[0], C[1], gz], s: op[1], r: [0.32, 0, -0.22] };
      const rx = op[0], ty = 1.5, rz = 1.25, spin = (sec === 'viva' || sec === 'trainers' || sec === 'steps') ? idx * 0.45 : 0;
      for (let j = 0; j < n; j++) {
        const a = j / n * Math.PI * 2 + 0.3 + orbT() * 0.1 + spin;
        const o = turn([Math.cos(a) * rx, -Math.sin(a) * ty, Math.sin(a) * rz]);
        const sz = sec === 'steps' ? (j < (idx + 1) * 3 ? 0.46 : 0.32) : 0.42;
        L.tiles.push({ p: [C[0] + o[0], C[1] + o[1], gz + o[2]], s: sz, face: false, dx: o[0], dy: o[1], j });
      }
      L.globeOnly = true;
    }
    if (mobile) {
      /* phones: the copy sits low, so the scene moves up and shrinks */
      const M = { top: [0, -0.5, 0.6, 0.72], viva: [0, 1.6, 0.6, 0.72], trainers: [0, 0.8, 0.6, 0.72], steps: [0, 1.95, 0.5, 0.6],
        ways: [0, 0.4, 0.6, 0.72], bring: [0.2, 2.75, 0.3, 0.5], foot: [0, 2.55, 0.32, 0.5] }[sec] || [0, 0, 0.6, 0.72];
      const fx = (v) => [v[0] * 0.34 + M[0], v[1] * M[2] + M[1], v[2]];
      if (L.focus) { L.focus.p = fx(L.focus.p); L.focus.p[0] = M[0]; L.focus.s *= 0.7; }
      L.tiles = L.tiles.map(t => { const q = fx(t.p);
        if (t.dx !== undefined) { q[0] += t.dx * (0.75 - 0.34); q[1] += t.dy * (0.75 - M[2]); } /* phones: a wider orbit, clear of the globe */
        return { ...t, p: q, s: t.s * M[3] }; });
      L.hero = { ...L.hero, p: fx(L.hero.p), s: L.hero.s * (L.hero.ms || M[3]) };
    }
    if (mobile && isStatic && sec !== 'top') {
      /* reduced motion on phones: the copy is not pinned, so the scene steps back behind it */
      L.focus = null; L.noSpark = true;
      L.hero = { ...L.hero, s: 0.001 };
      L.tiles = L.tiles.map(t => ({ ...t, s: 0.001 }));
    }
    return L;
  }

  /* ---------- sizing ---------- */
  let W = 0, H = 0, mobile = false;
  function resize() {
    W = window.innerWidth; H = window.innerHeight;
    renderer.setSize(W, H, false);
    camera.aspect = W / H; mobile = camera.aspect < 0.8;
    camera.position.z = mobile ? 13 : 9;
    camera.updateProjectionMatrix();
    bgU.uAspect.value = camera.aspect;
    dustCam.aspect = camera.aspect; dustCam.updateProjectionMatrix(); dustU.uPx.value = renderer.getPixelRatio();
    if (M) M.resize(H);
    if (isStatic) frame(0, true);
  }
  window.addEventListener('resize', resize);

  /* ---------- pointer parallax ---------- */
  const ptr = { x: 0, y: 0, tx: 0, ty: 0 };
  if (!isStatic) window.addEventListener('pointermove', e => { ptr.tx = e.clientX / W - 0.5; ptr.ty = e.clientY / H - 0.5; }, { passive: true });

  /* palette per section */
  const PAL = { top: ['#1C1C20', '#3A3A3E'], viva: ['#1C1C20', '#3A3A3E'], trainers: ['#1C1C20', '#3A3A3E'], steps: ['#1C1C20', '#3A3A3E'], ways: ['#1C1C20', '#3A3A3E'], bring: ['#1C1C20', '#3A3A3E'], foot: ['#1C1C20', '#3A3A3E'] }; /* premium black: neutral light only */
  const cA = new THREE.Color(), cB = new THREE.Color();
  const tmpV = new THREE.Vector3(), tmpQ = new THREE.Quaternion(), tmpE = new THREE.Euler();

  let last = performance.now(), t = 0, frameN = 0;
  let lastSY = window.scrollY, sv = 0, stepKey = '', tChange = -9;
  const cl = (v) => Math.max(0, Math.min(1, v)), easeO = (v) => 1 - Math.pow(1 - cl(v), 3);
  const backO = (v) => { v = cl(v); return Math.max(0, 1 + 2.7 * Math.pow(v - 1, 3) + 1.7 * Math.pow(v - 1, 2)); };
  const rimCol = new THREE.Color();
  function frame(now, snap) {
    const dt = Math.min(0.05, (now - last) / 1000 || 0); last = now;
    if (!isStatic) t += dt;
    const k = snap ? 1 : 1 - Math.pow(0.0025, dt); // damping

    /* scroll speed (screens per second) spins and tilts the ring */
    if (!isStatic) {
      const sy = window.scrollY, v = H ? (sy - lastSY) / Math.max(dt, 1 / 240) / H : 0; lastSY = sy;
      sv += (Math.max(-4, Math.min(4, v)) - sv) * Math.min(1, dt * 5);
      if (M) M.op += Math.max(-2.5, Math.min(2.5, sv)) * dt * 2.4;
      tilt += (Math.max(-0.3, Math.min(0.3, sv * 0.22)) - tilt) * Math.min(1, dt * 4);
      roll += (Math.max(-0.14, Math.min(0.14, -sv * 0.09)) - roll) * Math.min(1, dt * 4);
    }
    const L = layout(S.sec, S.idx, mobile);
    const sk = S.sec + ':' + S.idx + ':' + (S.way || 0);
    if (sk !== stepKey) { stepKey = sk; tChange = t; }

    /* the big card comes out of the small tile it belongs to, and goes back into it */
    const want = L.focus ? keyOf(S.sec, S.idx) : '';
    const wantSrc = L.focus ? srcOf(S.sec, S.idx) : -1;
    const swapIn = () => {
      shown.key = want; shown.src = wantSrc; shown.t0 = t; shown.burst = false; if (!want) return;
      const rim = RIMS[wantSrc]; fGlow.material.color.set(rim);
      drawCard(focusCanvas, want, isStatic ? 1 : 0, 0); focusTex.needsUpdate = true;
      const words = CHIPS[want] || [];
      chips.forEach((m, i) => { const u = m.userData; u.on = i < words.length;
        if (u.on) { drawChip(u.cv, words[i], rim); u.tx.needsUpdate = true; } m.scale.setScalar(0.001); m.position.set(0, 0, 0.16); });
      const g = tiles[wantSrc]; focus.position.copy(g.position); focus.quaternion.copy(g.quaternion);
      focus.scale.setScalar(Math.max(0.03, g.scale.x)); g.scale.setScalar(0.001);
    };
    if (shown.key !== want && (snap || !shown.key)) swapIn();
    const homeS = shown.key ? L.tiles[shown.src].s : 0;
    if (shown.key) L.tiles[shown.src] = { ...L.tiles[shown.src], s: 0.001 };
    const going = !!shown.key && shown.key !== want;

    /* mark (kept off-stage in D2/D4) */
    markG.scale.setScalar(markG.scale.x + (L.markS - markG.scale.x) * k);
    markG.visible = markG.scale.x > 0.02;

    /* hero object first: everything else keeps clear of where the globe is now */
    const hp = L.hero || hero.away;
    const hg = hero.group;
    hg.position.lerp(tmpV.set(hp.p[0], hp.p[1] + (isStatic ? 0 : Math.sin(t * 0.7) * 0.04), hp.p[2]), snap ? 1 : k * 0.8);
    let ty = 0, tx = 0;
    if (M && M.hover >= 0) { const g = tiles[M.hover], a = M.hoverAmt[M.hover];
      ty = Math.max(-0.45, Math.min(0.45, (g.position.x - hg.position.x) * 0.16)) * a;
      tx = Math.max(-0.3, Math.min(0.3, -(g.position.y - hg.position.y) * 0.16)) * a; }
    tmpQ.setFromEuler(tmpE.set(hp.r[0] + ptr.y * 0.12 + tx + tilt * 0.5, hp.r[1] + ptr.x * 0.25 + ty, hp.r[2] + roll));
    hg.quaternion.slerp(tmpQ, M ? Math.max(k, Math.min(1, dt * 3)) : k);
    hg.scale.setScalar(hg.scale.x + (hp.s - hg.scale.x) * k);
    hg.visible = hg.position.y > hero.away.p[1] + 0.3;
    hero.orbitOn = !L.globeOnly;
    hero.update(t, dt, isStatic);

    /* tiles */
    if (M) {
      M.orbitOf = () => tiles.map((g, i) => i).filter(i => tiles[i].visible && tiles[i].scale.x > 0.15 && i !== (shown.key ? shown.src : -1));
      M.update(dt, t);
    }
    frameN++;
    let gapMin = 99;
    tiles.forEach((g, i) => {
      const d = L.tiles[i], u = g.userData, sd = u.seed;
      const fl = isStatic ? 0 : 1;
      const hv = M ? M.hoverAmt[i] : 0, kick = M ? M.kick[i] : 0, fx = M ? M.flash[i] : 0;
      /* idle float and bob; hover lifts the tile toward you */
      tmpV.set(d.p[0] + Math.sin(t * 0.6 + sd) * 0.08 * fl, d.p[1] + (Math.cos(t * 0.7 + sd * 2) * 0.1 + Math.sin(t * 1.3 + sd * 4) * 0.035) * fl + hv * 0.12, d.p[2] + hv * 0.4);
      /* after a section change the tiles set off one after another */
      const kk = snap ? 1 : k * (0.06 + 0.94 * cl((t - tChange - (d.j ?? i) * 0.055) / 0.35));
      g.position.lerp(tmpV, hv > 0.01 ? Math.max(kk, k * 0.5) : kk);
      const look = d.face ? 0 : 1, idle = fl * (1 - hv);
      tmpQ.setFromEuler(tmpE.set(0.18 * look * Math.sin(sd * 3) * (1 - hv) + ptr.y * 0.2 + Math.sin(t * 0.5 + sd) * 0.08 * idle + tilt * 0.6,
        (-0.35 * g.position.x / 4) * look * (1 - hv) + Math.sin(t * 0.4 + sd) * 0.12 * idle + ptr.x * 0.25 + sv * 0.12,
        Math.sin(sd * 5) * 0.18 * (1 - hv) + Math.sin(t * 0.45 + sd * 2) * 0.09 * idle));
      g.quaternion.slerp(tmpQ, k);
      const ts = d.s * (1 + 0.2 * hv + 0.35 * Math.sin(kick * Math.PI) * kick);
      g.scale.setScalar(g.scale.x + (ts - g.scale.x) * (hv > 0.01 || kick > 0 ? Math.max(k, Math.min(1, dt * 12)) : k));
      g.children[2].material.opacity = 0.16 + 0.3 * hv + 0.45 * fx;
      /* the face animates: redrawn at about 30 fps, half the tiles each frame */
      if (M && g.visible && g.scale.x > 0.05 && (frameN + i) % 2 === 0) { drawIcon(u.cx, u.name, t + sd); u.tex.needsUpdate = true; }
    });

    /* focus card: fly out, open, build in; or close and fly home */
    const ot = isStatic ? 9 : t - shown.t0;              // seconds since this card came out
    if (going) {
      const g = tiles[shown.src], kh = Math.min(1, k * 2.2);
      focus.position.lerp(g.position, kh); focus.quaternion.slerp(g.quaternion, kh);
      focus.scale.setScalar(focus.scale.x + (homeS - focus.scale.x) * kh);
      if (focus.position.distanceTo(g.position) < 0.12 && focus.scale.x < homeS * 1.25) {
        g.scale.setScalar(focus.scale.x); shown.key = ''; swapIn();
      }
    } else if (L.focus && shown.key) {
      const fly = easeO(ot / 0.9);                         // the swing open as it flies out
      focus.position.lerp(tmpV.set(L.focus.p[0], L.focus.p[1] + (isStatic ? 0 : Math.sin(t * 0.9) * 0.05), L.focus.p[2]), k);
      tmpQ.setFromEuler(tmpE.set(L.focus.r[0] + ptr.y * 0.1 - (1 - fly) * 0.35, L.focus.r[1] + ptr.x * 0.16 + (1 - fly) * 0.7, L.focus.r[2] + (1 - fly) * 0.12));
      focus.quaternion.slerp(tmpQ, k);
      focus.scale.setScalar(focus.scale.x + (L.focus.s * (1 + 0.06 * Math.sin(Math.PI * cl(ot / 0.9))) - focus.scale.x) * k);
      /* the parts build in once it is out; the timer and the active row stay live */
      if (!isStatic && (frameN % 2 === 0)) { drawCard(focusCanvas, shown.key, cl((ot - 0.45) / 1.5), ot); focusTex.needsUpdate = true; }
      if (M && !shown.burst && ot > 0.55) { shown.burst = true; M.burst(focus.position, shown.src, 46, 3.2, 1.4); M.ring(focus.position, shown.src, focus.scale.x * 0.8); }
    } else focus.scale.setScalar(focus.scale.x + (0.001 - focus.scale.x) * k);
    focus.visible = focus.scale.x > 0.02;
    /* last word on every tile: nothing may sit inside the globe (covers lerps, hover, drag, the hand-back) */
    if (hg.visible) tiles.forEach(g => { if (g.scale.x > 0.01) gapMin = Math.min(gapMin, clearTile(g)); });
    const fGap = focus.visible && hg.visible ? clearFocus() : 99;
    /* the card's own light, and the labels that pop out of it */
    const open = going || !shown.key ? 0 : easeO((ot - 0.2) / 0.8);
    fGlow.material.opacity += ((isStatic && shown.key ? 0.34 : 0.4 * open) - fGlow.material.opacity) * (going ? Math.min(1, k * 3) : k);
    chips.forEach((m, i) => {
      const u = m.userData, s0 = SLOTS[i];
      const a = !u.on || going || !shown.key ? 0 : isStatic ? 1 : backO((ot - 0.75 - i * 0.18) / 0.55);
      const bob = isStatic ? 0 : Math.sin(t * 1.1 + i * 2) * 0.03;
      tmpV.set(s0[0] * Math.min(1, a), s0[1] * Math.min(1, a) + bob, 0.16 + (s0[2] - 0.16) * Math.min(1, a));
      if (going || a === 0) { m.position.lerp(tmpV.set(0, 0, 0.16), Math.min(1, k * 3)); m.scale.setScalar(m.scale.x * (1 - Math.min(1, k * 3)) + 0.001); }
      else { m.position.copy(tmpV); m.scale.setScalar(Math.max(0.001, a)); }
      m.visible = m.scale.x > 0.01;
      m.quaternion.setFromEuler(tmpE.set(0, 0, isStatic ? 0 : Math.sin(t * 0.8 + i) * 0.03));
    });
    S.gap = { tile: gapMin, card: fGap };

    /* the spark sits on the hero's light point (kept dark in D2/D4) */
    markG.updateMatrixWorld();
    if (L.hero) { hg.updateMatrixWorld(true); hero.tip(tipW); } else tipW.copy(TIP).applyMatrix4(markG.matrixWorld);
    spark.position.lerp(tipW, snap ? 1 : Math.min(1, k * 1.6));
    tipLight.position.copy(spark.position);
    spark.visible = false; /* D2: no flash light */
    tipLight.intensity = 0;

    /* camera parallax */
    ptr.x += (ptr.tx - ptr.x) * (snap ? 1 : 0.05); ptr.y += (ptr.ty - ptr.y) * (snap ? 1 : 0.05);
    camera.position.x = ptr.x * 0.5; camera.position.y = -ptr.y * 0.3;
    camera.lookAt(0, 0, 0);

    /* rays follow the spark */
    tmpV.copy(spark.position).project(camera);
    bgU.uFocus.value.set(tmpV.x * 0.5 + 0.5, tmpV.y * 0.5 + 0.5);
    const pal = PAL[S.sec] || PAL.top;
    bgU.uA.value.lerp(cA.set(pal[0]), k * 0.5); bgU.uB.value.lerp(cB.set(pal[1]), k * 0.5);
    bgU.uTime.value = t;
    bgU.uPow.value = S.sec === 'trainers' ? 0.55 : 1;

    renderer.clear();
    renderer.render(bgScene, bgCam);
    dustU.uTime.value = t; dustU.uScroll.value = window.scrollY / H * 0.4;
    renderer.render(dustScene, dustCam);
    renderer.render(scene, camera);
  }

  resize();
  if (isStatic) {
    /* reduced motion / ?shot: still frames, re-laid out when the section changes */
    let lastSec = '';
    const still = () => { const key = S.sec + S.idx + (S.way || 0); if (key !== lastSec) { lastSec = key; frame(performance.now(), true); } };
    window.addEventListener('scroll', () => requestAnimationFrame(still), { passive: true });
    document.querySelectorAll('.row').forEach(r => r.addEventListener('click', () => requestAnimationFrame(() => { lastSec = ''; still(); })));
    frame(performance.now(), true);
  } else {
    frame(performance.now(), true);
    const loop = (now) => { if (!document.hidden) frame(now); requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  }
}

/* ================= canvas drawing: our own icons and screens ================= */
function rr(c, x, y, w, h, r) { c.beginPath(); c.roundRect ? c.roundRect(x, y, w, h, r) : c.rect(x, y, w, h); }

function drawSpark() {
  const cv = document.createElement('canvas'); cv.width = cv.height = 256; const c = cv.getContext('2d');
  const g = c.createRadialGradient(128, 128, 0, 128, 128, 128);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.08, 'rgba(255,225,230,.9)'); g.addColorStop(0.25, 'rgba(255,90,110,.28)'); g.addColorStop(1, 'rgba(255,40,70,0)');
  c.fillStyle = g; c.fillRect(0, 0, 256, 256);
  c.globalCompositeOperation = 'lighter';
  [[0, 1], [Math.PI / 2, 1], [Math.PI / 4, 0.45], [-Math.PI / 4, 0.45]].forEach(([a, s]) => {
    c.save(); c.translate(128, 128); c.rotate(a);
    const lg = c.createLinearGradient(-128 * s, 0, 128 * s, 0);
    lg.addColorStop(0, 'rgba(255,200,210,0)'); lg.addColorStop(0.5, 'rgba(255,240,242,.85)'); lg.addColorStop(1, 'rgba(255,200,210,0)');
    c.fillStyle = lg; c.fillRect(-128 * s, -1.5, 256 * s, 3); c.restore();
  });
  return cv;
}

function glowCanvas() {
  const cv = document.createElement('canvas'); cv.width = cv.height = 128; const c = cv.getContext('2d');
  const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.2, 'rgba(255,255,255,.5)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = g; c.fillRect(0, 0, 128, 128); return cv;
}
