/* ProjectViva product UI behaviour. Plain JS, no build step.
   Every effect is optional: pages work and read fine without it.
   prefers-reduced-motion turns animation off. Public helpers live on window.PV. */
(function () {
  'use strict';
  var RM = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var PV = window.PV = { reducedMotion: RM, $: $, $$: $$ };
  if (RM) document.documentElement.classList.add('no-anim');

  /* ---- Colour scale shared by heatmap, bars and charts: red -> amber -> green ---- */
  var STOPS = [[20, [218, 48, 64]], [50, [240, 142, 62]], [62, [244, 190, 84]], [73, [146, 196, 104]], [85, [36, 158, 98]]];
  PV.heatRGB = function (v) {
    if (v <= STOPS[0][0]) return STOPS[0][1];
    for (var i = 1; i < STOPS.length; i++) {
      if (v <= STOPS[i][0]) {
        var a = STOPS[i - 1], b = STOPS[i], t = (v - a[0]) / (b[0] - a[0]);
        return [0, 1, 2].map(function (k) { return Math.round(a[1][k] + (b[1][k] - a[1][k]) * t); });
      }
    }
    return STOPS[STOPS.length - 1][1];
  };
  PV.heat = function (v) {
    if (v === null || v === undefined || isNaN(v)) return null;
    var c = PV.heatRGB(+v); return 'rgb(' + c.join(',') + ')';
  };
  /* Text colour with the higher WCAG contrast on that background (always >= 4.5:1). */
  PV.heatText = function (v) {
    var c = PV.heatRGB(+v).map(function (x) { x /= 255; return x <= .03928 ? x / 12.92 : Math.pow((x + .055) / 1.055, 2.4); });
    var L = .2126 * c[0] + .7152 * c[1] + .0722 * c[2];
    return (1.05 / (L + .05)) >= ((L + .05) / .05) ? '#fff' : '#111114';
  };
  PV.band = function (v) { return v < 50 ? '#E11D2E' : v < 70 ? '#E8930C' : '#16A34A'; };

  /* ---- Chart.js house style ---- */
  if (window.Chart) {
    Chart.defaults.font.family = 'Geist, system-ui, sans-serif';
    Chart.defaults.font.size = 13;
    Chart.defaults.color = '#5E5E68';
    Chart.defaults.borderColor = 'rgba(16,16,24,.07)';
    var tt = Chart.defaults.plugins.tooltip;
    tt.backgroundColor = '#17171C'; tt.padding = 10; tt.cornerRadius = 8; tt.boxPadding = 4;
    tt.titleFont = { weight: '600', size: 13 }; tt.bodyFont = { size: 13 }; tt.footerFont = { weight: '600', size: 12 };
    if (RM) Chart.defaults.animation = false;
  }
  /* One chart theme for every trainer chart: Round 1 = neutral grey, Round 2 = brand red, 0-100% axis. */
  PV.C = { r1: '#D4D4DA', r1h: '#BDBDC5', r2: '#D3172B', r2h: '#B80F25', ink: '#3F3F46', grid: 'rgba(16,16,24,.06)' };
  PV.roundBars = function (el, labels, r1, r2, opts) {
    if (!el || !window.Chart) return null;
    if (el.parentNode && el.parentNode.classList) el.parentNode.classList.add('chart-ready');
    opts = opts || {}; var small = window.innerWidth < 640, unit = opts.unit || '%';
    /* Few categories on a wide chart: keep each Round 1 / Round 2 pair together instead of spreading the bars apart. */
    var cp = Math.min(.7, Math.max(.12, 96 * labels.length / ((el.parentNode && el.parentNode.clientWidth) || 800)));
    var ds = function (label, data, c, h) { return { label: label, data: data, backgroundColor: c, hoverBackgroundColor: h, borderRadius: 4, borderSkipped: false, categoryPercentage: cp, barPercentage: .86, maxBarThickness: 28 }; };
    return new Chart(el, {
      type: 'bar',
      data: { labels: labels, datasets: [ds('Round 1 · baseline', r1, PV.C.r1, PV.C.r1h), ds('Round 2 · after training', r2, PV.C.r2, PV.C.r2h)] },
      options: { maintainAspectRatio: false,
        animation: RM ? false : { duration: 700, easing: 'easeOutQuart', delay: function (c) { return c.type === 'data' ? c.dataIndex * 40 + c.datasetIndex * 120 : 0; } },
        interaction: { mode: 'index', intersect: false },
        scales: { y: { min: 0, max: 100, border: { display: false }, grid: { color: PV.C.grid }, ticks: { stepSize: 25, padding: 8, font: { size: 11 }, callback: function (v) { return v + '%'; } } },
          x: { grid: { display: false }, border: { color: 'rgba(16,16,24,.12)' }, ticks: { font: { size: small ? 10 : 12, weight: '550' }, color: PV.C.ink, autoSkip: false, maxRotation: small ? 60 : 0, minRotation: small ? 60 : 0 } } },
        plugins: { legend: { position: 'top', align: 'end', labels: { usePointStyle: true, pointStyle: 'rectRounded', boxWidth: 8, boxHeight: 8, padding: 16, font: { size: 12, weight: '550' }, color: PV.C.ink } },
          tooltip: { callbacks: { label: function (x) { return ' ' + x.dataset.label + ': ' + (x.raw === null ? 'no data' : x.raw + '%'); },
            footer: function (it) { if (it.length < 2 || it[0].raw === null || it[1].raw === null) return ''; var d = it[1].raw - it[0].raw; return 'Change: ' + (d >= 0 ? '+' : '') + d + (unit === 'pts' ? ' pts' : '%'); } } } } }
    });
  };

  /* Greeting by the viewer's local time: <h1 data-greet="Asha"> */
  $$('[data-greet]').forEach(function (el) {
    var h = new Date().getHours();
    el.textContent = (h < 12 ? 'Good morning, ' : h < 17 ? 'Good afternoon, ' : 'Good evening, ') + el.dataset.greet;
  });
  /* Native dialogs: <button data-open="#id">, <button data-close> inside the dialog; click on the backdrop closes. */
  $$('[data-open]').forEach(function (b) {
    b.addEventListener('click', function () { var d = $(b.dataset.open); if (d && d.showModal) { d.showModal(); var i = $('input:not([type=hidden])', d); if (i) i.focus(); } });
  });
  $$('dialog').forEach(function (d) {
    d.addEventListener('click', function (e) { if (e.target === d || e.target.closest('[data-close]')) d.close(); });
  });

  /* ---- Reveal on scroll: class="reveal" (optional style="--d:120ms") ---- */
  var reveals = $$('.reveal');
  if (RM || !('IntersectionObserver' in window)) reveals.forEach(function (e) { e.classList.add('is-in'); });
  else {
    var io = new IntersectionObserver(function (ents) {
      ents.forEach(function (en) { if (en.isIntersecting) { en.target.classList.add('is-in'); io.unobserve(en.target); } });
    }, { threshold: .08 });
    reveals.forEach(function (e) { io.observe(e); });
  }
  /* Finish every entrance animation at once (used for screenshots and printing). */
  PV.revealAll = function () {
    $$('.reveal').forEach(function (e) { e.classList.add('is-in'); });
    $$('[data-count]').forEach(function (e) { e.textContent = (e.dataset.prefix || '') + e.dataset.count + (e.dataset.suffix || ''); });
    if (window.ScrollTrigger) ScrollTrigger.getAll().forEach(function (t) { if (t.animation) t.animation.progress(1); });
  };
  window.addEventListener('beforeprint', PV.revealAll);

  /* ---- Count-up numbers: <span data-count="74" data-suffix="%"> ---- */
  PV.countUp = function (el) {
    var end = parseFloat(el.dataset.count), suf = el.dataset.suffix || '', pre = el.dataset.prefix || '';
    if (isNaN(end)) return;
    if (RM) { el.textContent = pre + end + suf; return; }
    var dur = parseInt(el.dataset.dur || '1200', 10), t0 = null;
    requestAnimationFrame(function step(t) {
      if (!t0) t0 = t;
      var p = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - p, 3);
      el.textContent = pre + Math.round(end * e) + suf;
      if (p < 1) requestAnimationFrame(step);
    });
  };
  var counters = $$('[data-count]');
  if ('IntersectionObserver' in window && !RM) {
    var co = new IntersectionObserver(function (ents) {
      ents.forEach(function (en) { if (en.isIntersecting) { PV.countUp(en.target); co.unobserve(en.target); } });
    }, { threshold: .3 });
    counters.forEach(function (c) { co.observe(c); });
  } else counters.forEach(PV.countUp);

  /* ---- Bars: <div class="bar"><i data-w="64" [data-color]></i></div> ---- */
  PV.paintBars = function (root) {
    $$('.bar > i[data-w]', root).forEach(function (b) {
      var v = parseFloat(b.dataset.w); b.style.width = (v > 0 ? Math.max(2, v) : 0) + '%'; b.style.background = b.dataset.color || PV.heat(v);
    });
  };
  requestAnimationFrame(function () { setTimeout(function () { PV.paintBars(); }, RM ? 0 : 120); });

  /* ---- Heat colour for any element with data-heat ---- */
  PV.paintHeat = function (root) {
    $$('[data-heat]', root).forEach(function (el) {
      var v = el.dataset.heat; if (v === '') return;
      v = parseFloat(v); el.style.background = PV.heat(v); el.style.color = PV.heatText(v);
    });
  };
  PV.paintHeat();

  /* ---- Score meters: <div class="segs" data-score="4"> with 5 <i> ---- */
  $$('.segs[data-score]').forEach(function (m) {
    var s = parseInt(m.dataset.score, 10), c = s >= 4 ? '#16A34A' : s === 3 ? '#E8930C' : '#E11D2E';
    $$('i', m).forEach(function (seg, i) { seg.style.setProperty('--i', i); seg.style.setProperty('--c', c); if (i < s) seg.classList.add('on'); });
    requestAnimationFrame(function () { m.classList.add('is-go'); });
  });

  /* ---- Ring: <div class="ring" data-ring="72"> containing svg .val (r=80) ---- */
  $$('[data-ring]').forEach(function (r) {
    var c = $('.val', r), len = 2 * Math.PI * 80, p = parseFloat(r.dataset.ring) || 0;
    c.style.strokeDasharray = len; c.style.strokeDashoffset = len;
    requestAnimationFrame(function () { setTimeout(function () { c.style.strokeDashoffset = len * (1 - p / 100); }, RM ? 0 : 200); });
  });

  /* ---- Sparklines: <svg data-spark="1,4,3" data-kind="line|bars"> ---- */
  PV.sparks = function (root) { $$('svg[data-spark]', root).forEach(function (svg) {
    if (svg.firstChild) return;   // already drawn (live mode clears the svg to redraw)
    var vals = svg.dataset.spark.split(',').filter(function (x) { return x !== ''; }).map(Number).filter(function (x) { return !isNaN(x); });
    if (!vals.length) return;
    var W = 120, H = 36, min = Math.min.apply(null, vals.concat(0)), max = Math.max.apply(null, vals.concat(1));
    var col = svg.dataset.color || '#E11D2E', ns = 'http://www.w3.org/2000/svg';
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H); svg.setAttribute('preserveAspectRatio', 'none');
    if (svg.dataset.kind === 'bars') {
      var bw = W / vals.length;
      vals.forEach(function (v, i) {
        var h = Math.max(2, (v - min) / (max - min || 1) * (H - 2)), r = document.createElementNS(ns, 'rect');
        r.setAttribute('x', i * bw + 2); r.setAttribute('width', bw - 4); r.setAttribute('y', H - h); r.setAttribute('height', h); r.setAttribute('rx', 2);
        r.setAttribute('fill', svg.dataset.colors ? svg.dataset.colors.split(',')[i] : col); svg.appendChild(r);
      });
      return;
    }
    var pts = vals.map(function (v, i) { return [i / (vals.length - 1 || 1) * W, H - 3 - (v - min) / (max - min || 1) * (H - 6)]; });
    var d = pts.map(function (p, i) { return (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1); }).join(' ');
    var area = document.createElementNS(ns, 'path'); area.setAttribute('d', d + ' L' + W + ' ' + H + ' L0 ' + H + ' Z'); area.setAttribute('fill', col); area.setAttribute('opacity', '.1');
    var line = document.createElementNS(ns, 'path'); line.setAttribute('d', d); line.setAttribute('fill', 'none'); line.setAttribute('stroke', col);
    line.setAttribute('stroke-width', '2'); line.setAttribute('vector-effect', 'non-scaling-stroke'); line.setAttribute('stroke-linejoin', 'round');
    svg.appendChild(area); svg.appendChild(line);
  }); };
  PV.sparks();

  /* ---- Typewriter: <h1 data-type="14">text</h1>. Space is reserved up front (no layout
     shift): the full text stays in place, invisible, while a visible copy types over it. ---- */
  $$('[data-type]').forEach(function (el) {
    if (RM) return;
    var full = el.textContent.trim(), i = 0, speed = parseInt(el.dataset.type, 10) || 14;
    el.setAttribute('aria-label', full); el.classList.add('typing');
    el.innerHTML = '<span class="type-ghost" aria-hidden="true"></span><span class="type-live caret" aria-hidden="true"></span>';
    el.firstChild.textContent = full;
    var live = el.lastChild;
    (function tick() {
      i += full.charCodeAt(i) === 32 ? 2 : 1;
      live.textContent = full.slice(0, i);
      if (i < full.length) setTimeout(tick, speed);
      else setTimeout(function () { live.classList.remove('caret'); }, 600);
    })();
  });

  /* ---- Toasts: PV.toast('Saved' [, 'error']) ; flash messages arrive as .toast-seed ---- */
  PV.toast = function (msg, kind) {
    var box = $('#toasts'); if (!box) return;
    var t = document.createElement('div'); t.className = 'toast' + (kind === 'error' ? ' is-error' : ''); t.setAttribute('role', kind === 'error' ? 'alert' : 'status');
    t.innerHTML = '<svg class="ic" aria-hidden="true"><use href="#i-' + (kind === 'error' ? 'alert' : 'check') + '"></use></svg><span></span>';
    t.lastChild.textContent = msg; box.appendChild(t);
    setTimeout(function () { t.classList.add('is-out'); setTimeout(function () { t.remove(); }, 320); }, 4200);
  };
  $$('.toast-seed').forEach(function (s) { PV.toast(s.dataset.toast); });

  /* ---- Segmented controls with a sliding thumb: <nav class="seg" data-thumb> ---- */
  PV.segThumb = function (seg, instant) {
    var on = $('.is-on', seg); if (!on) return;
    var th = $('.seg-thumb', seg);
    if (!th) { th = document.createElement('span'); th.className = 'seg-thumb'; th.setAttribute('aria-hidden', 'true'); seg.insertBefore(th, seg.firstChild); seg.classList.add('has-thumb'); }
    if (instant) th.style.transition = 'none';
    th.style.width = on.offsetWidth + 'px'; th.style.transform = 'translateX(' + (on.offsetLeft - 3 + 3) + 'px)';
    th.style.left = '0';
    if (instant) { void th.offsetWidth; th.style.transition = ''; }
  };
  $$('[data-thumb]').forEach(function (seg) {
    PV.segThumb(seg, true);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { PV.segThumb(seg, true); });
    window.addEventListener('resize', function () { PV.segThumb(seg, true); });
  });

  /* ---- Full-screen loader for forms with data-loading ---- */
  var ICON = function (n, c) { return '<svg class="ic ' + (c || '') + '" aria-hidden="true"><use href="#i-' + n + '"></use></svg>'; };
  $$('form[data-loading]').forEach(function (f) {
    f.addEventListener('submit', function (ev) {
      if (!f.checkValidity()) return;
      if (f.dataset.busy) { ev.preventDefault(); return; }
      f.dataset.busy = '1';
      $('#overlay-text').textContent = f.dataset.loading;
      $('#overlay-sub').textContent = f.dataset.sub || '';
      var list = $('#overlay-steps'); list.innerHTML = '';
      var steps = (f.dataset.steps || '').split('|').filter(Boolean);
      list.hidden = !steps.length;
      $('#overlay').hidden = false;
      $$('button[type=submit], button:not([type])', f).forEach(function (b) { b.disabled = true; });
      if (!steps.length) return;
      // data-step-ms: fixed time per step, the big title follows the step, and the LAST step stays on until the
      // page answers (used by Start viva: "Understanding your project..." then "Writing your questions...").
      var fixed = parseInt(f.dataset.stepMs || '0', 10);
      var k = 0;
      (function next() {
        var prev = list.lastElementChild;
        if (prev) { prev.className = 'is-done'; prev.firstChild.outerHTML = ICON('check'); }
        if (list.children.length > 5) list.removeChild(list.firstElementChild);
        var li = document.createElement('li'); li.className = 'is-on';
        li.innerHTML = '<span class="spinner mini" aria-hidden="true"></span><span></span>';
        li.lastChild.textContent = steps[k % steps.length]; list.appendChild(li);
        if (fixed) { $('#overlay-text').textContent = steps[k]; k++; if (k < steps.length) setTimeout(next, fixed); return; }
        k++; if (k < steps.length || steps.length > 1) setTimeout(next, 600 + Math.random() * 400);
      })();
    });
  });
  window.addEventListener('pageshow', function () {           // Back button: hide a stale loader
    var o = $('#overlay'); if (o) o.hidden = true;
    $$('form[data-busy]').forEach(function (f) { delete f.dataset.busy; $$('button', f).forEach(function (b) { b.disabled = false; }); });
  });

  /* ---- Answer box: live depth hint + Ctrl/Cmd+Enter submit ---- */
  $$('[data-charhint]').forEach(function (ta) {
    var out = $(ta.dataset.charhint), meter = $(ta.dataset.meter), goal = parseInt(ta.dataset.goal || '160', 10);
    function upd() {
      var n = ta.value.trim().length;
      if (out) out.textContent = n === 0 ? 'Aim for 2 to 4 sentences: why you did it, and what happens if it fails.' :
        n < goal ? n + ' characters · a little more detail scores higher' : n + ' characters · good depth';
      if (meter) { meter.firstElementChild.style.width = Math.min(100, n / goal * 100) + '%'; meter.firstElementChild.style.background = n >= goal ? '#16A34A' : '#E11D2E'; }
    }
    ta.addEventListener('input', upd); upd();
    ta.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && ta.form) { e.preventDefault(); ta.form.requestSubmit ? ta.form.requestSubmit() : ta.form.submit(); }
    });
  });

  /* ---- Repo URL live validation (same rule as github_reader.parse_repo_url) ---- */
  $$('[data-repo]').forEach(function (inp) {
    var hint = $(inp.dataset.repo), re = /^https?:\/\/(?:www\.)?github\.com\/([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/;
    function check() {
      var v = inp.value.trim(); inp.classList.remove('is-valid', 'is-invalid'); hint.classList.remove('is-ok', 'is-bad');
      if (!v) { hint.innerHTML = ICON('info') + '<span>Example: https://github.com/pallets/flask</span>'; return; }
      var m = v.match(re);
      if (m) { inp.classList.add('is-valid'); hint.classList.add('is-ok'); hint.innerHTML = ICON('check') + '<span></span>'; hint.lastChild.textContent = 'Public repo ' + m[1] + '/' + m[2]; }
      else { inp.classList.add('is-invalid'); hint.classList.add('is-bad'); hint.innerHTML = ICON('alert') + '<span>Use a public link like https://github.com/owner/repo</span>'; }
      inp.dispatchEvent(new Event('validated', { bubbles: true }));
    }
    inp.addEventListener('input', check); check();
  });

  /* ---- Tooltip for elements with data-tip (trusted, server-rendered markup) ---- */
  var tip = null;
  function showTip(el) {
    if (!tip) { tip = document.createElement('div'); tip.className = 'tip'; tip.setAttribute('role', 'tooltip'); document.body.appendChild(tip); }
    tip.innerHTML = el.dataset.tip; tip.classList.add('is-on');
    var r = el.getBoundingClientRect(), tw = tip.offsetWidth, th = tip.offsetHeight;
    var x = Math.max(8, Math.min(window.innerWidth - tw - 8, r.left + r.width / 2 - tw / 2)), y = r.top - th - 8;
    if (y < 8) y = r.bottom + 8;
    tip.style.left = x + 'px'; tip.style.top = y + 'px';
  }
  function hideTip() { if (tip) tip.classList.remove('is-on'); }
  document.addEventListener('mouseover', function (e) { var el = e.target.closest && e.target.closest('[data-tip]'); if (el) showTip(el); });
  document.addEventListener('mouseout', function (e) { if (e.target.closest && e.target.closest('[data-tip]')) hideTip(); });
  document.addEventListener('focusin', function (e) { var el = e.target.closest && e.target.closest('[data-tip]'); if (el) showTip(el); else hideTip(); });
  window.addEventListener('scroll', hideTip, { passive: true });

  /* ---- Heatmap crosshair: highlight the hovered cell's row and column ---- */
  $$('table[data-crosshair]').forEach(function (t) {
    function clear() { t.classList.remove('is-x'); $$('.is-row, .is-col', t).forEach(function (e) { e.classList.remove('is-row', 'is-col'); }); }
    function on(e) {
      var cell = e.target.closest && e.target.closest('td[data-col], th[data-col]'); if (!cell || !t.contains(cell)) return;
      clear(); t.classList.add('is-x');
      cell.parentNode.classList.add('is-row');
      $$('[data-col="' + cell.dataset.col + '"]', t).forEach(function (c) { c.classList.add('is-col'); });
    }
    t.addEventListener('mouseover', on); t.addEventListener('focusin', on);
    t.addEventListener('mouseleave', clear); t.addEventListener('focusout', function (e) { if (!t.contains(e.relatedTarget)) clear(); });
  });

  /* ---- Sortable table: <table data-sortable>, <th><button data-key="n|s"> ; cells carry data-v ---- */
  $$('table[data-sortable]').forEach(function (t) {
    var body = t.tBodies[0];
    $$('th button[data-key]', t).forEach(function (btn) {
      btn.addEventListener('click', function () {
        var th = btn.closest('th'), idx = Array.prototype.indexOf.call(th.parentNode.children, th);
        var dir = th.getAttribute('aria-sort') === 'ascending' ? 'descending' : 'ascending', num = btn.dataset.key === 'n';
        $$('th', t).forEach(function (h) { h.removeAttribute('aria-sort'); });
        th.setAttribute('aria-sort', dir);
        var rows = $$('tr', body).sort(function (a, b) {
          var x = a.children[idx].dataset.v, y = b.children[idx].dataset.v;
          if (num) { x = x === '' ? -1 : +x; y = y === '' ? -1 : +y; return dir === 'ascending' ? x - y : y - x; }
          return dir === 'ascending' ? x.localeCompare(y) : y.localeCompare(x);
        });
        rows.forEach(function (r) { body.appendChild(r); });
      });
    });
  });

  /* ---- Live filter: <input data-filter="#tbody"> hides rows whose data-name does not match ---- */
  $$('[data-filter]').forEach(function (inp) {
    var list = $(inp.dataset.filter), empty = $(inp.dataset.empty || '#__none'), count = $(inp.dataset.count || '#__none');
    inp.addEventListener('input', function () {
      var q = inp.value.trim().toLowerCase(), shown = 0;
      $$('[data-name]', list).forEach(function (row) {
        var hit = row.dataset.name.toLowerCase().indexOf(q) !== -1; row.hidden = !hit; if (hit) shown++;
      });
      if (empty) empty.hidden = shown !== 0;
      if (count) count.textContent = shown;
    });
  });
})();
