/* ProjectViva · Concept D4 · animated tile faces.
   Our own icons, drawn with canvas paths; each one loops a small motion.
   drawIcon(c, name, time): time === null draws the still, finished icon (reduced motion). */

const BG = '#0D0B13', F = '#F6F2FA', R = '#FF5468';
function rr(c, x, y, w, h, r) { c.beginPath(); c.roundRect ? c.roundRect(x, y, w, h, r) : c.rect(x, y, w, h); }
const ease = (x) => x < 0 ? 0 : x > 1 ? 1 : x * x * (3 - 2 * x);
/* a loop of `len` seconds: 0..1, held at 1 for the last `hold` part */
const loop = (t, len, hold = 0.3) => t === null ? 1 : Math.min(1, ((t % len) / len) / (1 - hold));

/* stroke a path only up to fraction p of its length (uses dashes) */
function partial(c, p, len, fn) { c.save(); c.setLineDash([len * p, len + 1]); c.beginPath(); fn(); c.stroke(); c.restore(); }

export function drawIcon(c, name, t) {
  c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, 256, 256);
  c.fillStyle = BG; c.fillRect(0, 0, 256, 256); /* fills the whole face: no frame */
  c.setTransform(0.8, 0, 0, 0.8, 25.6, 25.6); /* keep the icon at its old size */
  c.strokeStyle = F; c.fillStyle = F; c.lineWidth = 13; c.lineCap = 'round'; c.lineJoin = 'round';
  const T = t === null ? 0 : t;
  c.beginPath();
  switch (name) {
    case 'braces': { /* code lines scroll up between the braces */
      c.moveTo(102, 70); c.quadraticCurveTo(78, 70, 80, 96); c.lineTo(80, 112); c.quadraticCurveTo(80, 128, 62, 128); c.quadraticCurveTo(80, 128, 80, 144); c.lineTo(80, 160); c.quadraticCurveTo(78, 186, 102, 186);
      c.moveTo(154, 70); c.quadraticCurveTo(178, 70, 176, 96); c.lineTo(176, 112); c.quadraticCurveTo(176, 128, 194, 128); c.quadraticCurveTo(176, 128, 176, 144); c.lineTo(176, 160); c.quadraticCurveTo(178, 186, 154, 186);
      c.stroke();
      c.save(); c.beginPath(); c.rect(96, 76, 64, 104); c.clip();
      const off = (T * 22) % 26, W = [34, 22, 40, 18, 30, 26, 38];
      c.lineWidth = 8;
      for (let k = 0; k < 6; k++) {
        const y = 88 + k * 26 - off, w = W[(k + Math.floor(T * 22 / 26)) % W.length];
        c.globalAlpha = 0.25 + 0.6 * Math.sin(Math.PI * (y - 76) / 104) ** 2;
        c.strokeStyle = k === 2 ? R : F; c.beginPath(); c.moveTo(108, y); c.lineTo(108 + w, y); c.stroke();
      }
      c.restore(); c.globalAlpha = 1;
      if (t === null) { c.beginPath(); c.fillStyle = R; c.arc(128, 128, 10, 0, 7); c.fill(); }
      break; }
    case 'question': { /* the mark breathes, the dot bounces */
      const s = 1 + 0.06 * Math.sin(T * 3.2), b = t === null ? 0 : Math.abs(Math.sin(T * 3.2)) * -10;
      c.save(); c.translate(128, 128); c.scale(s, s); c.translate(-128, -128);
      c.arc(128, 104, 34, Math.PI * 1.1, Math.PI * 0.4); c.quadraticCurveTo(128, 138, 128, 152); c.stroke(); c.restore();
      c.beginPath(); c.fillStyle = R; c.arc(128, 182 + b, 10, 0, 7); c.fill(); break; }
    case 'file': { /* lines write themselves */
      c.moveTo(84, 60); c.lineTo(146, 60); c.lineTo(176, 90); c.lineTo(176, 196); c.lineTo(84, 196); c.closePath(); c.stroke();
      const p = loop(t, 3.2); c.lineWidth = 10;
      [[120, 52, F], [146, 36, F], [172, 46, R]].forEach(([y, w, col], k) => {
        const q = ease(p * 3 - k); if (q <= 0) return;
        c.strokeStyle = col; c.beginPath(); c.moveTo(104, y); c.lineTo(104 + w * q, y); c.stroke();
      }); break; }
    case 'branch': { /* the branch draws out, then its dot pops */
      const p = loop(t, 3.4);
      c.moveTo(96, 70); c.lineTo(96, 186); c.stroke();
      partial(c, ease(p * 1.6), 110, () => { c.moveTo(96, 150); c.quadraticCurveTo(96, 118, 160, 108); });
      [[96, 70], [96, 186]].forEach(([x, y]) => { c.beginPath(); c.arc(x, y, 16, 0, 7); c.fillStyle = BG; c.fill(); c.stroke(); });
      const d = ease((p - 0.6) / 0.25); if (d > 0) { c.beginPath(); c.fillStyle = R; c.arc(164, 104, 18 * (d + 0.25 * Math.sin(d * Math.PI)), 0, 7); c.fill(); }
      break; }
    case 'check': { /* circle closes, then the tick draws */
      const p = loop(t, 3);
      partial(c, ease(p * 1.7), 405, () => c.arc(128, 128, 64, -Math.PI / 2, Math.PI * 1.5));
      c.strokeStyle = R; c.lineWidth = 15;
      partial(c, ease((p - 0.55) / 0.3), 92, () => { c.moveTo(98, 130); c.lineTo(120, 152); c.lineTo(160, 108); }); break; }
    case 'terminal': { /* a command types, the cursor blinks */
      rr(c, 56, 72, 144, 112, 18); c.stroke(); c.lineWidth = 11; c.beginPath(); c.moveTo(82, 108); c.lineTo(104, 128); c.lineTo(82, 148); c.stroke();
      const p = loop(t, 2.8, 0.45), w = t === null ? 0 : Math.round(ease(p) * 3) * 14;
      if (w) { c.strokeStyle = F; c.beginPath(); c.moveTo(118, 152); c.lineTo(110 + w, 152); c.stroke(); }
      const on = t === null || (T * 2.2) % 1 < 0.55;
      if (on) { c.strokeStyle = R; c.beginPath(); c.moveTo(124 + w, 152); c.lineTo(t === null ? 160 : 142 + w, 152); c.stroke(); }
      break; }
    case 'lang': { /* the two bubbles take turns */
      const k = t === null ? 1 : 0.5 + 0.5 * Math.sin(T * 1.6);
      c.globalAlpha = 0.45 + 0.55 * (1 - k);
      rr(c, 50, 64, 100, 80, 18); c.stroke(); c.beginPath(); c.moveTo(78, 144); c.lineTo(72, 166); c.lineTo(100, 144); c.stroke();
      c.font = '600 46px Urbanist, system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('A', 100, 106);
      c.globalAlpha = 0.45 + 0.55 * k;
      c.strokeStyle = R; rr(c, 120, 112 - k * 4, 88, 70, 18); c.stroke(); c.fillStyle = R; c.font = '600 40px "Noto Sans Tamil", system-ui, sans-serif'; c.fillText('த', 164, 148 - k * 4);
      c.globalAlpha = 1; break; }
    case 'heat': { /* cells shimmer in a wave; the red column stays */
      for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
        rr(c, 62 + x * 34, 62 + y * 34, 28, 28, 7);
        const w = t === null ? 0 : 0.18 * Math.sin(T * 2.4 - (x + y) * 0.9);
        c.fillStyle = (x === 2) ? R : 'rgba(246,242,250,' + Math.max(0.12, 0.25 + ((x + y) % 3) * 0.2 + w).toFixed(3) + ')'; c.fill();
      } break; }
    case 'clock': { /* the hand ticks once a second */
      c.arc(128, 136, 60, 0, 7); c.stroke(); c.beginPath(); c.moveTo(112, 64); c.lineTo(144, 64); c.stroke();
      const s = t === null ? 0 : Math.floor(T) + ease(((T % 1) - 0.0) / 0.18), a = s * Math.PI / 6;
      c.strokeStyle = R; c.beginPath(); c.moveTo(128, 136); c.lineTo(128 + Math.sin(a) * 36, 136 - Math.cos(a) * 36);
      c.moveTo(128, 136); c.lineTo(152, 150); c.stroke(); break; }
    case 'lock': { /* the shackle lifts and clicks shut */
      const p = t === null ? 1 : (T % 2.6) / 2.6, up = p < 0.5 ? ease(p / 0.25) : 1 - ease((p - 0.5) / 0.12), lift = Math.max(0, Math.min(1, up)) * 16;
      rr(c, 74, 118, 108, 78, 16); c.stroke(); c.beginPath(); c.moveTo(96, 118 - lift); c.lineTo(96, 98 - lift); c.arc(128, 98 - lift, 32, Math.PI, 0); c.lineTo(160, 118 - lift * (lift > 2 ? 1.6 : 1)); c.stroke();
      const flash = t === null ? 0 : Math.max(0, 1 - Math.abs(p - 0.62) / 0.08);
      c.beginPath(); c.fillStyle = R; c.arc(128, 156, 10 + flash * 4, 0, 7); c.fill(); break; }
  }
}
