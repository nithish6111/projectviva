/* ProjectViva · Concept D4 · the focus card faces.
   Each section's big card is a small live interface that builds in: rows slide in one by one,
   cells pop, lines draw, a timer counts. Every word comes from index.html; no scores, no stats.
   drawCard(cv, key, p, t): p = build progress 0..1, t = seconds since the card opened. */

const R = '#FF5468', F = '#F6F2FA', D = 'rgba(246,242,250,.55)', L = 'rgba(246,242,250,.12)', P1 = '#17131F', P2 = '#1C1726', RED_BG = '#2A1218';
const cl = (v) => Math.max(0, Math.min(1, v));
const ease = (v) => 1 - Math.pow(1 - cl(v), 3);
const back = (v) => { v = cl(v); const s = 1.7; return Math.max(0, 1 + (s + 1) * Math.pow(v - 1, 3) + s * Math.pow(v - 1, 2)); };
/* item i of n appears inside the build: each takes `d` of the progress, starting in turn */
const st = (p, i, n, d = 0.35) => ease((p - i * (1 - d) / Math.max(1, n - 1)) / d);

function rr(c, x, y, w, h, r) { c.beginPath(); c.roundRect ? c.roundRect(x, y, w, h, r) : c.rect(x, y, w, h); }

/* the small labels that pop out of the card, in front of it (from index.html) */
export const CHIPS = {
  'viva:0': ['Public repos only', 'No login for students', 'Read once, then discarded'],
  'viva:1': ['5 questions', '10 minute limit'],
  'viva:2': ['Scored out of 5', 'Follow-up at 3 or less'],
  'viva:3': ['English', 'Tanglish'],
  'viva:4': ['Per skill area', 'Code kept: never'],
  'trainers:0': ['8 skill areas', 'No vivas yet, no colour'],
  'trainers:1': ['Round 1', 'Round 2', 'Same students'],
  'trainers:2': ['Red columns', 'The next session'],
  'steps:0': ['About a minute', 'No login needed'],
  'steps:1': ['Up to ten minutes', 'Five questions'],
  'steps:2': ['Right after', 'Per skill area'],
  'ways:0': ['No login', 'Public repo'],
  'ways:1': ['Login', 'Batches and rounds'],
  'bring:0': ['Your name', 'Your batch', 'A public repo URL'],
  'foot:0': ['Public repos only', 'Code never stored', 'Consent before every viva']
};

export function drawChip(cv, text, rim) {
  const c = cv.getContext('2d'), w = cv.width, h = cv.height;
  c.clearRect(0, 0, w, h);
  c.font = '500 30px Urbanist, system-ui, sans-serif';
  const tw = Math.min(w - 70, c.measureText(text).width), bw = tw + 64;
  rr(c, (w - bw) / 2, 8, bw, h - 16, (h - 16) / 2); c.fillStyle = '#121019'; c.fill();
  /* no border line on the floating labels */
  c.fillStyle = rim; c.beginPath(); c.arc((w - bw) / 2 + 26, h / 2, 6, 0, 7); c.fill();
  c.fillStyle = F; c.textBaseline = 'middle'; c.textAlign = 'left'; c.fillText(text, (w - bw) / 2 + 42, h / 2 + 1, w - 70);
}

