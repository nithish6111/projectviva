/* ProjectViva landing: product stage fit + tilt-to-flat on scroll, calm viva card crossfade. GSAP / ScrollTrigger are optional: if the CDN fails,
   the page still renders fully (everything visible, no motion). */
(function () {
  'use strict';
  var PV = window.PV || {}, RM = !!PV.reducedMotion;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  /* ---- Nav: solid background once scrolled ---- */
  var nav = $('#l-nav');
  function onScroll() { nav.classList.toggle('is-scrolled', window.scrollY > 12); }
  window.addEventListener('scroll', onScroll, { passive: true }); onScroll();

  /* ---- Product stage: scale the 1120px design to the available width (no overflow) ---- */
  var fit = $('#stage-fit');
  function fitStage() { if (fit) fit.style.setProperty('--s', Math.min(1, fit.clientWidth / 1120).toFixed(4)); }
  fitStage(); window.addEventListener('resize', fitStage);

  /* ---- Heat colours in the mockup + mini heat (app.js paints [data-heat]; re-run for safety) ---- */
  if (PV.paintHeat) PV.paintHeat();

  /* ---- Floating viva card: a calm crossfade between three example questions ---- */
  (function vivaPreview() {
    var inner = $('#float-in'), segs = $('#fc-segs'); if (RM || !inner || !segs) return;
    var ex = [
      { f: 'auth/views.py · login()', s: 'Authentication', q: 'Why do you hash the password before saving it? What happens if the database leaks?',
        a: "Plain text password store pannina, DB leak aana everyone's account open aagum. So bcrypt hash with salt.", sc: 4, l: 'Good reasoning', c: '#15803D' },
      { f: 'app/models.py · Order', s: 'Databases', q: 'Why is total_price stored on Order instead of being calculated?',
        a: 'It keeps the price the customer paid, so old orders do not change when the product is updated.', sc: 5, l: 'Excellent', c: '#15803D' },
      { f: 'app/routes/cart.py · add()', s: 'APIs', q: 'What happens if the client sends quantity = -3 to this route?',
        a: 'It will add to the cart I think.', sc: 2, l: 'Follow-up asked', c: '#C8102E' }
    ], i = 0, timer;
    function show(e) {
      $('#fc-file').textContent = e.f; $('#fc-skill').textContent = e.s; $('#fc-q').textContent = e.q; $('#fc-a').textContent = e.a;
      $('#fc-n').innerHTML = e.sc + '<small>/5</small>'; $('#fc-l').textContent = e.l; $('#fc-l').style.color = e.c;
      segs.style.setProperty('--c', e.sc >= 4 ? '#16A34A' : e.sc === 3 ? '#E8930C' : '#E11D2E');
      $$('i', segs).forEach(function (s, k) { s.classList.toggle('on', k < e.sc); });
    }
    function next() {
      inner.classList.add('is-out');
      setTimeout(function () { i = (i + 1) % ex.length; show(ex[i]); inner.classList.remove('is-out'); }, 700);
    }
    function start() { if (!timer) timer = setInterval(next, 7000); }
    function stop() { clearInterval(timer); timer = null; }
    if ('IntersectionObserver' in window) new IntersectionObserver(function (e) { e[0].isIntersecting ? start() : stop(); }).observe(inner);
    else start();
  })();

  /* ---- Hero entrance: opacity + small rise, once ---- */
  if (!RM) {
    $$('[data-hero]').forEach(function (el, k) { el.style.setProperty('--hd', (k * 90) + 'ms'); });
    var st = $('#stage'); if (st) st.style.setProperty('--hd', '420ms');
    document.body.classList.add('js-hero');
    requestAnimationFrame(function () { requestAnimationFrame(function () { document.body.classList.add('lp-in'); }); });
  }

  /* ---- Dashboard tilt-to-flat on scroll (GSAP optional) ---- */
  if (RM || !window.gsap || !window.ScrollTrigger) return;
  gsap.registerPlugin(ScrollTrigger);
  gsap.fromTo('#stage-tilt', { rotateX: 12, scale: .96 }, { rotateX: 0, scale: 1, ease: 'none',
    scrollTrigger: { trigger: '#stage', start: 'top 92%', end: 'top 20%', scrub: 1 } });
  gsap.to('#float-card', { y: -24, ease: 'none', scrollTrigger: { trigger: '#stage', start: 'top 70%', end: 'bottom top', scrub: 1 } });
  if ($('.float-pill')) gsap.to('.float-pill', { y: -40, ease: 'none', scrollTrigger: { trigger: '#stage', start: 'top 70%', end: 'bottom top', scrub: 1 } });
})();
