/* Student extras: "Trace the flow" (drag-to-order + blank) and "Practice mode" (3 questions, instant score).
   Vanilla JS, no persistence. All text is set with textContent, so repo-derived text can never inject markup. */
(function () {
  var SVGNS = 'http://www.w3.org/2000/svg';

  function h(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function ic(name, cls) {
    var s = document.createElementNS(SVGNS, 'svg'), u = document.createElementNS(SVGNS, 'use');
    s.setAttribute('class', 'ic ' + (cls || '')); s.setAttribute('aria-hidden', 'true'); s.setAttribute('focusable', 'false');
    u.setAttribute('href', '#i-' + name); s.appendChild(u); return s;
  }
  function band(p) { return p < 50 ? 'red' : p < 70 ? 'amber' : 'green'; }
  function json(id) { var n = document.getElementById(id); return n ? JSON.parse(n.textContent) : null; }

  /* ------------------------------------------------------------ Trace the flow */
  function trace(data) {
    var steps = data.steps, blank = data.blank, n = steps.length;
    var list = document.getElementById('tr-list'), msg = document.getElementById('tr-msg'), live = document.getElementById('tr-live');
    var btnCheck = document.getElementById('tr-check'), btnAgain = document.getElementById('tr-again'), btnPractice = document.getElementById('tr-practice');
    var result = document.getElementById('tr-result'), title = document.getElementById('tr-title'), sub = document.getElementById('tr-sub'), count = document.getElementById('tr-count');
    var order = [], choice = null, dragFrom = null;

    function shuffle() {
      var a = steps.map(function (_, i) { return i; }), same = true, k = 0;
      while (same && k++ < 20) {
        for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; }
        same = a.every(function (v, i) { return v === i; });
      }
      return a;
    }
    function say(t) { live.textContent = ''; setTimeout(function () { live.textContent = t; }, 30); }
    function move(from, to, focusBtn) {
      if (to < 0 || to >= n || from === to) return;
      order.splice(to, 0, order.splice(from, 1)[0]);
      renderEdit(); say('Moved to position ' + (to + 1) + ' of ' + n);
      var b = list.querySelector('[data-pos="' + to + '"] [data-act="' + focusBtn + '"]'); if (b && !b.disabled) b.focus();
      else { b = list.querySelector('[data-pos="' + to + '"] button:not([disabled])'); if (b) b.focus(); }
    }

    function stepBody(si, editing) {
      var s = steps[si], body = h('div', 'tr-body'), meta = h('div', 'tr-meta');
      var chip = h('span', 'chip chip-file'); chip.appendChild(ic('file-code')); chip.appendChild(h('span', null, s.file)); meta.appendChild(chip);
      body.appendChild(meta);
      if (si === blank.step && editing) {
        var fs = h('fieldset', 'tr-blank'); fs.appendChild(h('legend', 'tr-fn', 'Which function or line runs here?'));
        blank.options.forEach(function (o, oi) {
          var lab = h('label', 'tr-opt'), inp = h('input'); inp.type = 'radio'; inp.name = 'tr-blank'; inp.value = o; inp.checked = choice === o;
          inp.addEventListener('change', function () { choice = o; msg.hidden = true; });
          lab.appendChild(inp); lab.appendChild(h('span', 'tr-radio')); lab.appendChild(h('span', 'tr-opt-t mono', o)); fs.appendChild(lab);
        });
        body.appendChild(fs);
      } else {
        body.appendChild(h('p', 'tr-fn mono', s.function));
      }
      body.appendChild(h('p', 'tr-what', s.what));
      return body;
    }

    function renderEdit() {
      list.innerHTML = '';
      order.forEach(function (si, pos) {
        var li = h('li', 'tr-step'); li.draggable = true; li.setAttribute('data-pos', pos);
        li.appendChild(h('span', 'tr-num tnum', String(pos + 1)));
        li.appendChild(stepBody(si, true));
        var ctl = h('div', 'tr-ctl'), up = h('button', 'tr-btn'), dn = h('button', 'tr-btn');
        up.type = dn.type = 'button'; up.setAttribute('data-act', 'up'); dn.setAttribute('data-act', 'down');
        up.setAttribute('aria-label', 'Move step ' + (pos + 1) + ' up'); dn.setAttribute('aria-label', 'Move step ' + (pos + 1) + ' down');
        up.appendChild(ic('chevron-right', 'rot-up')); dn.appendChild(ic('chevron-right', 'rot-down'));
        up.disabled = pos === 0; dn.disabled = pos === n - 1;
        up.addEventListener('click', function () { move(pos, pos - 1, 'up'); });
        dn.addEventListener('click', function () { move(pos, pos + 1, 'down'); });
        var grip = h('span', 'tr-grip'); grip.appendChild(ic('sort')); grip.setAttribute('aria-hidden', 'true');
        ctl.appendChild(up); ctl.appendChild(dn); li.appendChild(grip); li.appendChild(ctl);
        li.addEventListener('dragstart', function (e) { dragFrom = pos; li.classList.add('is-drag'); e.dataTransfer.effectAllowed = 'move'; try { e.dataTransfer.setData('text/plain', String(pos)); } catch (x) {} });
        li.addEventListener('dragend', function () { li.classList.remove('is-drag'); dragFrom = null; list.querySelectorAll('.is-over').forEach(function (x) { x.classList.remove('is-over'); }); });
        li.addEventListener('dragover', function (e) { if (dragFrom === null) return; e.preventDefault(); e.dataTransfer.dropEffect = 'move'; li.classList.add('is-over'); });
        li.addEventListener('dragleave', function () { li.classList.remove('is-over'); });
        li.addEventListener('drop', function (e) { e.preventDefault(); if (dragFrom !== null) { var f = dragFrom; dragFrom = null; move(f, pos, 'down'); } });
        list.appendChild(li);
      });
      count.textContent = n + ' steps';
    }

    function check() {
      if (choice === null) {
        msg.textContent = 'Pick the missing function in the step that asks for it, then check again.'; msg.hidden = false;
        var f = list.querySelector('.tr-blank input'); if (f) f.focus(); return;
      }
      msg.hidden = true;
      var wrongAt = {}, right = 0, pos = {};
      order.forEach(function (si, p) { pos[si] = p; if (si === p) right++; });
      var blankOk = choice.toLowerCase() === steps[blank.step].function.toLowerCase();
      var total = n + 1, got = right + (blankOk ? 1 : 0), pct = Math.round(got / total * 100);

      list.innerHTML = ''; list.classList.add('is-checked');
      steps.forEach(function (s, i) {
        var ok = pos[i] === i, li = h('li', 'tr-step tr-done ' + (ok ? 'is-ok' : 'is-bad'));
        li.appendChild(h('span', 'tr-num tnum', String(i + 1)));
        var body = stepBody(i, false);
        var tag = h('p', 'tr-tag'); tag.appendChild(ic(ok ? 'check' : 'x'));
        tag.appendChild(h('span', null, ok ? 'You placed this one right' : 'You had this at position ' + (pos[i] + 1)));
        body.appendChild(tag);
        if (i === blank.step) {
          var bt = h('p', 'tr-tag ' + (blankOk ? 'is-ok' : 'is-bad')); bt.appendChild(ic(blankOk ? 'check' : 'x'));
          bt.appendChild(h('span', null, blankOk ? 'Missing step: you chose the right one' : 'Missing step: you chose "' + choice + '"'));
          body.appendChild(bt);
        }
        var why = h('p', 'tr-why'); why.appendChild(h('b', null, i === n - 1 ? 'Why it ends here: ' : 'Why this comes next: ')); why.appendChild(document.createTextNode(s.why_next));
        body.appendChild(why); li.appendChild(body); list.appendChild(li);
      });

      var b = band(pct);
      result.innerHTML = ''; result.hidden = false; result.className = 'tr-result tone-' + b;
      var big = h('p', 'tr-score'); big.appendChild(h('b', 'tnum', got + ' of ' + total)); big.appendChild(document.createTextNode(' right'));
      result.appendChild(big);
      result.appendChild(h('p', 'small muted', right + ' of ' + n + ' steps in the right place, and the missing step ' + (blankOk ? 'correct' : 'wrong') + '. This is practice: it is not saved.'));
      title.textContent = 'The real flow, in order'; sub.textContent = 'Read each “why” out loud: that is how you explain this flow in a viva.';
      btnCheck.hidden = true; btnAgain.hidden = false; btnPractice.hidden = false;
      say('Result: ' + got + ' of ' + total + ' right'); result.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }

    function reset() {
      order = shuffle(); choice = null; list.classList.remove('is-checked'); result.hidden = true; msg.hidden = true;
      title.textContent = 'Arrange the steps'; sub.textContent = 'Drag a step, or use the up and down buttons. Step 1 is where the request starts.';
      btnCheck.hidden = false; btnAgain.hidden = true; btnPractice.hidden = true; renderEdit();
    }
    btnCheck.addEventListener('click', check); btnAgain.addEventListener('click', reset); reset();
  }

  /* ------------------------------------------------------------ Practice mode */
  function practice(data) {
    var card = document.getElementById('pr-card'), prog = document.getElementById('pr-progress'), qs = data.questions, i = 0, scores = [];

    function clear() { card.innerHTML = ''; }
    function head(q) {
      var top = h('div', 'card-h'), l = h('div', 'flex flex-wrap items-center gap-2');
      l.appendChild(h('span', 'qnum', 'Q' + (i + 1)));
      var chip = h('span', 'chip chip-file'); chip.appendChild(ic('file-code')); chip.appendChild(h('span', null, q.file)); l.appendChild(chip);
      var a = h('span', 'chip'); a.appendChild(h('span', null, q.skill_area)); l.appendChild(a);
      top.appendChild(l); return top;
    }

    function ask() {
      var q = qs[i]; clear(); prog.firstChild.textContent = 'Question ' + (i + 1) + ' of ' + qs.length;
      card.appendChild(head(q));
      var b = h('div', 'card-b'), form = h('form', 'pr-form'), lab = h('label', 'pr-q', q.question), ta = h('textarea', 'pr-ta');
      ta.rows = 5; ta.maxLength = 2000; ta.id = 'pr-answer'; ta.placeholder = 'Type your answer, English or Tanglish…'; lab.setAttribute('for', 'pr-answer');
      var foot = h('div', 'tr-actions'), go = h('button', 'btn btn-primary btn-lg'); go.type = 'submit'; go.appendChild(ic('check')); go.appendChild(document.createTextNode('Check my answer'));
      foot.appendChild(go); form.appendChild(lab); form.appendChild(ta); form.appendChild(foot); b.appendChild(form); card.appendChild(b); ta.focus();
      form.addEventListener('submit', function (e) {
        e.preventDefault(); go.disabled = true; go.lastChild.textContent = 'Scoring…';
        fetch(data.url, { method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ question: q.question, file: q.file, skill_area: q.skill_area, hint: q.hint, answer: ta.value }) })
          .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
          .then(function (res) { scores.push(res.score); show(q, ta.value, res); })
          .catch(function () { go.disabled = false; go.lastChild.textContent = 'Check my answer'; var m = form.querySelector('.tr-msg') || h('p', 'tr-msg'); m.textContent = 'Could not reach the AI right now, please try again.'; m.setAttribute('role', 'alert'); form.appendChild(m); });
      });
    }

    function show(q, answer, res) {
      clear(); card.appendChild(head(q));
      var b = h('div', 'card-b'), tone = res.score >= 4 ? 'green' : res.score === 3 ? 'amber' : 'red';
      b.appendChild(h('p', 'pr-q', q.question));
      b.appendChild(h('p', 'pr-mine', answer.trim() || '(no answer)'));
      var box = h('div', 'pr-reveal tone-' + tone), sc = h('p', 'pr-score tnum'); sc.appendChild(h('b', null, String(res.score))); sc.appendChild(document.createTextNode('/5'));
      box.appendChild(sc); var segs = h('div', 'pr-segs'); for (var k = 0; k < 5; k++) segs.appendChild(h('i', k < res.score ? 'on' : ''));
      box.appendChild(segs); box.appendChild(h('p', 'pr-reason', res.reason));
      var hint = h('p', 'pr-hint'); hint.appendChild(ic('sparkles')); var hb = h('span'); hb.appendChild(h('b', null, 'Model answer hint: ')); hb.appendChild(document.createTextNode(res.hint)); hint.appendChild(hb);
      box.appendChild(hint); b.appendChild(box);
      var foot = h('div', 'tr-actions'), next = h('button', 'btn btn-primary btn-lg'); next.type = 'button';
      var last = i === qs.length - 1; next.appendChild(document.createTextNode(last ? 'See my practice result' : 'Next question')); next.appendChild(ic('arrow-right', 'ic-arrow'));
      next.addEventListener('click', function () { if (last) done(); else { i++; ask(); } });
      foot.appendChild(next); b.appendChild(foot); card.appendChild(b); next.focus();
    }

    function done() {
      clear(); prog.firstChild.textContent = 'Practice complete';
      var sum = scores.reduce(function (a, v) { return a + v; }, 0), pct = Math.round(sum / (qs.length * 5) * 100), b = h('div', 'card-b pr-done');
      var big = h('p', 'tr-score tone-' + band(pct)); big.appendChild(h('b', 'tnum', sum + ' of ' + qs.length * 5)); big.appendChild(document.createTextNode(' points (' + pct + '%)'));
      b.appendChild(big); b.appendChild(h('p', 'small muted', 'Practice: does not count. Your report and your batch scores are unchanged.'));
      var foot = h('div', 'tr-actions'), again = h('a', 'btn btn-primary btn-lg'); again.href = location.pathname + '?area=' + encodeURIComponent(data.area);
      again.appendChild(ic('rotate')); again.appendChild(document.createTextNode('Try a fresh set'));
      var back = h('a', 'btn btn-secondary btn-lg', 'Back to report'); back.href = location.pathname.replace('/practice/', '/report/');
      foot.appendChild(again); foot.appendChild(back); b.appendChild(foot); card.appendChild(b); again.focus();
    }
    ask();
  }

  var t = json('tr-data'), p = json('pr-data');
  if (t) trace(t); if (p) practice(p);
})();
