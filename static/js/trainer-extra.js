/* Trainer extras: misconception filter, review auto-submit, institute chart. Needs app.js (PV) and Chart.js. */
(function () {
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  /* Misconceptions: filter by skill area; "show more" reveals the cards beyond the first six. */
  var filter = $('[data-tx-filter]'), list = $('#tx-list');
  if (filter && list) {
    var area = '', expanded = false;
    var apply = function () {
      $$('.tx-mis', list).forEach(function (c) {
        var match = !area || c.dataset.area === area;
        var hide = !match || (!area && !expanded && c.hasAttribute('data-more'));
        c.hidden = hide;
        if (!hide) c.classList.add('is-in');
      });
      var more = $('#tx-show-more');
      if (more) more.parentNode.hidden = !!area || expanded;
    };
    filter.addEventListener('click', function (e) {
      var b = e.target.closest('.tx-pill'); if (!b) return;
      $$('.tx-pill', filter).forEach(function (p) { p.classList.toggle('is-on', p === b); });
      area = b.dataset.area; apply();
    });
    var more = $('#tx-show-more');
    if (more) more.addEventListener('click', function () { expanded = true; apply(); });
  }

  /* Review: difficulty select saves on change; only one Flag/Edit panel open at a time. */
  $$('select[data-autosubmit]').forEach(function (s) { s.addEventListener('change', function () { s.form.submit(); }); });
  $$('.tx-pop').forEach(function (d) {
    d.addEventListener('toggle', function () {
      if (d.open) $$('.tx-pop', d.closest('.tx-q')).forEach(function (o) { if (o !== d) o.open = false; });
    });
  });

  /* Institute: grouped bars, Round 1 vs Round 2 readiness per batch (shared theme: PV.roundBars in app.js). */
  var holder = $('#tx-chart-data'), cv = $('#tx-inst');
  if (holder && cv && window.PV && PV.roundBars) {
    var c = JSON.parse(holder.textContent);
    PV.roundBars(cv, c.labels, c.r1, c.r2, { unit: 'pts' });
  }
})();
