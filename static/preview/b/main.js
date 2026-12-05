/* ProjectViva · Concept B · slow reveals. Content is fully visible without JS or with reduced motion. */
(function () {
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var nav = document.querySelector('.nav');
  var ticking = false;
  function onScroll() {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(function () { nav.classList.toggle('is-scrolled', window.scrollY > 8); ticking = false; });
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  var targets = document.querySelectorAll('.rv, .unveil, .hero-h');
  function revealAll() { targets.forEach(function (el) { el.classList.add('in'); }); }
  window.PVB = { revealAll: revealAll };
  if (reduce || !('IntersectionObserver' in window)) return;

  document.documentElement.classList.add('m');
  var io = new IntersectionObserver(function (entries) {
    entries.forEach(function (e) {
      if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
    });
  }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
  targets.forEach(function (el) { io.observe(el); });
  // Hero plays on load, after fonts so the line masks measure the serif.
  var hero = document.querySelector('.hero-h');
  (document.fonts ? document.fonts.ready : Promise.resolve()).then(function () {
    requestAnimationFrame(function () { hero.classList.add('in'); });
  });
})();
