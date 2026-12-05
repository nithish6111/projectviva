/* ProjectViva landing · real-time hero (Three.js 0.160 via importmap).
   A black code monolith, red rim light, and code glyphs that drift and lock into a shell as you scroll.
   Pauses off-screen and in hidden tabs, caps pixel ratio at 2, falls back to a CSS glow without WebGL. */
const root = document.documentElement;
const canvas = document.getElementById('lp-gl');
const isStatic = root.classList.contains('lp-static');

function fail() { root.classList.add('lp-no-gl'); }

async function main() {
  let THREE, RoundedBoxGeometry;
  try {
    THREE = await import('three');
    ({ RoundedBoxGeometry } = await import('three/addons/geometries/RoundedBoxGeometry.js'));
  } catch (e) { fail(); return; }

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: isStatic });
  } catch (e) { fail(); return; }
  if (document.fonts && document.fonts.ready) { try { await document.fonts.ready; } catch (e) {} }

  const RED = new THREE.Color('#D3172B');
  const mobile = () => innerWidth < 700;
  renderer.setClearColor(0x050507, 1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x050507, 0.045);
  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 100);
  camera.position.set(0, 0.4, 12);

  const world = new THREE.Group();
  scene.add(world);

  /* ---------- backlight halo (the red light behind the object) ---------- */
  function radialTex(stops) {
    const c = document.createElement('canvas'); c.width = c.height = 256;
    const g = c.getContext('2d'), gr = g.createRadialGradient(128, 128, 0, 128, 128, 128);
    stops.forEach(([o, col]) => gr.addColorStop(o, col));
    g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  }
  const halo = new THREE.Mesh(new THREE.PlaneGeometry(13, 13), new THREE.MeshBasicMaterial({
    map: radialTex([[0, 'rgba(211,23,43,0.95)'], [0.25, 'rgba(211,23,43,0.45)'], [0.6, 'rgba(120,8,20,0.12)'], [1, 'rgba(0,0,0,0)']]),
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  halo.position.set(0, 0.2, -3.2);
  world.add(halo);

  /* ---------- the monolith ---------- */
  const W = 2.3, H = 3.5, D = 0.36;
  const monoMat = new THREE.ShaderMaterial({
    uniforms: { uRed: { value: RED }, uTime: { value: 0 } },
    vertexShader: `
      varying vec3 vN; varying vec3 vV; varying vec3 vP;
      void main(){
        vec4 mv = modelViewMatrix * vec4(position,1.0);
        vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); vP = position;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform vec3 uRed; varying vec3 vN; varying vec3 vV; varying vec3 vP;
      void main(){
        vec3 N = normalize(vN); vec3 V = normalize(vV);
        float fres = pow(1.0 - clamp(dot(N,V),0.0,1.0), 5.0);
        vec3 base = vec3(0.002,0.002,0.003) + vec3(0.004) * (vP.y * 0.25 + 0.4);
        // red rim from behind on the left and right
        float side = pow(abs(N.x), 3.0);
        vec3 rim = uRed * (fres * 3.2 + side * 0.10);
        // cool key light from above
        vec3 L = normalize(vec3(-0.3, 1.0, 0.6));
        float spec = pow(max(dot(reflect(-L,N),V),0.0), 48.0) * 0.35;
        gl_FragColor = vec4(base + rim + vec3(spec), 1.0);
        #include <colorspace_fragment>
      }`
  });
  const mono = new THREE.Mesh(new RoundedBoxGeometry(W, H, D, 5, 0.07), monoMat);

  // code etched into both faces
  function codeTex() {
    const c = document.createElement('canvas'); c.width = 512; c.height = 780;
    const g = c.getContext('2d');
    g.clearRect(0, 0, 512, 780);
    const lines = [
      ['def ', 'login', '(request):'], ['    user = ', 'find_user', '(email)'], ['    if not user:', '', ''],
      ['        return ', 'error', '(401)'], ['', '', ''], ['    ok = ', 'bcrypt', '.check(pw, user.hash)'],
      ['    if not ok:', '', ''], ['        return ', 'error', '(401)'], ['', '', ''],
      ['    token = ', 'sign', '(user.id)'], ['    return ', 'json', '(token)'], ['', '', ''],
      ['@app.route(', '"/cart"', ')'], ['def ', 'add', '(item, qty):'], ['    if qty <= 0:', '', ''],
      ['        return ', 'error', '(400)'], ['    cart.', 'push', '(item, qty)'], ['', '', ''],
      ['class ', 'Order', '(Model):'], ['    total = ', 'Decimal', '()'], ['    status = ', 'Enum', '()'],
    ];
    g.font = '500 21px "Geist Mono", ui-monospace, Menlo, monospace';
    g.textBaseline = 'top';
    let y = 46;
    lines.forEach((ln, i) => {
      let x = 40;
      ln.forEach((part, j) => {
        const hot = i === 5; // one line burns red: the line the viva asks about
        g.fillStyle = hot ? 'rgba(255,70,88,1)' : (j === 1 ? 'rgba(255,255,255,0.62)' : 'rgba(255,255,255,0.30)');
        g.fillText(part, x, y); x += g.measureText(part).width;
      });
      y += 33;
    });
    // a red marker beside the hot line
    g.fillStyle = 'rgba(211,23,43,1)'; g.fillRect(22, 46 + 5 * 33 + 2, 5, 22);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
  }
  const ct = codeTex();
  const faceMat = new THREE.MeshBasicMaterial({ map: ct, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const front = new THREE.Mesh(new THREE.PlaneGeometry(W * 0.9, H * 0.9), faceMat);
  front.position.z = D / 2 + 0.002;
  const back = front.clone(); back.rotation.y = Math.PI; back.position.z = -D / 2 - 0.002;
  const monolith = new THREE.Group();
  monolith.add(mono, front, back);
  world.add(monolith);

  // floor reflection of the light
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(14, 14), new THREE.MeshBasicMaterial({
    map: radialTex([[0, 'rgba(211,23,43,0.55)'], [0.4, 'rgba(211,23,43,0.12)'], [1, 'rgba(0,0,0,0)']]),
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = -H / 2 - 0.55;
  world.add(floor);

  /* ---------- glyph cloud ---------- */
  const glyphs = '{}<>()[];=/*+-#:.$&|!?%01';
  const COLS = 8, ROWS = 4;
  const atlas = (() => {
    const s = 64, c = document.createElement('canvas'); c.width = COLS * s; c.height = ROWS * s;
    const g = c.getContext('2d');
    g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = '500 44px "Geist Mono", ui-monospace, Menlo, monospace';
    for (let i = 0; i < COLS * ROWS; i++) {
      const ch = glyphs[i % glyphs.length];
      g.fillText(ch, (i % COLS) * s + s / 2, Math.floor(i / COLS) * s + s / 2 + 2);
    }
    const t = new THREE.CanvasTexture(c); t.minFilter = THREE.LinearMipmapLinearFilter; return t;
  })();

  const N = mobile() ? 800 : 1500;
  const aStart = new Float32Array(N * 3), aEnd = new Float32Array(N * 3), aMeta = new Float32Array(N * 4);
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < N; i++) {
    // start: wide scatter far from the object
    const r0 = 9 + Math.random() * 14, th = Math.random() * Math.PI * 2, ph = Math.acos(2 * Math.random() - 1);
    aStart[i * 3] = r0 * Math.sin(ph) * Math.cos(th);
    aStart[i * 3 + 1] = r0 * Math.cos(ph) * 0.7;
    aStart[i * 3 + 2] = r0 * Math.sin(ph) * Math.sin(th) - 4;
    // end: a fibonacci shell around the monolith, slightly tall
    const y = 1 - (i / (N - 1)) * 2, rr = Math.sqrt(1 - y * y), a = golden * i;
    const R = 3.3 + (Math.random() - 0.5) * 0.35;
    aEnd[i * 3] = Math.cos(a) * rr * R;
    aEnd[i * 3 + 1] = y * R * 1.12;
    aEnd[i * 3 + 2] = Math.sin(a) * rr * R;
    aMeta[i * 4] = Math.floor(Math.random() * COLS * ROWS); // glyph
    aMeta[i * 4 + 1] = Math.random();                       // seed
    aMeta[i * 4 + 2] = Math.random() < 0.14 ? 1 : 0;        // red
    aMeta[i * 4 + 3] = 0.6 + Math.random() * 0.8;           // size
  }
  const gGeo = new THREE.BufferGeometry();
  gGeo.setAttribute('position', new THREE.BufferAttribute(aEnd, 3));
  gGeo.setAttribute('aStart', new THREE.BufferAttribute(aStart, 3));
  gGeo.setAttribute('aMeta', new THREE.BufferAttribute(aMeta, 4));
  const gMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uP: { value: 0 }, uTime: { value: 0 }, uAtlas: { value: atlas }, uRed: { value: RED },
                uScale: { value: 1 }, uGrid: { value: new THREE.Vector2(COLS, ROWS) } },
    vertexShader: `
      attribute vec3 aStart; attribute vec4 aMeta;
      uniform float uP; uniform float uTime; uniform float uScale;
      varying float vGlyph; varying float vRed; varying float vA;
      void main(){
        float seed = aMeta.y;
        float p = clamp(uP * 1.5 - seed * 0.5, 0.0, 1.0);
        p = 1.0 - pow(1.0 - p, 3.0);
        vec3 pos = mix(aStart, position, p);
        // loose drift until locked
        float loose = 1.0 - p;
        pos += vec3(sin(uTime*0.4 + seed*40.0), cos(uTime*0.33 + seed*31.0), sin(uTime*0.27 + seed*17.0)) * (0.12 + loose * 0.9);
        // the shell turns slowly
        float a = uTime * 0.06 + loose * seed * 2.0;
        pos.xz = mat2(cos(a), -sin(a), sin(a), cos(a)) * pos.xz;
        vec4 mv = modelViewMatrix * vec4(pos, 1.0);
        gl_PointSize = aMeta.w * 150.0 * uScale / -mv.z;
        gl_Position = projectionMatrix * mv;
        vGlyph = aMeta.x; vRed = aMeta.z;
        vA = (0.25 + 0.75 * p) * smoothstep(22.0, 6.0, -mv.z);
      }`,
    fragmentShader: `
      uniform sampler2D uAtlas; uniform vec3 uRed; uniform vec2 uGrid;
      varying float vGlyph; varying float vRed; varying float vA;
      void main(){
        vec2 cell = vec2(mod(vGlyph, uGrid.x), floor(vGlyph / uGrid.x));
        vec2 uv = (cell + vec2(gl_PointCoord.x, gl_PointCoord.y)) / uGrid;
        uv.y = 1.0 - uv.y;
        float m = texture2D(uAtlas, uv).a;
        vec3 col = mix(vec3(0.75), uRed * 2.2, vRed);
        gl_FragColor = vec4(col * m * vA, m * vA);
      }`
  });
  const cloud = new THREE.Points(gGeo, gMat);
  cloud.frustumCulled = false;
  world.add(cloud);

  /* ---------- layout ---------- */
  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, mobile() ? 1.5 : 2));
    renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.updateProjectionMatrix();
    const m = mobile();
    world.scale.setScalar(m ? 0.56 : 0.68);
    world.position.y = m ? 1.6 : 1.6;
    gMat.uniforms.uScale.value = renderer.getPixelRatio() * (h / 900);
  }
  addEventListener('resize', resize);
  resize();

  /* ---------- motion ---------- */
  const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
  addEventListener('pointermove', (e) => { pointer.tx = e.clientX / innerWidth - 0.5; pointer.ty = e.clientY / innerHeight - 0.5; }, { passive: true });

  let intro = isStatic ? 1 : 0, scrollP = 0, visible = true, running = false, last = performance.now(), t = 0;
  function frame(now) {
    const dt = Math.min((now - last) / 1000, 0.05); last = now; t += dt;
    intro = Math.min(1, intro + dt / 2.6);
    const target = (window.PVL && window.PVL.heroP) || 0;
    scrollP += (target - scrollP) * Math.min(1, dt * 6);
    const e = 1 - Math.pow(1 - intro, 3);
    // intro brings the cloud 60% of the way, scroll locks it into the shell
    gMat.uniforms.uP.value = isStatic ? 1 : e * 0.62 + scrollP * 0.38;
    gMat.uniforms.uTime.value = t;
    monolith.rotation.y = 0.5 + Math.sin(t * 0.14) * 0.42 + scrollP * (Math.PI * 2 - 1.0);
    monolith.rotation.z = -0.06;
    monolith.rotation.x = Math.sin(t * 0.3) * 0.03;
    monolith.position.y = Math.sin(t * 0.6) * 0.06;
    pointer.x += (pointer.tx - pointer.x) * 0.04; pointer.y += (pointer.ty - pointer.y) * 0.04;
    camera.position.x = pointer.x * 1.2;
    camera.position.y = 0.4 - pointer.y * 0.6;
    camera.position.z = 12 - scrollP * 1.6;
    camera.lookAt(0, 0, 0);
    halo.material.opacity = 0.85 + Math.sin(t * 0.8) * 0.08;
    renderer.render(scene, camera);
    if (running) requestAnimationFrame(frame);
  }
  function start() { if (!running && visible && !document.hidden) { running = true; last = performance.now(); requestAnimationFrame(frame); } }
  function stop() { running = false; }

  if (isStatic) {
    // reduced motion or capture mode: one still frame, fully assembled
    t = 2.0; frame(performance.now());
    addEventListener('resize', () => frame(performance.now()));
    return;
  }
  new IntersectionObserver(([en]) => { visible = en.isIntersecting; visible ? start() : stop(); }, { threshold: 0 }).observe(canvas);
  document.addEventListener('visibilitychange', () => { document.hidden ? stop() : start(); });
  start();
}
main().catch(fail);
