/* ProjectViva · Concept D4 · the hero globe: a real Earth.
   Textures (static/preview/d4/textures, 2048 px desktop / 1024 px phones, JPG):
     day_*    colour map        <- three.js examples/textures/planets/earth_atmos_2048.jpg
     water_*  specular / ocean  <- three.js examples/textures/planets/earth_specular_2048.jpg
     normal_* terrain normals   <- three.js examples/textures/planets/earth_normal_2048.jpg
     lights_* night city lights <- three.js examples/textures/planets/earth_lights_2048.png
     clouds_* cloud cover       <- three.js examples/textures/planets/earth_clouds_2048.png (alpha channel as grey)
   Source: github.com/mrdoob/three.js at tag r160, released under the MIT licence
   (Copyright © 2010-2023 three.js authors). The imagery derives from NASA Blue Marble / Black Marble,
   which is public domain. Resized and recompressed for this page; no other changes.
   Lit by one key light from the upper left, with a soft blue atmosphere and the scene's red / violet rim.
   Until the textures arrive the globe is a plain dark sphere. */
import * as THREE from 'three';

const R = 1.3;
const VIO = new THREE.Color('#7A5CFF'), RED = new THREE.Color('#FF3048'), SKY = new THREE.Color('#5C9BFF');
const KEY = new THREE.Vector3(-1, 0.62, 0.18).normalize(); // world direction toward the key light (upper left, a little in front)

const VERT = `varying vec2 vUv; varying vec3 vN; varying vec3 vT; varying vec3 vW;
  void main(){ vUv = uv;
    vec3 n = normal; vec3 t = vec3(n.z, 0., -n.x); /* east, along +u of SphereGeometry */
    vN = normalize(mat3(modelMatrix) * n);
    vT = normalize(mat3(modelMatrix) * (length(t) > 1e-4 ? t : vec3(1., 0., 0.)));
    vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w; }`;