export function drawCard(cv, key, p, t) {
  const c = cv.getContext('2d'), W = 512;
  const [sec, si] = key.split(':'); const idx = +si || 0;
  c.clearRect(0, 0, W, W); c.fillStyle = '#0D0B13'; c.fillRect(0, 0, W, W); /* whole face: no frame */
  c.save();
  const font = (w, s) => { c.font = w + ' ' + s + 'px Urbanist, system-ui, sans-serif'; };
  const box = (x, y, w, h, r, fill, stroke, lw = 2) => { if (w <= 0 || h <= 0) return; rr(c, x, y, w, h, Math.min(r, w / 2, h / 2)); if (fill) { c.fillStyle = fill; c.fill(); } if (stroke) { c.strokeStyle = stroke; c.lineWidth = lw; c.stroke(); } };
  const text = (s, x, y, w, sz, col, a = 1) => { c.globalAlpha = a; font(w, sz); c.fillStyle = col; c.fillText(s, x, y); c.globalAlpha = 1; };
  const type = (s, q) => s.slice(0, Math.round(s.length * cl(q)));
  c.textBaseline = 'alphabetic'; c.textAlign = 'left';
  /* a row slides in from the right and fades up */
  const row = (i, n, fn, d) => { const a = st(p, i, n, d); if (a <= 0) return; c.save(); c.globalAlpha = a; c.translate((1 - a) * 60, 0); fn(a); c.restore(); };
  const head = (title, sub, right) => { const a = ease(p * 4);
    c.globalAlpha = a; box(56, 56, 52, 52, 14, P2); c.fillStyle = R; c.beginPath(); c.arc(82, 82, 9 * back(p * 4), 0, 7); c.fill();
    text(title, 126, 80, '600', 30, F, a); text(sub, 126, 106, '400', 19, D, a);
    if (right) { font('600', 26); c.textAlign = 'right'; c.fillStyle = R; c.fillText(right, 456, 92); c.textAlign = 'left'; }
    c.globalAlpha = 1; };
  const tick = (x, y, a) => { c.strokeStyle = R; c.lineWidth = 3; c.beginPath(); c.arc(x, y, 12, 0, 7); c.stroke();
    c.beginPath(); c.moveTo(x - 5, y); c.lineTo(x - 1, y + 4); c.lineTo(x + 6 * cl(a * 2 - 0.4) , y - 5 * cl(a * 2 - 0.4)); c.stroke(); };
  const clock = (from) => { const s = Math.max(0, from - Math.floor(t)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
  const grid = (cols, rowsN, cellA, hi) => { /* the heatmap: empty cells, nothing guessed */
    font('500', 16); cols.forEach((n, i) => { c.globalAlpha = ease(p * 3 - i * 0.1); c.fillStyle = hi === i ? R : D; c.fillText(n, 120 + i * 44, 160); }); c.globalAlpha = 1;
    for (let r = 0; r < rowsN; r++) { const ra = st(p, r, rowsN, 0.4); box(56, 184 + r * 44, 48 * ra, 12, 6, '#2A2433');
      for (let i = 0; i < cols.length; i++) { const a = back(cellA(r, i)); if (a <= 0.01) continue;
        const sz = 36 * a, sy = 32 * a; box(116 + i * 44 + (36 - sz) / 2, 176 + r * 44 + (32 - sy) / 2, sz, sy, 8, P2, hi === i && p > 0.7 ? 'rgba(255,84,104,.5)' : null); } }
  };

  if (sec === 'viva') {
    const T = [['Your repo', 'Read once, then gone'], ['The interview', 'Five questions'], ['Follow-ups', 'Score 3 or less'], ['English or Tanglish', 'Answer your way'], ['Your report', 'Per skill area']][idx];
    head(T[0], T[1], idx === 1 ? clock(600) : '');
    if (idx === 0) {
      box(56, 150, 400 * ease(p * 2.2), 64, 16, P1, L);
      text(type('github.com/you/your-project', p * 2.2 - 0.3), 80, 190, '500', 22, D);
      if (p * 2.2 - 0.3 < 1 && Math.floor(t * 3) % 2) { font('500', 22); c.fillStyle = R; c.fillRect(80 + c.measureText(type('github.com/you/your-project', p * 2.2 - 0.3)).width + 3, 172, 2, 24); }
      ['No login for students', 'Public repos only', 'Consent before it starts', 'Read once, then discarded'].forEach((n, i) =>
        row(i, 4, (a) => { tick(72, 262 + i * 52, a); text(n, 100, 270 + i * 52, '400', 22, F); }, 0.3));
    } else if (idx === 1) {
      const act = p < 1 ? -1 : Math.floor(t / 1.8 - 0.6) % 5;
      ['Project overview', 'Tech stack', 'The main flow', 'Deep code question', 'Deep code question'].forEach((n, i) => row(i, 5, () => {
        const on = i === act;
        box(56, 146 + i * 60, 400, 48, 14, on ? RED_BG : P1, on ? R : L);
        text(n, 78, 177 + i * 60, '500', 21, on ? F : D);
        if (on) { const w = 70 * cl((t / 1.8 - 0.6) % 1 * 1.3); box(370, 166 + i * 60, 70, 8, 4, '#3a1a22'); box(370, 166 + i * 60, w, 8, 4, R); }
      }, 0.3));
    } else if (idx === 2) {
      row(0, 4, () => { box(56, 150, 250, 44, 22, P2); text('Names the exact file', 76, 179, '500', 19, F); }, 0.3);
      row(1, 4, () => { text(type('Each answer scored,', p * 3 - 0.6), 56, 250, '500', 24, F); text(type('out of 5.', p * 3 - 1), 56, 282, '500', 24, F); }, 0.3);
      row(2, 4, (a) => { for (let i = 0; i < 5; i++) { const on = i < 3; box(56 + i * 52, 306, 40, 12 * back(a), 6, on ? 'rgba(255,84,104,.45)' : P2); }
        text('3 or less', 330, 320, '600', 17, R); }, 0.3);
      row(3, 4, () => { box(56, 340, 400, 110, 18, RED_BG, R); text('FOLLOW-UP', 80, 376, '600', 18, R);
        text(type('One sharper question,', p * 2 - 1), 80, 410, '400', 21, F); text(type('the way an examiner would.', p * 2 - 1.4), 80, 436, '400', 21, F); }, 0.3);
    } else if (idx === 3) {
      const a = ease(p * 2), b = ease(p * 2 - 0.8);
      c.save(); c.globalAlpha = a; c.translate(-(1 - a) * 90, 0); box(56, 150, 330, 90, 22, P1, L);
      text('Type in English', 80, 188, '400', 21, F); text('the way you explain it.', 80, 216, '400', 21, D); c.restore();
      c.save(); c.globalAlpha = b; c.translate((1 - b) * 90, 0); box(126, 270, 330, 90, 22, RED_BG, R);
      text('Or type in Tanglish,', 150, 308, '400', 21, F); text('your words, your pace.', 150, 336, '400', 21, D); c.restore();
      text('EN', 400, 222, '600', 18, D, a); text('TA', 76, 392, '600', 18, R, b);
      if (p >= 1) { const k = Math.floor(t * 2) % 3; for (let i = 0; i < 3; i++) box(150 + i * 18, 412, 10, 10, 5, i === k ? R : '#3a1a22'); }
    } else {
      ['Auth', 'DB', 'APIs', 'Git', 'Deploy'].forEach((n, i) => row(i, 5, (a) => { const y = 160 + i * 58;
        text(n, 56, y + 18, '500', 21, F); box(170, y, 230 * ease(a * 1.4 - 0.2), 22, 11, null, L); text('–', 424, y + 18, '500', 20, D); }, 0.32));
      text('See the right answer  →', 56, 462, '500', 19, R, ease(p * 3 - 2));
    }
  } else if (sec === 'trainers') {
    const T = [['Readiness heatmap', 'No vivas yet'], ['Round 1 · Round 2', 'After both rounds'], ['What to teach next', 'The red column']][idx];
    head(T[0], T[1]);
    const cols = ['Au', 'DB', 'AP', 'Gt', 'Dp', 'Se', 'Fr', 'St'];
    if (idx === 1) {
      ['Round 1', 'Round 2'].forEach((n, k) => { const a = ease(p * 2.2 - k * 0.6), x = 56 + k * 210, h = 290 * a;
        box(x, 440 - h, 190, h, 20, P1, k ? R : L); c.save(); c.globalAlpha = a; text(n.toUpperCase(), x + 20, 186, '600', 18, k ? R : D);
        for (let i = 0; i < 5; i++) { const ra = st(p, i + k * 2, 7, 0.3); box(x + 20, 214 + i * 42, 150 * ra, 16, 8, P2); } c.restore(); });
      const ar = ease(p * 2 - 1); if (ar > 0) { c.strokeStyle = R; c.lineWidth = 3; c.beginPath(); c.moveTo(236, 120); c.lineTo(236 + 40 * ar, 120); c.stroke(); }
    } else {
      grid(cols, 6, (r, i) => p * 2.4 - (r * 0.12 + i * 0.05), idx === 2 ? 5 : -1);
      if (idx === 2) { const a = ease(p * 2 - 1); if (a > 0) { box(339, 176, 42, 6 * 44 * a - 12, 8, 'rgba(255,84,104,.38)'); rr(c, 336, 136, 48, 312 * a, 12); c.strokeStyle = R; c.lineWidth = 3; c.stroke(); } }
      else if (p >= 1 && t > 0) { const k = Math.floor(t * 1.5) % 6; box(56, 184 + k * 44, 48, 12, 6, R); } /* students fill in as they finish */
    }
  } else if (sec === 'steps') {
    const S = [['About a minute', 'Paste a public repo'], ['Up to ten minutes', 'Face the viva'], ['Right after', 'See readiness']];
    head('Three steps', 'Count them', idx === 1 ? clock(600) : '');
    S.forEach((s, i) => row(i, 3, () => { const on = i === idx, y = 150 + i * 96;
      box(56, y, 400, 80, 18, on ? RED_BG : P1, on ? R : L);
      text(String(i + 1), 80, y + 54, '300', 44, on ? R : D); text(s[1], 130, y + 36, '500', 22, on ? F : D); text(s[0], 130, y + 62, '400', 17, D);
      if (on && p >= 1) { const w = 60 * ((t * 0.5) % 1); box(380, y + 34, 60, 8, 4, '#3a1a22'); box(380, y + 34, w, 8, 4, R); }
    }, 0.4));
  } else if (sec === 'ways') {
    const st2 = idx ? ['Trainer', 'See the whole batch', ['Create a batch, share one link', 'Readiness heatmap by skill area', 'Round 1 against Round 2', 'A plan for the next session'], 'Trainer login']
      : ['Student', 'Defend your own project', ['Paste a public GitHub repo', 'Five questions, ten-minute limit', 'Answer in English or Tanglish', 'A report with the right answers'], 'Start my viva'];
    head(st2[0], st2[1]);
    st2[2].forEach((n, i) => row(i, 5, (a) => { tick(72, 170 + i * 56, a); text(n, 98, 178 + i * 56, '400', 21, F); }, 0.3));
    row(4, 5, () => { box(56, 410, 200, 52, 26, F); text(st2[3] + '  →', 80, 443, '600', 19, '#0D0B13'); }, 0.3);
  } else if (sec === 'bring') {
    head('Bring your repo', 'It asks about');
    const ch = ['Authentication', 'Databases', 'APIs', 'Git', 'Deployment', 'Security', 'Frontend', 'Structure'];
    let x = 56, y = 140; font('500', 18);
    ch.forEach((n, i) => { const w = c.measureText(n).width + 30; if (x + w > 456) { x = 56; y += 46; }
      const a = back(p * 2.2 - i * 0.12); if (a > 0.01) { c.save(); c.translate(x + w / 2, y + 17); c.scale(a, a); box(-w / 2, -17, w, 34, 17, P1, i === Math.floor(t * 1.2) % 8 && p >= 1 ? R : L); font('500', 18); c.fillStyle = F; c.fillText(n, -w / 2 + 15, 6); c.restore(); }
      x += w + 8; });
    [['Your name', 'As your trainer knows you'], ['Your batch', 'From your trainer'], ['A public repo URL', 'github.com/you/your-project']].forEach((f, i) => row(i, 3, () => {
      const yy = 300 + i * 62; text(f[0], 56, yy, '400', 16, D); text(type(f[1], p * 3 - 1.6 - i * 0.3), 56, yy + 28, '400', 21, F); box(56, yy + 38, 400, 2, 1, L); }, 0.3));
  } else { /* foot */
    head('Have a repo in mind?', 'Start my viva');
    ['Public repos only', 'Code never stored', 'Consent before every viva'].forEach((n, i) => row(i, 4, (a) => { tick(72, 190 + i * 60, a); text(n, 98, 198 + i * 60, '400', 22, F); }, 0.3));
    row(3, 4, () => { box(56, 390, 200, 52, 26, F); text('Start my viva  →', 80, 423, '600', 19, '#0D0B13'); }, 0.3);
  }
  c.restore();
  /* the card's edge lights up while it opens */
  /* no edge line while it opens */
}
