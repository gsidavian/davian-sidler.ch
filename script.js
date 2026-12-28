'use strict';
// Interaktive Visitenkarte. Die Schrift "Anybody" hat eine variable Breite:
// Der Buchstabe unter dem Zeiger wird breit, seine Zeile wird hoch, der Rest macht Platz.
const STOPS = [50, 75, 100, 125, 150];
const REST = [0, 5];               // ruhend: D und R am breitesten
const still = matchMedia('(prefers-reduced-motion: reduce)');
const card = document.querySelector('.card');
const name = document.querySelector('.name');
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

function setup() {
  const em = 200;
  const ctx = document.createElement('canvas').getContext('2d');
  ctx.font = `900 ${em}px Anybody`;
  const m = ctx.measureText('H');
  const cap = m.actualBoundingBoxAscent / em;
  const shift = (m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2 / em;

  const label = document.createElement('span');
  label.className = 'sr';
  label.textContent = name.textContent;
  const board = document.createElement('span');
  board.className = 'board';
  board.setAttribute('aria-hidden', 'true');
  name.replaceChildren(label, board);

  const rows = name.dataset.rows.split(',').map((text, r) => {
    const node = document.createElement('span');
    node.className = 'row';
    node.style.fontSize = em + 'px';
    const letters = [...text].map((c) => {
      const s = document.createElement('span');
      s.textContent = c;
      node.append(s);
      return s;
    });
    board.append(node);
    const widths = letters.map(() => []);
    for (const w of STOPS) {
      letters.forEach((s) => { s.style.fontVariationSettings = `"wdth" ${w}`; });
      letters.forEach((s, i) => widths[i].push(s.getBoundingClientRect().width / em));
    }
    const min = widths.reduce((s, t) => s + t[0], 0);
    return { node, letters, widths, min, focus: REST[r], focusTo: REST[r], amp: 45, ampTo: 45 };
  });

  const width = (table, w) => {
    const k = Math.min(3, Math.floor((w - 50) / 25));
    return table[k] + (table[k + 1] - table[k]) * ((w - 50) / 25 - k);
  };

  let W = 0, H = 0, gap = 0, turned = false;
  let split = 0.5, splitTo = 0.5;

  function layout() {
    const w = name.clientWidth, h = name.clientHeight;
    gap = Math.max(8, Math.min(w, h) * 0.022);
    const size = (a, b) => Math.min(a / Math.max(...rows.map((r) => r.min)) * 0.9, (b - gap) / 2 / cap);
    // Im Hochformat steht der Name quer, damit er den Bildschirm füllt
    turned = size(w, h) < size(h, w) * 0.75;
    [W, H] = turned ? [h, w] : [w, h];
    board.style.width = W + 'px';
    board.style.height = H + 'px';
    board.style.transform = turned ? `translateX(${w}px) rotate(90deg)` : '';
    paint();
  }

  function paint() {
    const room = H - gap;
    // Obergrenze je Zeile, damit ein Buchstabe immer Platz zum Wachsen hat
    const max = rows.map((r) => W / r.min * 0.84 * cap);
    const first = Math.min(room * split, max[0]);
    const second = Math.min(room - first, max[1]);
    const heights = [Math.min(room - second, max[0]), second];
    let y = (H - gap - heights[0] - heights[1]) * (turned ? 0.5 : 1);
    rows.forEach((row, r) => {
      const fs = heights[r] / cap;
      const axis = (base) => row.letters.map((_, i) => clamp(base + row.amp * Math.exp(-((i - row.focus) ** 2) / 1.6), 50, 150));
      let lo = -100, hi = 150;
      for (let k = 0; k < 22; k++) {
        const mid = (lo + hi) / 2;
        const total = axis(mid).reduce((s, w, i) => s + width(row.widths[i], w), 0) * fs;
        if (total > W) hi = mid; else lo = mid;
      }
      axis(lo).forEach((w, i) => { row.letters[i].style.fontVariationSettings = `"wdth" ${w.toFixed(2)}`; });
      Object.assign(row.node.style, { top: y + 'px', height: heights[r] + 'px', fontSize: fs + 'px', paddingTop: (cap - shift) * fs + 'px' });
      y += heights[r] + gap;
    });
  }

  let frame = 0, before = 0;
  function tick(now) {
    const step = 1 - Math.exp(-Math.min(100, before ? now - before : 16) / 110);
    before = now;
    let busy = Math.abs(splitTo - split) > 0.0005;
    split += (splitTo - split) * step;
    for (const r of rows) {
      r.focus += (r.focusTo - r.focus) * step;
      r.amp += (r.ampTo - r.amp) * step;
      if (Math.abs(r.focusTo - r.focus) > 0.005 || Math.abs(r.ampTo - r.amp) > 0.1) busy = true;
    }
    paint();
    if (busy) frame = requestAnimationFrame(tick); else { frame = 0; before = 0; }
  }
  const go = () => { if (!frame) frame = requestAnimationFrame(tick); };

  name.addEventListener('pointermove', (e) => {
    if (still.matches) return;
    const b = name.getBoundingClientRect();
    const x = turned ? e.clientY - b.top : e.clientX - b.left;
    const y = turned ? b.right - e.clientX : e.clientY - b.top;
    const v = clamp(y / H, 0, 1);
    splitTo = 0.62 - 0.24 * v;
    rows.forEach((r, i) => {
      const near = i === 0 ? 1 - v : v;
      r.focusTo = clamp(x / W, 0, 1) * r.letters.length - 0.5;
      r.ampTo = 25 + 65 * near;
    });
    go();
  });
  const rest = () => {
    splitTo = 0.5;
    rows.forEach((r, i) => { r.focusTo = REST[i]; r.ampTo = 45; });
    go();
  };
  name.addEventListener('pointerleave', rest);
  name.addEventListener('pointercancel', rest);

  layout();
  new ResizeObserver(layout).observe(name);
  if (!still.matches) {
    rows[0].focus = 5; rows[1].focus = 0; rows[0].amp = rows[1].amp = 90; split = 0.6;
    go();
  }
}

// Farbwechsel: ein Kreis wächst vom Klickpunkt aus über die ganze Karte
let wiping = false;
function swap(clientX, clientY) {
  const toggle = () => {
    const light = document.documentElement.classList.toggle('light');
    document.querySelector('meta[name=theme-color]').content = light ? '#ffffff' : '#000000';
  };
  if (still.matches) return toggle();
  if (wiping) return;
  wiping = true;
  const b = card.getBoundingClientRect();
  const x = clientX - b.left, y = clientY - b.top;
  const r = Math.hypot(Math.max(x, b.width - x), Math.max(y, b.height - y)) + 4;
  const wipe = document.createElement('span');
  wipe.className = 'wipe';
  Object.assign(wipe.style, { width: 2 * r + 'px', height: 2 * r + 'px', left: x - r + 'px', top: y - r + 'px' });
  card.append(wipe);
  wipe.animate([{ transform: 'scale(0)' }, { transform: 'scale(1)' }], { duration: 650, easing: 'cubic-bezier(.6,0,.2,1)', fill: 'forwards' })
    .finished.then(() => { toggle(); wipe.remove(); wiping = false; });
}
name.addEventListener('click', (e) => swap(e.clientX, e.clientY));
document.querySelector('.flip').addEventListener('click', (e) => {
  const b = e.currentTarget.getBoundingClientRect();
  swap(b.left + b.width / 2, b.top + b.height / 2);
});

// Lupe folgt der Maus
if (matchMedia('(hover: hover) and (pointer: fine)').matches) {
  const lens = document.querySelector('.lens');
  let x = 0, y = 0, tx = 0, ty = 0, s = 0, ts = 0, frame = 0, before = 0;
  const move = (now) => {
    const step = 1 - Math.exp(-Math.min(100, before ? now - before : 16) / 70);
    before = now;
    x += (tx - x) * step; y += (ty - y) * step; s += (ts - s) * step;
    lens.style.opacity = s > 0.01 ? 1 : 0;
    lens.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%) scale(${s})`;
    if (Math.abs(tx - x) + Math.abs(ty - y) > 0.2 || Math.abs(ts - s) > 0.004) frame = requestAnimationFrame(move);
    else { frame = 0; before = 0; }
  };
  const go = () => { if (!frame) frame = requestAnimationFrame(move); };
  card.addEventListener('pointermove', (e) => {
    if (still.matches) return;
    const b = card.getBoundingClientRect();
    tx = e.clientX - b.left; ty = e.clientY - b.top;
    if (s < 0.02) { x = tx; y = ty; }
    ts = e.target.closest('.name') ? 1 : 0;
    go();
  });
  card.addEventListener('pointerleave', () => { ts = 0; go(); });
}

document.fonts.load('900 100px Anybody').then(setup);