const EARTH_FRAG = `uniform sampler2D uDay, uWater, uNormal, uLights, uClouds;
  uniform vec3 uL, uVio, uRed, uSky; uniform float uReady, uCloudU;
  varying vec2 vUv; varying vec3 vN; varying vec3 vT; varying vec3 vW;
  void main(){
    vec3 g = normalize(vN), t = normalize(vT - g * dot(vT, g)), b = cross(g, t);
    vec3 tn = texture2D(uNormal, vUv).xyz * 2. - 1.; tn.xy *= .9 * uReady;
    vec3 n = normalize(t * tn.x + b * tn.y + g * tn.z);
    vec3 v = normalize(cameraPosition - vW);
    float geo = dot(g, uL), ndl = max(dot(n, uL), 0.);
    float day = smoothstep(-.12, .3, geo);                    /* soft, dark terminator */
    vec3 albedo = mix(vec3(.018, .016, .03), texture2D(uDay, vUv).rgb, uReady);
    /* the cloud layer drifts above; its shadow darkens the ground a little */
    float cs = texture2D(uClouds, vUv + vec2(uCloudU - .004, .002)).r * uReady;
    vec3 col = albedo * (vec3(.012, .01, .022) + vec3(1., .97, .93) * ndl * 1.55) * (1. - cs * .35 * day);
    /* oceans shine: specular only where the water mask is white */
    float water = texture2D(uWater, vUv).r * uReady;
    vec3 h = normalize(uL + v);
    col += vec3(1., .93, .86) * pow(max(dot(n, h), 0.), 48.) * water * .75 * day;
    col += uSky * pow(max(dot(n, h), 0.), 6.) * water * .05 * day;
    /* city lights on the night side only */
    vec3 city = texture2D(uLights, vUv).rgb * vec3(1., .78, .52);
    col += city * (1. - smoothstep(-.18, .12, geo)) * 1.25 * uReady;
    /* atmosphere and the scene's rim on the limb */
    float f = pow(1. - max(dot(g, v), 0.), 3.);
    /* no limb glow */
    gl_FragColor = vec4(col, 1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

const CLOUD_FRAG = `uniform sampler2D uClouds; uniform vec3 uL; uniform float uReady, uCloudU;
  varying vec2 vUv; varying vec3 vN; varying vec3 vT; varying vec3 vW;
  void main(){
    vec3 g = normalize(vN), v = normalize(cameraPosition - vW);
    float c = texture2D(uClouds, vUv + vec2(uCloudU, 0.)).r;
    float geo = dot(g, uL), lit = max(geo, 0.) * 1.25 + .03;
    float a = c * smoothstep(-.25, .2, geo) * .88 * uReady * smoothstep(0., .18, dot(g, v));
    gl_FragColor = vec4(vec3(1., .985, .97) * lit, a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

const ATMO_FRAG = `uniform vec3 uL, uSky, uVio, uRed; uniform float uEdge;
  varying vec2 vUv; varying vec3 vN; varying vec3 vT; varying vec3 vW;
  void main(){
    vec3 g = normalize(vN), v = normalize(cameraPosition - vW);
    float d = -dot(g, v);                    /* back faces: 0 at the shell's edge, uEdge at the Earth's limb */
    float k = pow(clamp(d / uEdge, 0., 1.), 2.2) * (1. - smoothstep(uEdge, uEdge + .12, d));
    float day = smoothstep(-.45, .5, dot(g, uL));
    vec3 c = uSky * (.25 + .75 * day) + mix(uVio, uRed, smoothstep(-.4, .7, g.x)) * .2;
    gl_FragColor = vec4(c * k * .85, k);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

export function makeHero(scene, renderer, onReady) {
  const group = new THREE.Group();
  const spin = new THREE.Group(); // turns; the group itself carries the tilt
  group.add(spin); scene.add(group);
  group.position.set(0, -7.5, 0);
  spin.rotation.y = -3.28; // India, a little left of centre, in the light

  /* until the textures load: 1 px stand-ins, so the first frames show a plain dark sphere */
  const px = (r, g, b) => { const t = new THREE.DataTexture(new Uint8Array([r, g, b, 255]), 1, 1); t.needsUpdate = true; return t; };
  const U = {
    uDay: { value: px(0, 0, 0) }, uWater: { value: px(0, 0, 0) }, uNormal: { value: px(128, 128, 255) },
    uLights: { value: px(0, 0, 0) }, uClouds: { value: px(0, 0, 0) },
    uL: { value: KEY.clone() }, uVio: { value: VIO }, uRed: { value: RED }, uSky: { value: SKY },
    uReady: { value: 0 }, uCloudU: { value: 0 }
  };

  const earth = new THREE.Mesh(new THREE.SphereGeometry(R, 128, 96), new THREE.ShaderMaterial({ uniforms: U, vertexShader: VERT, fragmentShader: EARTH_FRAG }));
  spin.add(earth);
  const clouds = new THREE.Mesh(new THREE.SphereGeometry(R * 1.008, 96, 72), new THREE.ShaderMaterial({
    uniforms: U, vertexShader: VERT, fragmentShader: CLOUD_FRAG, transparent: true, depthWrite: false
  }));
  spin.add(clouds);
  const AR = R * 1.1;
  const atmo = new THREE.Mesh(new THREE.SphereGeometry(AR, 64, 48), new THREE.ShaderMaterial({
    uniforms: { uL: U.uL, uSky: U.uSky, uVio: U.uVio, uRed: U.uRed, uEdge: { value: Math.sqrt(1 - (R / AR) ** 2) } },
    vertexShader: VERT, fragmentShader: ATMO_FRAG, side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending
  }));
  atmo.visible = false; group.add(atmo); // no atmosphere glow

  /* textures: the small set on phones, loaded in the background, then faded in */
  const still = document.documentElement.classList.contains('static');
  const size = window.innerWidth < 760 ? 1024 : 2048;
  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const loader = new THREE.TextureLoader();
  const names = { uDay: 'day', uWater: 'water', uNormal: 'normal', uLights: 'lights', uClouds: 'clouds' };
  let fade = 0, fading = false;
  Promise.all(Object.entries(names).map(([k, n]) => loader.loadAsync(new URL(`textures/${n}_${size}.jpg?v=1`, import.meta.url).href).then((t) => {
    if (k === 'uDay' || k === 'uLights') t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = aniso; return [k, t];
  }))).then((list) => {
    list.forEach(([k, t]) => { U[k].value = t; });
    if (still) { U.uReady.value = 1; } else fading = true;
    onReady && onReady();
  }).catch(() => { /* keep the dark sphere */ });

  /* the orbit the tiles ride on */
  const orbit = new THREE.Mesh(new THREE.TorusGeometry(1, 0.0035, 4, 160), new THREE.MeshBasicMaterial({ color: '#8f6bff', transparent: true, opacity: 0.32, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  scene.add(orbit); orbit.visible = false;

  setTimeout(() => onReady && onReady(), 0);

  const SPARK = new THREE.Vector3(-0.42 * R, 0.9 * R, 0.3);
  const ORB = { rx: 2.75, rz: 1.75, y: -0.98, tilt: 0.72 } /* sqrt(tilt^2 + rz^2) clears the globe plus a tile */, ON = 7; // seven tiles ride the orbit
  let mob = false;
  return {
    group, R,
    away: { p: [0, -7.5, 0], s: 1, r: [0.3, 0, -0.2] },
    sparkS: 1.25,
    pose: (mobile) => (mob = mobile, { p: [0, ORB.y, 0], s: 1, r: [0.32, 0, -0.22], ms: mobile ? 0.78 : 1 }),
    tileAt(i, n, t, mobile) {
      if (i >= ON) return { p: [0, ORB.y, -3], s: 0.001 }; // the rest wait behind the globe
      const a = i / ON * Math.PI * 2 + 0.35 + t * 0.12;
      const rx = mobile ? 4.2 : ORB.rx;
      return { p: [Math.cos(a) * rx, ORB.y + Math.sin(a) * ORB.tilt, Math.sin(a) * ORB.rz], s: 0.5, face: false };
    },
    update(t, dt, still) {
      if (fading) { fade = Math.min(1, fade + dt / 0.8); U.uReady.value = fade * fade * (3 - 2 * fade); fading = fade < 1; }
      if (!still) { spin.rotation.y += dt * 0.045; U.uCloudU.value = (U.uCloudU.value + dt * 0.0016) % 1; }
      /* orbit ring follows the globe in the hero */
      orbit.visible = false; /* no ring lines */
      orbit.position.copy(group.position);
      const rx = mob ? 4.2 * 0.34 : ORB.rx, ty = mob ? ORB.tilt * 0.6 : ORB.tilt;
      orbit.scale.set(rx, Math.hypot(ty, ORB.rz), 1);
      orbit.rotation.set(Math.atan2(ORB.rz, ty), 0, 0);
    },
    tip(v) { return group.localToWorld(v.copy(SPARK)); }
  };
}
