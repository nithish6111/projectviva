/* ProjectViva · Concept A · scroll storytelling (GSAP ScrollTrigger) */
(function () {
  'use strict';
  var root = document.documentElement;
  var isStatic = root.classList.contains('static');
  window.PV = window.PV || { heroP: 0 };

  /* ---- product screens: neutral placeholders, never invented values ---- */
  var short = ['Auth', 'DB', 'APIs', 'Git', 'Deploy', 'Sec', 'Front', 'Struct'];
  var full = ['Authentication', 'Databases', 'APIs', 'Git', 'Deployment'];
  var grid = document.getElementById('heatGrid');
  if (grid) {
    var html = '<span></span>';
    short.forEach(function (s) { html += '<span class="hc">' + s + '</span>'; });
    for (var r = 0; r < 6; r++) {
      html += '<span class="nm" style="width:' + (60 + (r * 17) % 35) + '%"></span>';
      for (var c = 0; c < 8; c++) html += '<span class="cell">–</span>';
    }
    grid.innerHTML = html;
  }
  document.querySelectorAll('.r-list').forEach(function (ul) {
    ul.innerHTML = full.map(function (a) {
      return '<li><span>' + a + '</span><span class="v">–</span><span class="bar"></span></li>';
    }).join('');
  });

  /* ---- nav hairline ---- */
  var nav = document.getElementById('nav');
  var onScroll = function () { nav.classList.toggle('is-scrolled', window.scrollY > 20); };
  window.addEventListener('scroll', onScroll, { passive: true }); onScroll();

  if (isStatic) { window.PV.heroP = 0; return; }

  window.addEventListener('DOMContentLoaded', function () {
    if (!window.gsap || !window.ScrollTrigger) { root.classList.add('static'); return; }
    gsap.registerPlugin(ScrollTrigger);
    var mm = gsap.matchMedia();

    /* hero: pinned while the glyphs assemble, copy lifts away at the end */
    gsap.timeline({
      scrollTrigger: { trigger: '#hero', start: 'top top', end: '+=70%', pin: true, scrub: true,
        onUpdate: function (st) { window.PV.heroP = st.progress; } }
    })
      .to('.hero-copy', { y: -60, opacity: 0, ease: 'power1.in', duration: .4 }, .6)
      .to('.scroll-cue', { opacity: 0, duration: .1 }, 0);

    /* statements: one at a time, full screen */
    var sts = gsap.utils.toArray('.st');
    var stl = gsap.timeline({
      scrollTrigger: { trigger: '#statements', start: 'top top', end: '+=' + (sts.length * 70) + '%', pin: true, scrub: .6 }
    });
    var bars = gsap.utils.toArray('.st-track i');
    sts.forEach(function (el, i) {
      var at = i * 1.6;
      if (i === 0) gsap.fromTo(el, { opacity: 0, y: 90, scale: .94 }, { opacity: 1, y: 0, scale: 1, ease: 'power2.out',
        scrollTrigger: { trigger: '#statements', start: 'top 85%', end: 'top 15%', scrub: .6 } });
      else stl.fromTo(el, { opacity: 0, y: 70, scale: .94 }, { opacity: 1, y: 0, scale: 1, duration: .8, ease: 'power2.out' }, at);
      stl
         .to(bars[i], { '--f': 1, duration: 1.4, ease: 'none' }, at);
      if (i < sts.length - 1) stl.fromTo(el, { opacity: 1, y: 0, scale: 1 }, { opacity: 0, y: -70, scale: 1.04, duration: .45, ease: 'power2.in', immediateRender: false }, at + 1.05);
    });
    stl.to({}, { duration: .4 });

    /* product stages: screens rise and rotate into place */
    mm.add('(min-width: 901px)', function () {
      gsap.utils.toArray('.stage').forEach(function (sec) {
        var win = sec.querySelector('.win'), copy = sec.querySelector('.stage-copy');
        var right = sec.classList.contains('stage-r');
        gsap.timeline({ scrollTrigger: { trigger: sec, start: 'top top', end: '+=90%', pin: true, scrub: .6 } })
          .fromTo(win, { rotateX: 58, rotateY: right ? 22 : -22, y: 260, z: -320, opacity: .15 },
            { rotateX: 0, rotateY: 0, y: 0, z: 0, opacity: 1, ease: 'power3.out', duration: 1 }, 0)
          .fromTo(copy.children, { opacity: 0, y: 40 }, { opacity: 1, y: 0, stagger: .08, duration: .5, ease: 'power2.out' }, .15)
          .to({}, { duration: .35 });
      });
      gsap.timeline({ scrollTrigger: { trigger: '#proof', start: 'top top', end: '+=90%', pin: true, scrub: .6 } })
        .fromTo('.proof-copy > *', { opacity: 0, y: 40 }, { opacity: 1, y: 0, stagger: .08, duration: .4 }, 0)
        .fromTo('.r1', { xPercent: -40, rotateY: 48, z: -200, opacity: 0 }, { xPercent: 0, rotateY: 0, z: 0, opacity: 1, duration: 1, ease: 'power3.out' }, .1)
        .fromTo('.r2', { xPercent: 40, rotateY: -48, z: -200, opacity: 0 }, { xPercent: 0, rotateY: 0, z: 0, opacity: 1, duration: 1, ease: 'power3.out' }, .1)
        .fromTo('.proof-note', { opacity: 0 }, { opacity: 1, duration: .3 })
        .to({}, { duration: .3 });
    });
    mm.add('(max-width: 900px)', function () {
      gsap.utils.toArray('.stage .win, .win-round').forEach(function (win) {
        gsap.fromTo(win, { rotateX: 40, y: 120, opacity: .2 }, { rotateX: 0, y: 0, opacity: 1, ease: 'power2.out',
          scrollTrigger: { trigger: win, start: 'top bottom', end: 'top 45%', scrub: .5 } });
      });
    });

    /* how + final: quiet rise */
    gsap.utils.toArray('.steps li, .trust li, .final h2, .final .sub, .final .ctas').forEach(function (el) {
      gsap.from(el, { opacity: 0, y: 40, duration: 1, ease: 'power3.out', scrollTrigger: { trigger: el, start: 'top 88%' } });
    });
    gsap.fromTo('.final-glow', { scale: .7, opacity: .3 }, { scale: 1, opacity: 1, ease: 'none',
      scrollTrigger: { trigger: '.final', start: 'top bottom', end: 'bottom bottom', scrub: true } });

    window.addEventListener('load', function () { ScrollTrigger.refresh(); });
  });
})();
