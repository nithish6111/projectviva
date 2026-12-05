/* ProjectViva landing: nav, pinned hero + statements (GSAP ScrollTrigger), product tabs, reveals, tile spotlight.
   The 3D hero lives in landing-scene.js and reads window.PVL.heroP for its scroll progress.
   Without GSAP, or with reduced motion, the page falls back to a static layout with everything visible. */
(function () {
  'use strict';
  var root = document.documentElement;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var PVL = window.PVL = window.PVL || { heroP: 0 };
  function isStatic() { return root.classList.contains('lp-static'); }
  function goStatic() { root.classList.remove('lp-anim'); root.classList.add('lp-static'); }

  /* ---- nav: solid once scrolled ---- */
  var nav = $('#lp-nav');
  function onScroll() { nav.classList.toggle('is-solid', window.scrollY > 24); }
  window.addEventListener('scroll', onScroll, { passive: true }); onScroll();

  /* ---- tabs: click, arrow keys, auto-advance with a red progress line ---- */
  function tabs() {
    var list = $$('.lp-tab'), wrap = $('#lp-screens'); if (!list.length) return;
    var cur = 0, DUR = 6000, start = performance.now(), paused = false, auto = !isStatic(), inView = false;
    function show(i, focus) {
      list.forEach(function (t, k) {
        var on = k === i, p = $('#lp-p-' + k);
        t.classList.toggle('is-on', on); t.setAttribute('aria-selected', on ? 'true' : 'false'); t.tabIndex = on ? 0 : -1;
        t.style.setProperty('--p', on && !auto ? 1 : 0);
        p.hidden = !on;
        if (on && !isStatic()) { p.classList.remove('enter'); void p.offsetWidth; p.classList.add('enter'); }
      });
      cur = i; start = performance.now(); if (focus) list[i].focus();
    }
    function stopAuto() { auto = false; list[cur].style.setProperty('--p', 1); }
    list.forEach(function (t, k) {
      t.addEventListener('click', function () { stopAuto(); show(k); });
      t.addEventListener('keydown', function (e) {
        var n = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
        if (n) { e.preventDefault(); stopAuto(); show((cur + n + list.length) % list.length, true); }
      });
    });
    show(0);
    if (!auto) return;
    [wrap, $('.lp-tabs')].forEach(function (el) {
      el.addEventListener('pointerenter', function () { paused = true; });
      el.addEventListener('pointerleave', function () { paused = false; });
    });
    var last = performance.now(), prog = 0;
    function step(now) {
      var dt = now - last; last = now;
      if (auto) {
        if (!paused && inView) prog += dt / DUR;
        list[cur].style.setProperty('--p', Math.min(1, prog).toFixed(4));
        if (prog >= 1) { prog = 0; show((cur + 1) % list.length); }
        requestAnimationFrame(step);
      }
    }
    new IntersectionObserver(function (es) { inView = es[0].isIntersecting; }, { threshold: .35 }).observe(wrap);
    requestAnimationFrame(step);
  }

  /* ---- reveals + bento spotlight ---- */
  function reveal() {
    var els = $$('.lp-rv');
    if (isStatic() || !('IntersectionObserver' in window)) { els.forEach(function (e) { e.classList.add('in'); }); return; }
    $$('.lp-bento .lp-tile').forEach(function (t, i) { t.style.setProperty('--d', (i % 3) * 90 + 'ms'); });
    $$('.lp-steps li, .lp-trust li').forEach(function (t, i) { t.style.setProperty('--d', (i % 3) * 110 + 'ms'); });
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } });
    }, { rootMargin: '0px 0px -8% 0px', threshold: .12 });
    els.forEach(function (e) { io.observe(e); });
  }
  function spot() {
    if (isStatic()) return;
    $$('.lp-tile').forEach(function (t) {
      t.addEventListener('pointermove', function (e) {
        var r = t.getBoundingClientRect();
        t.style.setProperty('--mx', (e.clientX - r.left) + 'px'); t.style.setProperty('--my', (e.clientY - r.top) + 'px');
      });
    });
  }

  /* ---- scroll story: hero pin (glyphs lock into a shell), then statements one at a time ---- */
  function story() {
    if (isStatic()) return;
    if (!window.gsap || !window.ScrollTrigger) { goStatic(); $$('.lp-rv').forEach(function (e) { e.classList.add('in'); }); return; }
    gsap.registerPlugin(ScrollTrigger);
    gsap.timeline({ scrollTrigger: { trigger: '#hero', start: 'top top', end: '+=70%', pin: true, scrub: true,
      onUpdate: function (st) { PVL.heroP = st.progress; } } })
      .to('.lp-hero-copy', { y: -60, opacity: 0, ease: 'power1.in', duration: .4 }, .6)
      .to('.lp-cue', { opacity: 0, duration: .1 }, 0);

    var sts = $$('.lp-st'), bars = $$('.lp-st-track i');
    var tl = gsap.timeline({ scrollTrigger: { trigger: '#statements', start: 'top top', end: '+=' + (sts.length * 70) + '%', pin: true, scrub: .6 } });
    sts.forEach(function (el, i) {
      var at = i * 1.6;
      /* the first statement enters on its inner span, so its exit (on the <p>) never fights the entrance tween */
      if (i === 0) { gsap.set(el, { opacity: 1 }); gsap.fromTo(el.firstElementChild, { opacity: 0, y: 90, scale: .94 }, { opacity: 1, y: 0, scale: 1, ease: 'power2.out',
        scrollTrigger: { trigger: '#statements', start: 'top 85%', end: 'top 15%', scrub: .6 } }); }
      else tl.fromTo(el, { opacity: 0, y: 70, scale: .94 }, { opacity: 1, y: 0, scale: 1, duration: .8, ease: 'power2.out' }, at);
      tl.to(bars[i], { '--f': 1, duration: 1.4, ease: 'none' }, at);
      if (i < sts.length - 1) tl.fromTo(el, { opacity: 1, y: 0, scale: 1 }, { opacity: 0, y: -70, scale: 1.04, duration: .45, ease: 'power2.in', immediateRender: false }, at + 1.05);
    });
    tl.to({}, { duration: .4 });
    /* final CTA light rises as it comes in */
    gsap.fromTo('.lp-cta-bg', { opacity: .35, scale: 1.08 }, { opacity: 1, scale: 1, ease: 'none',
      scrollTrigger: { trigger: '.lp-cta', start: 'top bottom', end: 'center center', scrub: true } });
    window.addEventListener('load', function () { ScrollTrigger.refresh(); });
  }

  tabs(); reveal(); spot();
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', story); else story();
})();
