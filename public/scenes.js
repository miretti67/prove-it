// Prove It scenes, direction C: paper, ink, one red. Every scene shares one interface:
//   scene.setFrac(f)  0..1 time left        scene.question({event, i})  new question / new door
//   scene.right(fast) fast 0..1              scene.wrong() -> Promise (door slams / ice breaks)
//   scene.setMode({surge, glitch})           scene.idle(bool) attract mode
// thin ice adds bridge(start) mark(i) step(i, left, ok); tug adds rope(pos)
const C = { paper: '#f1eee7', ink: '#0d0d0c', red: '#e2321b', mute: '#8b877e', shade: '#e3dfd5' };
const FIG = new Path2D('M5 15 Q15 11 25 15 L27 40 L23.5 40.5 L22 27 L21.5 70 L16.5 70 L15 42 L13.5 70 L8.5 70 L8 27 L6.5 40.5 L3 40 Z');
const ROMAN = (n) => { let s = '', x = Math.max(1, n | 0); for (const [v, r] of [[10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']]) while (x >= v) { s += r; x -= v; } return s; };
const ease = (t) => 1 - Math.pow(1 - Math.max(0, Math.min(1, t)), 3);
const SERIF = 'IS, "Instrument Serif", Georgia, serif', MONO = 'JB, "JetBrains Mono", monospace';
function figure(c, x, y, h, col, { alpha = 1, lean = 0, hollow = false } = {}) {
  const s = h / 70; c.save(); c.globalAlpha *= alpha; c.translate(x, y); c.rotate(lean); c.scale(s, s); c.translate(-15, -70);
  c.beginPath(); c.ellipse(15, 6.5, 5, 6, 0, 0, 7);
  if (hollow) { c.strokeStyle = col; c.lineWidth = 1.4 / s; c.setLineDash([3 / s, 2.5 / s]); c.stroke(FIG); c.stroke(); }
  else { c.fillStyle = col; c.fill(FIG); c.fill(); }
  c.restore();
}
function base(cv, draw) {
  const c = cv.getContext('2d'); let W = 0, H = 0, raf, last = performance.now();
  const st = { frac: 1, surge: false, glitch: false, idle: false, kick: 0, t0: performance.now() };
  const fit = () => { const r = cv.getBoundingClientRect(), d = Math.min(2, window.devicePixelRatio || 1); W = r.width; H = r.height; cv.width = Math.max(1, Math.round(W * d)); cv.height = Math.max(1, Math.round(H * d)); c.setTransform(d, 0, 0, d, 0, 0); };
  const ro = new ResizeObserver(fit); ro.observe(cv); fit();
  const loop = (now) => {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (W > 0) { c.save(); if (st.kick > 0.3) { c.translate((Math.random() - 0.5) * st.kick, (Math.random() - 0.5) * st.kick * 0.5); st.kick *= Math.pow(0.004, dt); } draw(c, W, H, dt, now, st); c.restore(); }
    raf = requestAnimationFrame(loop);
  };
  raf = requestAnimationFrame(loop);
  return { st, c, ctl: { setFrac(f) { st.frac = f; }, setMode(m) { Object.assign(st, m); }, idle(b) { st.idle = b; }, destroy() { cancelAnimationFrame(raf); ro.disconnect(); } } };
}
const Scenes = {};

// THE CORRIDOR (and LIGHTS OUT, the same hallway with the lights cut): one black door, a red gap that closes as time runs out
Scenes.corridor = (cv, o = {}) => {
  const dark = !!o.dark, bg = dark ? C.ink : C.paper, fg = dark ? C.paper : C.ink;
  const D = { open: 0, target: 0, zoom: 1, walk: 0, walking: false, n: o.door || 1, slamT: 0, ghosts: [], ev: null };
  const { st, ctl } = base(cv, (c, W, H, dt, now, st) => {
    const t = (now - st.t0) / 1000;
    D.open += (D.target - D.open) * Math.min(1, dt * 9);
    if (D.zoom < 1) D.zoom = Math.min(1, D.zoom + dt * 2.6);
    if (D.walking) D.walk = Math.min(1, D.walk + dt * 1.9);
    const frac = st.idle ? 0.55 + 0.4 * Math.sin(t * 1.1) : st.frac;
    c.fillStyle = bg; c.fillRect(-30, -30, W + 60, H + 60);
    const hy = Math.round(H * 0.9), dh = Math.min(H * 0.74, W * 0.95), dw = dh * 0.47, cx = W * 0.56;
    const z = ease(D.zoom), sc = 0.2 + 0.8 * z, ddw = dw * sc, ddh = dh * sc, ddx = cx - ddw / 2, ddy = hy - ddh;
    if (dark) { // one pool of light that shrinks with the clock
      const r = Math.max(30, W * (0.18 + 0.6 * frac)); const g = c.createRadialGradient(cx - dw * 0.4, hy - dh * 0.25, 4, cx - dw * 0.4, hy - dh * 0.25, r);
      g.addColorStop(0, 'rgba(241,238,231,.20)'); g.addColorStop(0.6, 'rgba(241,238,231,.06)'); g.addColorStop(1, 'rgba(241,238,231,0)'); c.fillStyle = g; c.fillRect(0, 0, W, H);
    }
    c.fillStyle = st.surge ? C.red : fg; c.fillRect(-30, hy, W + 60, 1);
    c.fillStyle = st.surge ? C.red : fg; c.font = `italic ${Math.max(12, Math.round(28 * sc))}px ${SERIF}`; c.textAlign = 'center'; c.fillText(ROMAN(D.n), cx, ddy - 10 * sc);
    if (D.open > 0.01) { // the room beyond: the next door, small, already waiting
      c.fillStyle = dark ? '#1c1b19' : C.shade; c.fillRect(ddx, ddy, ddw, ddh);
      const nw = ddw * 0.2, nh = ddh * 0.2; c.fillStyle = dark ? 'rgba(241,238,231,.85)' : C.ink; c.fillRect(cx - nw / 2, hy - nh, nw, nh); c.fillStyle = C.red; c.fillRect(cx + nw / 2, hy - nh, Math.max(1, nw * 0.13), nh);
    }
    const leafW = ddw * Math.cos(D.open * 1.35), sk = D.open * ddh * 0.05;
    c.beginPath(); c.moveTo(ddx, ddy); c.lineTo(ddx + leafW, ddy - sk); c.lineTo(ddx + leafW, hy + sk * 0.2); c.lineTo(ddx, hy); c.closePath();
    c.fillStyle = C.ink; c.fill(); if (dark) { c.strokeStyle = C.paper; c.lineWidth = 1.2; c.stroke(); c.strokeRect(ddx, ddy, ddw, ddh); }
    if (D.open < 0.05) { // the gap is the clock
      const slam = D.slamT ? Math.min(1, (now - D.slamT) / 90) : 0;
      const gw = ddw * 0.14 * frac * (1 - slam); c.fillStyle = C.red; c.fillRect(ddx + ddw, ddy, gw, ddh);
      if (dark && gw > 0.5) { const g = c.createLinearGradient(ddx + ddw, 0, ddx + ddw + 60, 0); g.addColorStop(0, 'rgba(226,50,27,.25)'); g.addColorStop(1, 'rgba(226,50,27,0)'); c.fillStyle = g; c.fillRect(ddx + ddw, ddy, 60, ddh); }
    }
    if (D.open < 0.35) { c.fillStyle = C.paper; c.beginPath(); c.arc(ddx + leafW - ddw * 0.12, ddy + ddh * 0.53, Math.max(1.8, ddw * 0.028), 0, 7); c.fill(); }
    if (st.glitch) { for (let k = 0; k < 5; k++) { const y = ddy + Math.random() * ddh, h = 1 + Math.random() * 5; c.fillStyle = k % 2 ? C.red : bg; c.fillRect(ddx - 6 + Math.random() * 12, y, ddw, h); } }
    // the runner, the only person in this game
    const rh = dh * 0.34, w = ease(D.walk);
    let rx = cx - dw * 0.5 - dw * 0.42, ry = hy, rs = rh;
    if (D.walking) { rx = rx + (cx - rx) * w; rs = rh * (1 - 0.55 * w); }
    if (D.zoom < 1 && !D.walking) { rx = cx - dw * 0.5 - dw * 0.42 - (1 - z) * 30; }
    const fall = D.slamT ? Math.max(0, (now - D.slamT - 260) / 600) : 0;
    D.ghosts = D.ghosts.filter((g) => (g.a -= dt * 2.2) > 0);
    D.ghosts.forEach((g) => figure(c, rx + g.x, ry, rs, st.surge ? C.red : fg, { alpha: g.a * 0.35 }));
    const breathe = st.idle ? Math.sin(t * 2) * 0.6 : 0;
    c.save(); c.beginPath(); c.rect(-30, -30, W + 60, hy + 30); c.clip();
    figure(c, rx, ry + fall * fall * rh * 1.4, rs + breathe, fg, { alpha: D.walking ? 1 - Math.max(0, (w - 0.75) / 0.25) : 1 });
    c.restore();
    if (D.slamT) { // the hallway goes to black from the door outward
      const e = ease((now - D.slamT - 120) / 650); if (e > 0) { c.fillStyle = dark ? 'rgba(226,50,27,.18)' : C.ink; const ex = ddx * (1 - e), ey = ddy * (1 - e), ew = ddw + (W - ddw) * e + 2, eh = ddh + (H - ddh) * e + 2; c.fillRect(ex - 1, ey - 1, ew, eh); }
    }
  });
  return Object.assign(ctl, {
    name: dark ? 'lights' : 'corridor',
    question({ event, i } = {}) {
      D.ev = event; D.slamT = 0;
      if (D.open > 0.3 || D.walking) { D.zoom = 0; }
      D.open = 0; D.target = 0; D.walk = 0; D.walking = false;
      if (i != null) D.n = i + 1;
    },
    right(fast = 0.5) { D.target = 1; D.walking = true; D.walk = 0; st.kick = 3 + fast * 9; if (fast > 0.45) for (let k = 1; k <= 3; k++) D.ghosts.push({ x: -k * 16, a: 1 - k * 0.25 }); },
    wrong() { D.slamT = performance.now(); st.kick = 16; return new Promise((r) => setTimeout(r, 1050)); },
  });
};
Scenes.lights = (cv, o = {}) => Scenes.corridor(cv, { ...o, dark: true });
Scenes.chamber = Scenes.corridor; // old setting, same hallway now

// THIN ICE: eight pairs of panes going into the distance. left is true, right is false.
Scenes.ice = (cv, o = {}) => {
  const B = { n: 8, start: 0, cur: 0, rows: [], pos: 0, posT: 0, breakT: 0, breakRow: -1, breakSide: 0 };
  const reset = (start) => { B.start = start; B.rows = Array.from({ length: B.n }, (_, i) => ({ done: i < start, side: i < start ? 0 : -1, broken: -1 })); B.cur = start; B.pos = start - 1; B.posT = start - 1; };
  reset(0);
  const { st, ctl } = base(cv, (c, W, H, dt, now, st) => {
    const t = (now - st.t0) / 1000, frac = st.idle ? 0.6 + 0.3 * Math.sin(t) : st.frac;
    B.pos += (B.posT - B.pos) * Math.min(1, dt * 8);
    c.fillStyle = C.paper; c.fillRect(-30, -30, W + 60, H + 60);
    const hy = H * 0.07, K = (H * 0.98 - hy) * 0.95, Y = (z) => hy + K / z, cx = W / 2, z0 = 1.25, dz = 0.62, depth = 0.4;
    c.fillStyle = C.ink; c.fillRect(-30, hy, W + 60, 1);
    // side rails
    c.strokeStyle = C.ink; c.lineWidth = 1; c.beginPath(); c.moveTo(cx - W * 0.46 / 0.95, Y(0.95)); c.lineTo(cx, hy); c.moveTo(cx + W * 0.46 / 0.95, Y(0.95)); c.lineTo(cx, hy); c.globalAlpha = 0.25; c.stroke(); c.globalAlpha = 1;
    for (let i = B.n - 1; i >= 0; i--) {
      const za = z0 + i * dz, zb = za + depth, ya = Y(za), yb = Y(zb), row = B.rows[i];
      const half = (z) => (W * 0.44) / z, gap = (z) => (W * 0.035) / z;
      for (const sd of [0, 1]) {
        const s = sd === 0 ? -1 : 1;
        let drop = 0, alpha = 1;
        if (row.broken === sd) { const e = B.breakT ? (now - B.breakT) / 900 : 1; drop = e * e * H * 0.6; alpha = Math.max(0, 1 - e); }
        const p = [[cx + s * gap(za), ya + drop], [cx + s * half(za), ya + drop], [cx + s * half(zb), yb + drop], [cx + s * gap(zb), yb + drop]];
        c.save(); c.globalAlpha = alpha; c.beginPath(); p.forEach((q, k) => (k ? c.lineTo(q[0], q[1]) : c.moveTo(q[0], q[1]))); c.closePath();
        const solid = row.done && row.side === sd;
        if (solid) { c.fillStyle = C.ink; c.fill(); }
        else { c.fillStyle = i === B.cur ? 'rgba(13,13,12,.06)' : 'rgba(13,13,12,.02)'; c.fill(); c.strokeStyle = C.ink; c.lineWidth = i === B.cur ? 1.6 : 0.8; c.stroke(); }
        if (row.broken === sd) { c.strokeStyle = C.red; c.lineWidth = 1.5; const mx = (p[0][0] + p[1][0]) / 2, my = (p[0][1] + p[2][1]) / 2; for (let k = 0; k < 6; k++) { c.beginPath(); c.moveTo(mx, my); c.lineTo(mx + Math.cos(k * 1.05 + 0.3) * half(za) * 0.45, my + Math.sin(k * 1.05 + 0.3) * (ya - yb) * 0.6); c.stroke(); } }
        c.restore();
        if (i === B.cur && !B.breakT) { c.fillStyle = C.mute; c.font = `600 ${Math.max(8, 10 / za * 1.25)}px ${MONO}`; c.textAlign = 'center'; c.fillText(sd === 0 ? 'TRUE' : 'FALSE', (p[0][0] + p[1][0]) / 2, ya + 14); }
      }
      if (i === B.cur && !B.breakT) { const wl = (W * 0.88 / za) * frac; c.fillStyle = C.red; c.fillRect(cx - wl / 2, ya + 2, wl, 2); }
    }
    // runner stands on the last solid row
    const zr = B.pos < 0 ? 0.98 : z0 + B.pos * dz + depth / 2, fy = Y(zr);
    const fall = B.breakT ? Math.max(0, (now - B.breakT - 150) / 700) : 0;
    c.save(); c.beginPath(); c.rect(-30, -30, W + 60, H + 60); c.clip();
    figure(c, cx, fy + fall * fall * H * 0.5, (H * 0.3) / zr * (1 - fall * 0.3), C.ink, { alpha: 1 - Math.min(1, fall) });
    c.restore();
  });
  return Object.assign(ctl, {
    name: 'ice',
    bridge(start = 0) { reset(start); },
    mark(i) { B.cur = i; },
    step(i, left, ok) { const row = B.rows[i]; if (!row) return; if (ok) { row.done = true; row.side = left ? 0 : 1; B.posT = i; } else { row.broken = left ? 0 : 1; B.breakT = performance.now(); B.breakRow = i; } },
    question() {}, right(fast = 0.5) { st.kick = 3 + fast * 8; },
    wrong() { if (!B.breakT) B.breakT = performance.now(); st.kick = 14; return new Promise((r) => setTimeout(r, 1000)); },
  });
};

// TUG OF WAR: one line, you on the left, the ghost (a dashed outline of a past player) on the right
Scenes.tug = (cv, o = {}) => {
  const R = { pos: 0, shown: 0, jerk: 0, ghost: o.ghost || 'ghost', num: o.num || 0 };
  const { st, ctl } = base(cv, (c, W, H, dt, now, st) => {
    R.shown += (R.pos - R.shown) * Math.min(1, dt * 6); R.jerk *= Math.pow(0.02, dt);
    c.fillStyle = C.paper; c.fillRect(-30, -30, W + 60, H + 60);
    const fy0 = H * 0.86, hh = Math.min(H * 0.4, W * 0.34), y = fy0 - hh * 0.5, cx = W / 2, span = W * 0.36, off = -(R.shown / 6) * span, foff = off * 0.3;
    const fy = fy0; c.fillStyle = C.ink; c.fillRect(-30, fy, W + 60, 1);
    // the line you must not cross, and the two edges
    c.fillStyle = C.ink; c.fillRect(cx - 0.5, y - 40, 1, 80);
    c.font = `600 9px ${MONO}`; c.textAlign = 'center'; c.fillStyle = C.mute; c.fillText('CENTRE', cx, y - 48);
    c.fillStyle = C.red; c.fillRect(cx - span - 1, fy - 14, 2, 14); c.fillRect(cx + span - 1, fy - 14, 2, 14);
    const lx = cx - W * 0.26 + foff - R.jerk * 8, gx = cx + W * 0.27 + foff;
    c.strokeStyle = C.ink; c.lineWidth = 2; c.beginPath(); c.moveTo(lx + 10, y); for (let x = lx + 10; x <= gx - 10; x += 6) c.lineTo(x, y + Math.sin(x * 0.08 + now * 0.004) * 0.8); c.stroke();
    c.fillStyle = C.red; c.fillRect(cx + off - 5, y - 9, 10, 18); // the flag on the rope
    const h = hh;
    figure(c, lx, fy, h, C.ink, { lean: -0.32 - R.jerk * 0.15 });
    figure(c, gx, fy, h, C.ink, { lean: 0.32, hollow: true });
    c.font = `600 10px ${MONO}`; c.fillStyle = C.ink; c.fillText(`YOU · ${String(R.num).padStart(3, '0')}`, lx, fy + 18); c.fillStyle = C.mute; c.fillText(String(R.ghost).toUpperCase(), gx, fy + 18);
    const f = st.idle ? 1 : st.frac; c.fillStyle = C.red; c.fillRect(cx - (W * 0.4) * f, H * 0.12, W * 0.8 * f, 2);
  });
  return Object.assign(ctl, { name: 'tug', rope(p) { R.pos = p; }, question() {}, right(fast = 0.5) { R.jerk = 1; st.kick = 3 + fast * 6; }, wrong() { st.kick = 10; return new Promise((r) => setTimeout(r, 700)); } });
};

// THE ELEVATOR between floors: doors shut, the shaft lines rush past, doors open on a harder floor
Scenes.elevator = (cv, o = {}) => {
  const E = { t0: performance.now(), rideT: 0 };
  const { st, ctl } = base(cv, (c, W, H, dt, now, st) => {
    const t = (now - E.t0) / 1000;
    c.fillStyle = C.paper; c.fillRect(-30, -30, W + 60, H + 60);
    const cw = Math.min(W * 0.6, 260), ch = Math.min(H * 0.55, 420), cx = W / 2, top = H * 0.2, x0 = cx - cw / 2;
    // inside the car
    c.fillStyle = C.shade; c.fillRect(x0, top, cw, ch);
    const ride = E.rideT ? (now - E.rideT) / 1000 : 0, speed = E.rideT ? Math.min(1, ride * 2) * (ride > 1.15 ? Math.max(0, 1 - (ride - 1.15) * 3) : 1) : 0;
    if (speed > 0) { c.save(); c.beginPath(); c.rect(x0, top, cw, ch); c.clip(); c.fillStyle = C.ink; for (let k = 0; k < 14; k++) { const yy = top + ((k * 53 + ride * 2200) % (ch + 60)) - 30; c.globalAlpha = 0.15 + 0.5 * speed; c.fillRect(x0, yy, cw, 1 + speed * 2); } c.restore(); c.globalAlpha = 1; }
    figure(c, cx, top + ch, ch * 0.5, C.ink, { alpha: 0.9 });
    // the doors: closed during the ride, open before and after
    let shut = ease(t / 0.4);
    if (E.rideT && ride > 1.3) shut = 1 - ease((ride - 1.3) / 0.45);
    const dwid = (cw / 2) * shut;
    c.fillStyle = C.ink; c.fillRect(x0, top, dwid, ch); c.fillRect(x0 + cw - dwid, top, dwid, ch);
    if (shut > 0.98) { c.fillStyle = C.red; c.fillRect(cx - 0.5, top, 1, ch); }
    c.strokeStyle = C.ink; c.lineWidth = 2; c.strokeRect(x0 - 8, top - 8, cw + 16, ch + 8);
    c.fillStyle = C.ink; c.fillRect(-30, top + ch, W + 60, 1);
    // the counter: a red bar climbing beside the car
    const lvl = Math.min(1, ride / 1.2); c.fillStyle = C.red; c.fillRect(x0 + cw + 22, top + ch - ch * (0.15 + 0.85 * lvl), 3, ch * (0.15 + 0.85 * lvl));
    c.fillStyle = C.ink; for (let k = 0; k <= 4; k++) c.fillRect(x0 + cw + 18, top + (ch * k) / 4, 11, 1);
  });
  return Object.assign(ctl, { name: 'elevator', question() {}, right() { E.rideT = performance.now(); st.kick = 2; }, wrong() { return Promise.resolve(); } });
};
