// The celebration when the player wins the game: a golden cup and confetti that pops.

export const CUP = `<svg class="cup" viewBox="0 0 240 250" aria-hidden="true"><defs>
  <linearGradient id="g1" x1="0" x2="1"><stop offset="0" stop-color="#a87422"/><stop offset=".22" stop-color="#f6d98a"/><stop offset=".4" stop-color="#fff3c8"/><stop offset=".62" stop-color="#e0b152"/><stop offset="1" stop-color="#8f5e18"/></linearGradient>
  <linearGradient id="g2" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#ffe9a8"/><stop offset="1" stop-color="#a87422"/></linearGradient>
  <linearGradient id="g3" x1="0" x2="1"><stop offset="0" stop-color="#3a1509"/><stop offset=".4" stop-color="#7c3a1d"/><stop offset="1" stop-color="#2c0f06"/></linearGradient></defs>
  <g fill="none" stroke="url(#g2)" stroke-width="11" stroke-linecap="round"><path d="M62 46C22 36 12 66 24 92c9 20 30 30 52 32"/><path d="M178 46c40-10 50 20 38 46-9 20-30 30-52 32"/></g>
  <path fill="url(#g1)" d="M52 24h136c0 66-14 116-68 124C66 140 52 90 52 24Z"/>
  <ellipse cx="120" cy="24" rx="68" ry="11" fill="#fff0bd"/><ellipse cx="120" cy="25" rx="59" ry="7.5" fill="#9a6a1e"/>
  <path fill="#fff" opacity=".5" d="M72 46c1 36 8 62 22 78-20-14-29-42-30-78Z"/>
  <path fill="#7d5114" d="M120 54c5 13 26 22 26 38 0 13-15 17-22 8 0 8 2 12 7 16h-22c5-4 7-8 7-16-7 9-22 5-22-8 0-16 21-25 26-38Z"/>
  <path fill="url(#g1)" d="M109 145h22c-1 20 4 30 20 38H89c16-8 21-18 20-38Z"/><ellipse cx="120" cy="150" rx="15" ry="5" fill="#fff0bd"/>
  <rect x="80" y="181" width="80" height="11" rx="4" fill="url(#g1)"/><path fill="url(#g3)" d="M74 192h92l9 42H65Z"/>
  <rect x="93" y="203" width="54" height="19" rx="3" fill="url(#g1)"/><rect x="58" y="232" width="124" height="10" rx="4" fill="url(#g1)"/></svg>`;

const COLORS = ['#f2cf73', '#f2cf73', '#fff3cf', '#d0ae5c', '#d63a46', '#4fb36a', '#fffefa'];
const SUITS = ['♠', '♥', '♦', '♣'];
const any = list => list[Math.floor(Math.random() * list.length)];

// Runs in the given canvas until the last piece has fallen, or the canvas is taken off the page.
export function confetti(canvas) {
  const g = canvas.getContext('2d');
  let w = 0, h = 0, bits = [], rings = [], last = performance.now(), clock = 0;
  const fit = () => {
    const d = Math.min(2, devicePixelRatio || 1);
    w = canvas.clientWidth;
    h = canvas.clientHeight;
    canvas.width = w * d;
    canvas.height = h * d;
    g.setTransform(d, 0, 0, d, 0, 0);
  };
  fit();
  addEventListener('resize', fit);

  // One pop: pieces fly out around `angle` and flutter down.
  function pop(x, y, n, angle, spread, power) {
    rings.push({ x, y, age: 0 });
    for (let i = 0; i < n; i++) {
      const a = angle + (Math.random() - 0.5) * spread, v = power * (0.35 + Math.random() * 0.65), kind = Math.random();
      bits.push({
        x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, turn: Math.random() * 7, spin: (Math.random() - 0.5) * 9,
        flip: Math.random() * 7, tumble: 4 + Math.random() * 8, sway: Math.random() * 7, size: 8 + Math.random() * 7, color: any(COLORS),
        suit: kind < 0.22 ? any(SUITS) : '', round: kind > 0.85, long: kind > 0.7 && kind <= 0.85
      });
    }
  }
  // Two cannons from the corners, then pops around the cup, then the cannons once more.
  const size = Math.min(1, 0.55 + w / 2400), up = Math.sqrt(h) * 48;
  const cannons = () => { pop(0, h * 0.92, 90 * size, -1.08, 0.6, up); pop(w, h * 0.92, 90 * size, -Math.PI + 1.08, 0.6, up); };
  const plan = [[0.35, cannons], [3.9, cannons]];
  [[0.24, 0.22], [0.78, 0.18], [0.5, 0.12], [0.14, 0.4], [0.86, 0.38], [0.36, 0.14], [0.66, 0.26]].forEach(([x, y], i) =>
    plan.push([1.1 + i * 0.42, () => pop(w * x, h * y, 46 * size, 0, Math.PI * 2, 430)]));
  plan.sort((a, b) => a[0] - b[0]);

  function frame(now) {
    if (!canvas.isConnected) return removeEventListener('resize', fit);
    const t = Math.min(0.04, (now - last) / 1000);
    last = now;
    clock += t;
    while (plan.length && plan[0][0] <= clock) plan.shift()[1]();
    g.clearRect(0, 0, w, h);
    rings = rings.filter(r => (r.age += t) < 0.35);
    for (const r of rings) {
      const p = r.age / 0.35;
      g.globalAlpha = (1 - p) * 0.8;
      g.strokeStyle = '#fff3cf';
      g.lineWidth = 5 * (1 - p);
      g.beginPath();
      g.arc(r.x, r.y, 12 + 90 * p, 0, 7);
      g.stroke();
    }
    g.globalAlpha = 1;
    bits = bits.filter(b => b.y < h + 30);
    const drag = Math.exp(-1.9 * t);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    for (const b of bits) {
      b.vx *= drag;
      b.vy = b.vy * drag + 420 * t;
      b.sway += 3 * t;
      b.x += (b.vx + Math.sin(b.sway) * 28) * t;
      b.y += b.vy * t;
      b.turn += b.spin * t * 0.5;
      b.flip += b.tumble * t;
      g.save();
      g.translate(b.x, b.y);
      g.rotate(b.turn);
      g.scale(1, Math.cos(b.flip)); // turns over as it falls
      g.fillStyle = b.color;
      if (b.suit) { g.font = `${b.size * 2}px serif`; g.fillText(`${b.suit}\uFE0E`, 0, 0); }
      else if (b.round) { g.beginPath(); g.arc(0, 0, b.size * 0.5, 0, 7); g.fill(); }
      else g.fillRect(-b.size / 2, -b.size * (b.long ? 1.1 : 0.32), b.long ? b.size * 0.35 : b.size, b.size * (b.long ? 2.2 : 0.64));
      g.restore();
    }
    if (plan.length || bits.length) requestAnimationFrame(frame);
    else removeEventListener('resize', fit);
  }
  requestAnimationFrame(frame);
}
