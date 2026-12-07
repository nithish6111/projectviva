/* ProjectViva · Concept D · scroll chapters (no libraries).
   Writes window.PVD = { sec, idx, local, page } for scene.js to follow. */
(function () {
  'use strict';
  var root = document.documentElement;
  var isStatic = root.classList.contains('static');
  var S = window.PVD = { sec: 'top', idx: 0, local: 0, page: 0, isStatic: isStatic };

  var nav = document.getElementById('nav');
  var bar = document.getElementById('navBar');
  var links = [].slice.call(document.querySelectorAll('.nav-links a'));
  var secs = [].slice.call(document.querySelectorAll('[data-sec]')).filter(function (el) { return el.tagName !== 'A'; });

  /* pinned sections: length comes from data-n */
  var pinned = [].slice.call(document.querySelectorAll('.chapters, .trainers, .steps')).map(function (el) {
    var n = +el.getAttribute('data-n') || 1;
    el.style.setProperty('--n', n);
    return {
      el: el, n: n, last: -1,
      items: el.querySelectorAll('.cp, .cd, .st'),
      marks: el.querySelectorAll('.seg li, .nums li, .tabs button'),
      cur: el.querySelector('.cur')
    };
  });

  function setActive(p, i) {
    if (p.last === i) return;
    p.last = i;
    [].forEach.call(p.items, function (el, k) { el.classList.toggle('on', k === i); });
    [].forEach.call(p.marks, function (el, k) {
      el.classList.toggle('on', k === i);
      el.classList.toggle('done', k < i);
      if (el.tagName === 'BUTTON') el.setAttribute('aria-selected', k === i ? 'true' : 'false');
    });
    if (p.cur) p.cur.textContent = (i + 1 < 10 ? '0' : '') + (i + 1);
  }
  pinned.forEach(function (p) { setActive(p, 0); });

  /* tabs jump to their slice of the pinned section */
  document.querySelectorAll('.tabs button').forEach(function (b) {
    b.addEventListener('click', function () {
      var p = pinned.filter(function (x) { return x.el.contains(b); })[0];
      var i = +b.getAttribute('data-i');
      if (isStatic || !p) return;
      var top = p.el.getBoundingClientRect().top + window.scrollY;
      var span = p.el.offsetHeight - window.innerHeight;
      window.scrollTo({ top: top + span * ((i + 0.5) / p.n), behavior: 'smooth' });
    });
  });

  /* two ways in: student / trainer */
  var rows = document.querySelectorAll('.row'), dts = document.querySelectorAll('.dt');
  function pick(w) {
    rows.forEach(function (r, k) { r.setAttribute('aria-selected', k === w ? 'true' : 'false'); });
    dts.forEach(function (d, k) { d.classList.toggle('on', k === w); });
    S.way = w;
  }
  rows.forEach(function (r) { r.addEventListener('click', function () { pick(+r.getAttribute('data-w')); }); });
  pick(0);

  var ticking = false;
  function update() {
    ticking = false;
    var y = window.scrollY, vh = window.innerHeight;
    var max = Math.max(1, document.documentElement.scrollHeight - vh);
    S.page = y / max;
    bar.style.transform = 'scaleX(' + S.page.toFixed(4) + ')';
    nav.classList.toggle('is-scrolled', y > 20);

    /* which section owns the middle of the screen */
    var mid = vh * 0.5, cur = secs[0];
    for (var i = 0; i < secs.length; i++) {
      var r = secs[i].getBoundingClientRect();
      if (r.top <= mid) cur = secs[i];
    }
    var r0 = cur.getBoundingClientRect();
    S.sec = cur.getAttribute('data-sec');
    S.local = Math.min(1, Math.max(0, -r0.top / Math.max(1, r0.height - vh)));
    S.heroP = Math.min(1, Math.max(0, y / vh));
    links.forEach(function (a) { a.classList.toggle('on', a.getAttribute('data-sec') === S.sec); });

    S.idx = 0;
    if (isStatic) return;
    pinned.forEach(function (p) {
      var r = p.el.getBoundingClientRect();
      var t = Math.min(0.9999, Math.max(0, -r.top / Math.max(1, r.height - vh)));
      var f = t * p.n, k = Math.floor(f);
      setActive(p, k);
      var seg = p.el.querySelectorAll('.seg li')[k];
      if (seg) seg.style.setProperty('--p', ((f - k) * 100).toFixed(1) + '%');
      if (p.el.getAttribute('data-sec') === S.sec) S.idx = k;
    });
  }
  function onScroll() { if (!ticking) { ticking = true; requestAnimationFrame(update); } }
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll);
  update();
})();
/* phone menu */
(function () {
  const nav = document.getElementById('nav'), b = document.getElementById('burger');
  if (!nav || !b) return;
  const set = (o) => { nav.classList.toggle('open', o); b.setAttribute('aria-expanded', String(o)); };
  b.addEventListener('click', () => set(!nav.classList.contains('open')));
  nav.querySelectorAll('.nav-links a').forEach((a) => a.addEventListener('click', () => set(false)));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') set(false); });
})();
