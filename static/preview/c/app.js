/* ProjectViva · Concept C · mesh gradient, 3D stage, tabs, reveals. No dependencies. */
(function () {
  'use strict';
  var RM = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  /* ---------- WebGL mesh gradient (deep red, crimson, black) ---------- */
  function mesh() {
    var cv = $('#mesh'); if (!cv) return;
    var gl = cv.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'low-power', preserveDrawingBuffer: true });
    if (!gl) { cv.style.display = 'none'; return; }
    var vs = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
    var fs = [
      'precision mediump float;uniform vec2 R;uniform float T;uniform vec2 M;',
      'vec3 hash(vec3 p){p=vec3(dot(p,vec3(127.1,311.7,74.7)),dot(p,vec3(269.5,183.3,246.1)),dot(p,vec3(113.5,271.9,124.6)));return -1.+2.*fract(sin(p)*43758.5453);}',
      'float noise(vec3 p){vec3 i=floor(p),f=fract(p),u=f*f*(3.-2.*f);',
      'return mix(mix(mix(dot(hash(i),f),dot(hash(i+vec3(1,0,0)),f-vec3(1,0,0)),u.x),mix(dot(hash(i+vec3(0,1,0)),f-vec3(0,1,0)),dot(hash(i+vec3(1,1,0)),f-vec3(1,1,0)),u.x),u.y),',
      'mix(mix(dot(hash(i+vec3(0,0,1)),f-vec3(0,0,1)),dot(hash(i+vec3(1,0,1)),f-vec3(1,0,1)),u.x),mix(dot(hash(i+vec3(0,1,1)),f-vec3(0,1,1)),dot(hash(i+vec3(1,1,1)),f-vec3(1,1,1)),u.x),u.y),u.z);}',
      'void main(){vec2 uv=gl_FragCoord.xy/R;vec2 p=uv;p.x*=R.x/R.y;float t=T*.045;',
      'vec2 q=vec2(noise(vec3(p*1.1,t)),noise(vec3(p*1.1+5.2,t)));',
      'vec2 r=vec2(noise(vec3(p*1.3+2.*q+vec2(1.7,9.2)+M*.25,t*1.3)),noise(vec3(p*1.3+2.*q+vec2(8.3,2.8),t*1.3)));',
      'float n=noise(vec3(p*1.2+2.4*r,t*.8))*.5+.5;',
      'vec3 black=vec3(.027,.027,.039),wine=vec3(.23,.016,.047),crim=vec3(.56,.04,.11),red=vec3(.827,.09,.169),hot=vec3(1.,.32,.28);',
      'vec3 c=mix(black,wine,smoothstep(.28,.52,n));c=mix(c,crim,smoothstep(.5,.68,n));c=mix(c,red,smoothstep(.64,.82,n));c=mix(c,hot,smoothstep(.86,.99,n)*.5);',
      'float v=smoothstep(1.1,.15,length((uv-vec2(.72,.6))*vec2(1.,1.2)));c*=.25+.85*v;',
      'c=mix(c,black,smoothstep(.55,1.,1.-uv.y)*.85);',
      'gl_FragColor=vec4(c,1.);}'
    ].join('\n');
    function sh(t, s) { var o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); return gl.getShaderParameter(o, gl.COMPILE_STATUS) ? o : null; }
    var a = sh(gl.VERTEX_SHADER, vs), b = sh(gl.FRAGMENT_SHADER, fs);
    if (!a || !b) { cv.style.display = 'none'; return; }
    var pr = gl.createProgram(); gl.attachShader(pr, a); gl.attachShader(pr, b); gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) { cv.style.display = 'none'; return; }
    gl.useProgram(pr);
    var buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    var loc = gl.getAttribLocation(pr, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    var uR = gl.getUniformLocation(pr, 'R'), uT = gl.getUniformLocation(pr, 'T'), uM = gl.getUniformLocation(pr, 'M');
    var m = [0, 0], tm = [0, 0], visible = true, raf = 0, t0 = performance.now(), last = 0;
    function size() {
      var s = 0.5; /* soft gradient: half resolution is invisible and cheap */
      cv.width = Math.max(2, Math.round(cv.clientWidth * s)); cv.height = Math.max(2, Math.round(cv.clientHeight * s));
      gl.viewport(0, 0, cv.width, cv.height); gl.uniform2f(uR, cv.width, cv.height);
    }
    function draw(now) {
      m[0] += (tm[0] - m[0]) * .04; m[1] += (tm[1] - m[1]) * .04;
      gl.uniform1f(uT, RM ? 12 : 12 + (now - t0) / 1000); gl.uniform2f(uM, m[0], m[1]);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    function loop(now) { raf = 0; if (!visible) return; if (now - last > 30) { draw(now); last = now; } raf = requestAnimationFrame(loop); }
    size(); draw(performance.now());
    window.addEventListener('resize', function () { size(); draw(performance.now()); });
    if (RM) return;
    window.addEventListener('pointermove', function (e) { tm[0] = e.clientX / innerWidth - .5; tm[1] = .5 - e.clientY / innerHeight; }, { passive: true });
    new IntersectionObserver(function (es) { visible = es[0].isIntersecting && !document.hidden; if (visible && !raf) raf = requestAnimationFrame(loop); }).observe(cv);
    document.addEventListener('visibilitychange', function () { visible = !document.hidden; if (visible && !raf) raf = requestAnimationFrame(loop); });
    raf = requestAnimationFrame(loop);
  }

  /* ---------- 3D stage: fit, pointer tilt, scroll spread ---------- */
  function stage() {
    var hero = $('#hero'), st = $('#stage'), stack = $('#stack'); if (!st) return;
    function fit() {
      var w = document.documentElement.clientWidth;
      var s = w >= 1100 ? Math.min(.86, w / 1680) : Math.max(0.5, (w + 220) / 1460);
      st.style.setProperty('--s', s.toFixed(3));
    }
    fit(); window.addEventListener('resize', fit);
    if (!RM) hero.classList.add('go');
    if (RM) return;
    var tx = 0, ty = 0, cx = 0, cy = 0, sp = 0, csp = 0, ticking = false;
    window.addEventListener('pointermove', function (e) {
      tx = (e.clientX / innerWidth - .5); ty = (e.clientY / innerHeight - .5); kick();
    }, { passive: true });
    window.addEventListener('scroll', function () {
      var r = hero.getBoundingClientRect(); sp = Math.min(1, Math.max(0, -r.top / (r.height * .6))); kick();
    }, { passive: true });
    function kick() { if (!ticking) { ticking = true; requestAnimationFrame(tick); } }
    function tick() {
      cx += (tx - cx) * .08; cy += (ty - cy) * .08; csp += (sp - csp) * .12;
      stack.style.setProperty('--ry', (cx * 6).toFixed(2) + 'deg');
      stack.style.setProperty('--rx', (cy * -5 - csp * 14).toFixed(2) + 'deg');
      stack.style.setProperty('--rz', (cx * 2 + csp * 6).toFixed(2) + 'deg');
      $$('.layer', stack).forEach(function (l) { l.style.setProperty('--sp', (csp * 1.1).toFixed(3)); });
      ticking = false;
      if (Math.abs(tx - cx) > .001 || Math.abs(ty - cy) > .001 || Math.abs(sp - csp) > .001) kick();
    }
  }

  /* ---------- sample heatmaps (layout only: no scores shown) ---------- */
  function heat() {
    var areas = ['Auth', 'DB', 'Deploy', 'Struct', 'Front', 'Sec'];
    var STOPS = [[20, [218, 48, 64]], [50, [240, 142, 62]], [62, [244, 190, 84]], [73, [146, 196, 104]], [85, [36, 158, 98]]];
    function rgb(v) {
      if (v <= STOPS[0][0]) return STOPS[0][1];
      for (var i = 1; i < STOPS.length; i++) if (v <= STOPS[i][0]) {
        var a = STOPS[i - 1], b = STOPS[i], t = (v - a[0]) / (b[0] - a[0]);
        return [0, 1, 2].map(function (k) { return Math.round(a[1][k] + (b[1][k] - a[1][k]) * t); });
      }
      return STOPS[STOPS.length - 1][1];
    }
    $$('[data-heat-rows]').forEach(function (el) {
      var rows = +el.dataset.heatRows, seed = +el.dataset.heatSeed || 1, h = '<span></span>';
      function rnd() { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; }
      areas.forEach(function (a) { h += '<span class="h">' + a + '</span>'; });
      for (var r = 0; r < rows; r++) {
        h += '<span class="n">Student ' + (r < 9 ? '0' : '') + (r + 1) + '</span>';
        for (var c = 0; c < areas.length; c++) {
          var bias = [ -18, 4, -26, 10, 14, -10 ][c];
          var v = Math.max(10, Math.min(95, 55 + bias + (rnd() - .5) * 60));
          h += '<span class="c" style="background:rgb(' + rgb(v).join(',') + ')"></span>';
        }
      }
      el.innerHTML = h;
    });
  }

  /* ---------- tabs: click, arrows, auto-advance with progress ---------- */
  function tabs() {
    var list = $$('.tab'); if (!list.length) return;
    var cur = 0, DUR = 6000, start = 0, paused = false, raf = 0, wrap = $('#screens');
    function show(i, focus) {
      list.forEach(function (t, k) {
        var on = k === i, p = $('#p-' + k);
        t.classList.toggle('is-on', on); t.setAttribute('aria-selected', on); t.tabIndex = on ? 0 : -1;
        t.style.setProperty('--p', on ? (RM ? 1 : 0) : 0);
        p.hidden = !on; if (on) { p.classList.remove('enter'); void p.offsetWidth; if (!RM) p.classList.add('enter'); }
      });
      cur = i; start = performance.now(); if (focus) list[i].focus();
    }
    list.forEach(function (t, k) {
      t.addEventListener('click', function () { show(k); stopAuto(); });
      t.addEventListener('keydown', function (e) {
        var n = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
        if (n) { e.preventDefault(); show((cur + n + list.length) % list.length, true); stopAuto(); }
      });
    });
    show(0);
    if (RM) return;
    var auto = true, inView = false;
    function stopAuto() { auto = false; list[cur].style.setProperty('--p', 1); }
    [wrap, $('.tabs')].forEach(function (el) {
      el.addEventListener('pointerenter', function () { paused = true; });
      el.addEventListener('pointerleave', function () { paused = false; start = performance.now() - (+list[cur].style.getPropertyValue('--p') || 0) * DUR; });
    });
    function step(now) {
      raf = requestAnimationFrame(step);
      if (!auto || paused || !inView) { if (!inView) start = now - (+list[cur].style.getPropertyValue('--p') || 0) * DUR; return; }
      var p = Math.min(1, (now - start) / DUR); list[cur].style.setProperty('--p', p.toFixed(4));
      if (p >= 1) show((cur + 1) % list.length);
    }
    new IntersectionObserver(function (es) { inView = es[0].isIntersecting; }, { threshold: .35 }).observe(wrap);
    raf = requestAnimationFrame(step);
  }

  /* ---------- reveals, nav, tile spotlight ---------- */
  function reveal() {
    var els = $$('.rv, .tile');
    if (RM || !('IntersectionObserver' in window)) { els.forEach(function (e) { e.classList.add('in'); }); return; }
    $$('.bento .tile').forEach(function (t, i) { t.style.setProperty('--d', (i % 3) * 90 + 'ms'); });
    $$('.steps li').forEach(function (t, i) { t.style.setProperty('--d', i * 110 + 'ms'); });
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } });
    }, { rootMargin: '0px 0px -8% 0px', threshold: .12 });
    els.forEach(function (e) { io.observe(e); });
  }
  function nav() {
    var n = $('#nav'); function f() { n.classList.toggle('is-solid', scrollY > 24); }
    f(); window.addEventListener('scroll', f, { passive: true });
  }
  function spot() {
    if (RM) return;
    $$('.tile').forEach(function (t) {
      t.addEventListener('pointermove', function (e) {
        var r = t.getBoundingClientRect();
        t.style.setProperty('--mx', (e.clientX - r.left) + 'px'); t.style.setProperty('--my', (e.clientY - r.top) + 'px');
      });
    });
  }
  /* full-page screenshots: show everything at once */
  window.PVC = { revealAll: function () { $$('.rv, .tile').forEach(function (e) { e.classList.add('in'); }); } };

  heat(); mesh(); stage(); tabs(); reveal(); nav(); spot();
})();
