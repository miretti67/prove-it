// Swappable game scenes drawn on a canvas. Same interface for both:
//   scene.setFrac(f)  0..1 time left        scene.question({event})  new question / new door
//   scene.right(fast) fast 0..1              scene.wrong() -> Promise (door slam / floor gives way)
//   scene.setMode({surge, glitch})           scene.idle(bool) attract mode for the title screen
// Scenes: elevator (default), corridor, chamber.
(function () {
  const TAU = Math.PI * 2;
  function base(canvas, opts) {
    const ctx = canvas.getContext('2d');
    const st = { W: 0, H: 0, dpr: 1, frac: 1, speed: 1, boost: 0, z: 0, t: 0, surge: false, glitch: false, idle: false, num: opts.num || 0, fall: 0, falling: false, crack: 0, kick: 0, trail: [] };
    function resize() {
      const r = canvas.getBoundingClientRect(); st.dpr = Math.min(2, window.devicePixelRatio || 1);
      st.W = Math.max(10, r.width); st.H = Math.max(10, r.height);
      canvas.width = st.W * st.dpr; canvas.height = st.H * st.dpr; ctx.setTransform(st.dpr, 0, 0, st.dpr, 0, 0);
    }
    resize(); const ro = new ResizeObserver(resize); ro.observe(canvas);
    return { ctx, st, ro };
  }
  // the runner: a silhouette seen from behind with the player number on its back
  function drawRunner(ctx, x, y, h, phase, num, alpha = 1, freeze = false, surge = false) {
    ctx.save(); ctx.globalAlpha = alpha; ctx.translate(x, y);
    const s = h / 100; ctx.scale(s, s);
    const sw = freeze ? 0 : Math.sin(phase), bob = freeze ? 0 : Math.abs(Math.cos(phase)) * 3;
    ctx.translate(0, -bob);
    const body = '#07090b', rim = surge ? 'rgba(255,200,80,.9)' : 'rgba(150,220,255,.55)';
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const limb = (x1, y1, x2, y2, x3, y3, w) => { ctx.lineWidth = w; ctx.strokeStyle = rim; ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.lineTo(x3, y3); ctx.stroke(); ctx.lineWidth = w - 3; ctx.strokeStyle = body; ctx.stroke(); };
    // legs (back view: alternating lift)
    limb(-8, -42, -10 + sw * 4, -22 - Math.max(0, sw) * 8, -10 + sw * 2, -2 - Math.max(0, sw) * 10, 13);
    limb(8, -42, 10 - sw * 4, -22 - Math.max(0, -sw) * 8, 10 - sw * 2, -2 - Math.max(0, -sw) * 10, 13);
    // arms
    limb(-17, -78, -24 - sw * 3, -60 + sw * 8, -20 - sw * 2, -46 + sw * 10, 10);
    limb(17, -78, 24 + sw * 3, -60 - sw * 8, 20 + sw * 2, -46 - sw * 10, 10);
    // torso
    ctx.fillStyle = body; ctx.strokeStyle = rim; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.roundRect(-19, -84, 38, 46, 12); ctx.fill(); ctx.stroke();
    // head
    ctx.beginPath(); ctx.arc(0, -96, 11, 0, TAU); ctx.fill(); ctx.stroke();
    // number on the back
    ctx.fillStyle = surge ? '#ffd166' : '#e9eef2'; ctx.font = '800 15px "JetBrains Mono", monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(num).padStart(3, '0'), 0, -63);
    ctx.restore();
  }

  function corridor(canvas, opts = {}) {
    const { ctx, st, ro } = base(canvas, opts);
    const N = 14; // light ribs
    const door = { d: 6, open: 0, target: 0, slam: 0 };
    let raf, last = performance.now(), wrongResolve = null;
    function proj(d) { // depth -> scale; d=0 at camera plane
      return 1 / (0.35 + d * 0.42);
    }
    function frame(now) {
      const dt = Math.min(0.05, (now - last) / 1000); last = now; st.t += dt;
      const moving = !st.falling;
      const sp = (st.idle ? 1.1 : st.speed) + st.boost;
      st.boost *= Math.pow(0.25, dt);
      if (moving && !st.glitch) st.z += dt * sp * 1.6;
      // door approaches until it is 2.4 ahead, unless it is open and we run through it
      if (door.open > 0.95) door.d -= dt * sp * 4; else door.d = Math.max(3.4, door.d - dt * sp * 3);
      if (door.d < 0.2) { door.d = 9; door.open = 0; door.target = 0; }
      door.open += (door.target - door.open) * Math.min(1, dt * (door.target ? 14 : 30));
      st.kick *= Math.pow(0.02, dt);
      draw();
      raf = requestAnimationFrame(frame);
    }
    function draw() {
      const { W, H } = st; const vx = W / 2, vy = H * 0.42;
      ctx.save();
      if (st.kick > 0.5) ctx.translate(0, -st.kick);
      ctx.fillStyle = '#020304'; ctx.fillRect(0, -20, W, H + 40);
      const lit = st.idle ? 1 : st.frac;
      const gold = st.surge;
      // walls / floor / ceiling: draw rib bands from far to near
      for (let k = N; k >= 0; k--) {
        const d0 = k + 1 - (st.z % 1), d1 = d0 + 1;
        const s0 = proj(d0), s1 = proj(d1);
        const hw0 = W * 0.62 * s0, hh0 = H * 0.55 * s0, hw1 = W * 0.62 * s1, hh1 = H * 0.55 * s1;
        // ribs near the camera go dark first: the darkness behind you is the clock
        const order = 1 - k / N; // near = 1
        const on = st.glitch ? 1 : order <= lit * 1.05 + 0.02 ? 1 : 0;
        const fog = Math.max(0, 1 - d0 / (N + 1));
        const L = on * (0.25 + 0.75 * fog);
        const wall = gold ? [80, 60, 16] : [30, 42, 54];
        const c = (m) => `rgb(${(wall[0] * L * m) | 0},${(wall[1] * L * m) | 0},${(wall[2] * L * m) | 0})`;
        // floor
        ctx.fillStyle = c(1.3); ctx.beginPath(); ctx.moveTo(vx - hw0, vy + hh0); ctx.lineTo(vx + hw0, vy + hh0); ctx.lineTo(vx + hw1, vy + hh1); ctx.lineTo(vx - hw1, vy + hh1); ctx.fill();
        // ceiling
        ctx.fillStyle = c(0.7); ctx.beginPath(); ctx.moveTo(vx - hw0, vy - hh0); ctx.lineTo(vx + hw0, vy - hh0); ctx.lineTo(vx + hw1, vy - hh1); ctx.lineTo(vx - hw1, vy - hh1); ctx.fill();
        // walls
        ctx.fillStyle = c(1); ctx.beginPath(); ctx.moveTo(vx - hw0, vy - hh0); ctx.lineTo(vx - hw1, vy - hh1); ctx.lineTo(vx - hw1, vy + hh1); ctx.lineTo(vx - hw0, vy + hh0); ctx.fill();
        ctx.beginPath(); ctx.moveTo(vx + hw0, vy - hh0); ctx.lineTo(vx + hw1, vy - hh1); ctx.lineTo(vx + hw1, vy + hh1); ctx.lineTo(vx + hw0, vy + hh0); ctx.fill();
        // rib frame
        ctx.strokeStyle = on ? (gold ? `rgba(255,200,90,${0.35 * fog})` : `rgba(140,200,230,${0.22 * fog})`) : 'rgba(30,30,30,.4)';
        ctx.lineWidth = Math.max(1, 3 * s0); ctx.strokeRect(vx - hw0, vy - hh0, hw0 * 2, hh0 * 2);
        // ceiling light
        if (on) {
          const lw = hw0 * 0.35, ly = vy - hh0 * 0.96;
          ctx.fillStyle = gold ? `rgba(255,214,120,${0.9 * fog})` : `rgba(220,240,255,${0.85 * fog})`;
          ctx.shadowColor = gold ? '#ffcc55' : '#bfe6ff'; ctx.shadowBlur = 18 * s0;
          ctx.fillRect(vx - lw / 2, ly, lw, Math.max(1.5, 5 * s0)); ctx.shadowBlur = 0;
        }
      }
      // the closing door ahead
      const ds = proj(door.d); const dw = W * 0.62 * ds, dh = H * 0.55 * ds;
      if (door.d < 9) {
        const gap = door.open;
        const pw = dw * (1 - gap);
        ctx.fillStyle = gold ? '#3a2a08' : '#0d1318';
        ctx.fillRect(vx - dw, vy - dh, pw, dh * 2); ctx.fillRect(vx + dw - pw, vy - dh, pw, dh * 2);
        ctx.strokeStyle = gold ? 'rgba(255,200,90,.7)' : 'rgba(160,210,240,.5)'; ctx.lineWidth = Math.max(1, 2 * ds);
        ctx.strokeRect(vx - dw, vy - dh, pw, dh * 2); ctx.strokeRect(vx + dw - pw, vy - dh, pw, dh * 2);
        // light leaking through the gap
        const gw = Math.max(0, dw * 2 - pw * 2);
        if (gw > 1) { const g = ctx.createLinearGradient(vx - gw / 2, 0, vx + gw / 2, 0); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.5, gold ? 'rgba(255,220,140,.5)' : 'rgba(220,240,255,.35)'); g.addColorStop(1, 'rgba(255,255,255,0)'); ctx.fillStyle = g; ctx.fillRect(vx - gw / 2, vy - dh, gw, dh * 2); }
        if (door.slam > 0) { ctx.fillStyle = `rgba(255,80,60,${door.slam * 0.4})`; ctx.fillRect(vx - dw, vy - dh, dw * 2, dh * 2); door.slam *= 0.92; }
      }
      // speed lines
      const sp = st.speed + st.boost;
      if (sp > 1.5 || gold) {
        ctx.strokeStyle = gold ? 'rgba(255,210,120,.35)' : 'rgba(200,230,255,.18)'; ctx.lineWidth = 1.5;
        for (let i = 0; i < 18; i++) { const a = (i / 18) * TAU + st.t * 0.3; const r0 = 40 + ((st.t * 400 + i * 97) % 220); ctx.beginPath(); ctx.moveTo(vx + Math.cos(a) * r0, vy + Math.sin(a) * r0 * 0.6); ctx.lineTo(vx + Math.cos(a) * (r0 + 40), vy + Math.sin(a) * (r0 + 40) * 0.6); ctx.stroke(); }
      }
      // floor crack + fall
      const rx = vx, ry = H * 0.97 + st.fall * H * 0.5, rh = H * 0.5 * (1 - st.fall * 0.6);
      if (st.crack > 0) {
        ctx.strokeStyle = `rgba(255,255,255,${0.8})`; ctx.lineWidth = 2;
        const R = st.crack * W * 0.45;
        for (let i = 0; i < 9; i++) { const a = Math.PI + (i / 8) * Math.PI; let x = rx, y = H * 0.95; ctx.beginPath(); ctx.moveTo(x, y); for (let j = 1; j <= 4; j++) { x = rx + Math.cos(a + Math.sin(i * 7 + j) * 0.3) * R * j / 4; y = H * 0.95 + Math.sin(a) * R * 0.35 * j / 4; ctx.lineTo(x, y); } ctx.stroke(); }
        if (st.falling) { ctx.fillStyle = `rgba(0,0,0,${Math.min(1, st.fall * 1.4)})`; ctx.beginPath(); ctx.ellipse(rx, H * 0.95, R * 0.6, R * 0.16, 0, 0, TAU); ctx.fill(); }
      }
      // afterimage trail when fast
      const phase = st.z * 7;
      if (st.boost > 0.4) for (let i = 3; i >= 1; i--) drawRunner(ctx, rx, ry + i * 7 * st.boost, rh * (1 + i * 0.05), phase - i * 0.5, st.num, 0.12 * st.boost, false, gold);
      if (st.fall < 1) drawRunner(ctx, rx, ry, rh, phase, st.num, 1 - st.fall, st.glitch || st.falling, gold);
      // darkness creeping in from behind (global dim + vignette)
      const dark = st.idle ? 0.15 : (1 - lit) * 0.6;
      const vg = ctx.createRadialGradient(vx, vy, H * 0.1, vx, vy, H * 0.95);
      vg.addColorStop(0, `rgba(0,0,0,${dark * 0.4})`); vg.addColorStop(1, `rgba(0,0,0,${0.55 + dark * 0.45})`);
      ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
      if (gold) { ctx.fillStyle = 'rgba(255,190,60,.08)'; ctx.fillRect(0, 0, W, H); }
      ctx.restore();
      if (st.glitch && Math.random() < 0.25) { // glitch slices
        const y = Math.random() * H, h = 4 + Math.random() * 18, dx = (Math.random() - 0.5) * 30;
        ctx.drawImage(canvas, 0, y * st.dpr, W * st.dpr, h * st.dpr, dx, y, W, h);
        ctx.fillStyle = 'rgba(80,255,220,.12)'; ctx.fillRect(0, y, W, h);
      }
    }
    raf = requestAnimationFrame(frame);
    return {
      name: 'corridor',
      setFrac(f) { st.frac = f; },
      setMode(m) { Object.assign(st, m); },
      idle(b) { st.idle = b; },
      question() { st.fall = 0; st.falling = false; st.crack = 0; door.target = 0; if (door.d < 3.5 && door.open > 0.5) door.d = 9; },
      right(fast = 0.5) { door.target = 1; st.boost = 1 + fast * 1.8; st.speed = Math.min(2.2, st.speed + 0.12); st.kick = 6 + fast * 14; },
      wrong() {
        return new Promise((res) => {
          door.target = 0; door.open = 0; door.slam = 1; st.boost = 0;
          const t0 = performance.now();
          const step = () => { const e = (performance.now() - t0) / 1000; st.crack = Math.min(1, e * 2.2); if (e > 0.45) { st.falling = true; st.fall = Math.min(1, (e - 0.45) * 1.6); } if (e < 1.2) requestAnimationFrame(step); else res(); };
          step();
        });
      },
      destroy() { cancelAnimationFrame(raf); ro.disconnect(); },
    };
  }

  // alternative: a dark test chamber. walls close in, a scanner sweeps the floor, the floor cracks on a miss
  function chamber(canvas, opts = {}) {
    const { ctx, st, ro } = base(canvas, opts);
    let raf, last = performance.now(), snap = 0;
    function frame(now) {
      const dt = Math.min(0.05, (now - last) / 1000); last = now; st.t += dt; snap *= Math.pow(0.05, dt); st.kick *= Math.pow(0.02, dt);
      const { W, H } = st; const lit = st.idle ? 1 : st.frac;
      ctx.save(); if (st.kick > 0.5) ctx.translate(0, -st.kick);
      ctx.fillStyle = '#030405'; ctx.fillRect(0, -20, W, H + 40);
      const close = (1 - lit) * 0.38 - snap * 0.1; const wl = W * Math.max(0, close);
      const gold = st.surge;
      // back wall + floor grid
      ctx.fillStyle = gold ? '#2a1f08' : '#0b1015'; ctx.fillRect(wl, 0, W - wl * 2, H * 0.62);
      ctx.fillStyle = gold ? '#1d1505' : '#080c10'; ctx.fillRect(0, H * 0.62, W, H);
      ctx.strokeStyle = gold ? 'rgba(255,200,90,.15)' : 'rgba(120,180,210,.1)'; ctx.lineWidth = 1;
      for (let i = 0; i < 12; i++) { const y = H * 0.62 + (i * i) * 2.2; ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
      // scanner sweep
      if (!st.glitch) { const sx = (Math.sin(st.t * 1.8) * 0.5 + 0.5) * W; const g = ctx.createLinearGradient(sx - 40, 0, sx + 40, 0); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.5, gold ? 'rgba(255,200,80,.35)' : 'rgba(255,70,70,.3)'); g.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = g; ctx.fillRect(sx - 40, H * 0.62, 80, H); }
      // closing walls
      ctx.fillStyle = '#11171c'; ctx.fillRect(0, 0, wl, H); ctx.fillRect(W - wl, 0, wl, H);
      ctx.fillStyle = 'rgba(255,90,60,.6)'; ctx.fillRect(wl - 3, 0, 3, H); ctx.fillRect(W - wl, 0, 3, H);
      // crack
      if (st.crack > 0) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI; ctx.beginPath(); ctx.moveTo(W / 2, H * 0.92); ctx.lineTo(W / 2 + Math.cos(a) * W * 0.4 * st.crack, H * 0.92 - Math.sin(a) * 30 * st.crack); ctx.stroke(); } }
      if (st.fall < 1) drawRunner(ctx, W / 2, H * 0.95 + st.fall * H * 0.5, H * 0.5, st.t * 2, st.num, 1 - st.fall, true, gold);
      const vg = ctx.createRadialGradient(W / 2, H / 2, H * 0.1, W / 2, H / 2, H); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, `rgba(0,0,0,${0.5 + (1 - lit) * 0.4})`); ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
      ctx.restore();
      raf = requestAnimationFrame(frame);
    }
    raf = requestAnimationFrame(frame);
    return {
      name: 'chamber', setFrac(f) { st.frac = f; }, setMode(m) { Object.assign(st, m); }, idle(b) { st.idle = b; },
      question() { st.fall = 0; st.falling = false; st.crack = 0; },
      right(fast = 0.5) { snap = 1; st.kick = 6 + fast * 14; },
      wrong() { return new Promise((res) => { const t0 = performance.now(); const step = () => { const e = (performance.now() - t0) / 1000; st.crack = Math.min(1, e * 2.5); if (e > 0.4) st.fall = Math.min(1, (e - 0.4) * 1.6); if (e < 1.2) requestAnimationFrame(step); else res(); }; step(); }); },
      destroy() { cancelAnimationFrame(raf); ro.disconnect(); },
    };
  }

  // elevator climb: the player stands in a lift. each right answer is a floor up; a miss snaps the cable
  function elevator(canvas, opts = {}) {
    const { ctx, st, ro } = base(canvas, opts);
    const L = { floor: opts.floor || 1, scroll: 0, vel: 0, rise: 0, door: 1, doorT: 1, drop: 0, dropV: 0, snapped: false, flicker: 0, sparks: [] };
    let raf, last = performance.now();
    function frame(now) {
      const dt = Math.min(0.05, (now - last) / 1000); last = now; st.t += dt;
      // rise: scroll the shaft down while the car "goes up"
      if (st.idle) L.scroll += dt * 0.35;
      if (L.rise > 0) { const step = Math.min(L.rise, dt * (1.6 + st.boost * 1.2)); L.scroll += step; L.rise -= step; if (L.rise <= 0.001) { L.rise = 0; L.doorT = 1; } }
      L.door += (L.doorT - L.door) * Math.min(1, dt * 12);
      st.boost *= Math.pow(0.3, dt); st.kick *= Math.pow(0.02, dt);
      if (L.snapped) { L.dropV += dt * 2.6; L.drop += L.dropV * dt; }
      L.flicker = Math.max(0, L.flicker - dt);
      draw(); raf = requestAnimationFrame(frame);
    }
    function draw() {
      const { W, H } = st; const gold = st.surge; const lit = st.idle ? 1 : st.glitch ? 1 : st.frac;
      ctx.save(); if (st.kick > 0.5) ctx.translate(0, st.kick * 0.6);
      ctx.fillStyle = gold ? '#120c02' : '#030506'; ctx.fillRect(0, -20, W, H + 40);
      const FH = H * 0.62; // one floor in pixels
      const off = (L.scroll * FH) % FH;
      const carW = Math.min(W * 0.46, H * 0.55), carH = H * 0.6, carX = W / 2 - carW / 2, carY = H * 0.24 + L.drop * H;
      // shaft rails
      ctx.fillStyle = gold ? '#3a2a08' : '#0d1419'; ctx.fillRect(W * 0.12, 0, 8, H); ctx.fillRect(W * 0.88 - 8, 0, 8, H);
      // floor slabs scrolling past, with numbers; lamps above you go out floor by floor (the clock)
      const base = Math.floor(L.scroll);
      for (let k = -1; k < 4; k++) {
        const y = carY + carH + 6 - (k + 1) * FH + off + (L.drop * H) * -1 * 0; // slab under floor (base+k+1)
        const fl = L.floor - 1 + (k + 1) - Math.floor(L.scroll - base);
        ctx.fillStyle = gold ? '#4a360c' : '#141c22'; ctx.fillRect(0, y, W, 10);
        ctx.fillStyle = gold ? 'rgba(255,210,120,.55)' : 'rgba(170,200,220,.35)'; ctx.font = '800 12px "JetBrains Mono", monospace'; ctx.textAlign = 'left';
        if (fl > 0) ctx.fillText(`F${fl}`, 8, y - 6);
      }
      // lamps column above the car: top ones die first
      const N = 8; const litN = Math.ceil(lit * N);
      for (let i = 0; i < N; i++) {
        const y = carY - 14 - i * ((carY - 6) / N) ; if (y < 2) continue;
        const on = (i < litN) && !(L.flicker > 0 && Math.random() < 0.5);
        ctx.fillStyle = on ? (gold ? '#ffd27a' : '#dff3ff') : '#1a1f24';
        if (on) { ctx.shadowColor = gold ? '#ffbf47' : '#bfe6ff'; ctx.shadowBlur = 12; }
        ctx.beginPath(); ctx.arc(W * 0.88 - 22, y, 4, 0, TAU); ctx.fill(); ctx.beginPath(); ctx.arc(W * 0.12 + 22, y, 4, 0, TAU); ctx.fill(); ctx.shadowBlur = 0;
      }
      // speed lines while rising
      if (L.rise > 0 || st.idle || gold) {
        ctx.strokeStyle = gold ? 'rgba(255,210,120,.35)' : 'rgba(200,230,255,.2)'; ctx.lineWidth = 1.5;
        for (let i = 0; i < 14; i++) { const x = ((i * 73) % W); const y0 = ((st.t * 900 + i * 131) % (H + 80)) - 40; ctx.beginPath(); ctx.moveTo(x, y0); ctx.lineTo(x, y0 + 30 + st.boost * 30); ctx.stroke(); }
      }
      // cable
      ctx.strokeStyle = '#6b7780'; ctx.lineWidth = 3;
      if (!L.snapped) { ctx.beginPath(); ctx.moveTo(W / 2, 0); ctx.lineTo(W / 2, carY); ctx.stroke(); }
      else { ctx.beginPath(); ctx.moveTo(W / 2, 0); ctx.lineTo(W / 2 + 6, carY * 0.25 - L.drop * 30); ctx.stroke(); }
      for (const p of L.sparks) { p.x += p.vx; p.y += p.vy; p.vy += 0.4; p.l -= 1; ctx.fillStyle = `rgba(255,${180 + (p.l % 60)},80,${p.l / 30})`; ctx.fillRect(p.x, p.y, 2, 2); }
      L.sparks = L.sparks.filter((p) => p.l > 0);
      // the car
      const flick = L.flicker > 0 && Math.random() < 0.55;
      ctx.fillStyle = gold ? '#2a1d06' : '#0b1116'; ctx.strokeStyle = gold ? '#ffcf6a' : '#5f7a8c'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.roundRect(carX - 6, carY - 6, carW + 12, carH + 12, 8); ctx.fill(); ctx.stroke();
      // interior light
      const inside = ctx.createLinearGradient(0, carY, 0, carY + carH);
      const glow = flick ? 0.05 : 0.25 + 0.6 * lit;
      inside.addColorStop(0, gold ? `rgba(255,205,110,${glow})` : `rgba(210,235,255,${glow * 0.8})`); inside.addColorStop(1, `rgba(10,14,18,${0.9})`);
      ctx.fillStyle = inside; ctx.fillRect(carX, carY, carW, carH);
      // the player
      drawRunner(ctx, W / 2, carY + carH - 4, carH * 0.78, 0, st.num, 1, true, gold);
      // doors
      const dw = (carW / 2) * (1 - L.door);
      ctx.fillStyle = gold ? 'rgba(90,65,15,.92)' : 'rgba(28,38,46,.94)';
      ctx.fillRect(carX, carY, dw, carH); ctx.fillRect(carX + carW - dw, carY, dw, carH);
      ctx.strokeStyle = 'rgba(160,200,225,.4)'; ctx.lineWidth = 1; if (dw > 2) { ctx.strokeRect(carX, carY, dw, carH); ctx.strokeRect(carX + carW - dw, carY, dw, carH); }
      // floor display
      ctx.fillStyle = '#05080a'; ctx.fillRect(W / 2 - 34, carY - 30, 68, 20);
      ctx.fillStyle = L.snapped ? '#ff5a4a' : gold ? '#ffd27a' : '#ff8a4a'; ctx.font = '800 14px "JetBrains Mono", monospace'; ctx.textAlign = 'center';
      ctx.fillText(L.snapped ? '▼ ▼ ▼' : `▲ ${String(L.floor).padStart(2, '0')}`, W / 2, carY - 15);
      // darkness from above + vignette
      const dark = st.idle ? 0.1 : (1 - lit);
      const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, `rgba(0,0,0,${0.35 + dark * 0.6})`); g.addColorStop(0.6, `rgba(0,0,0,${dark * 0.35})`); g.addColorStop(1, 'rgba(0,0,0,.5)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      if (flick) { ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fillRect(0, 0, W, H); }
      if (gold) { ctx.fillStyle = 'rgba(255,190,60,.07)'; ctx.fillRect(0, 0, W, H); }
      ctx.restore();
      if (st.glitch && Math.random() < 0.25) { const y = Math.random() * H, h = 4 + Math.random() * 18, dx = (Math.random() - 0.5) * 30; ctx.drawImage(canvas, 0, y * st.dpr, W * st.dpr, h * st.dpr, dx, y, W, h); ctx.fillStyle = 'rgba(80,255,220,.12)'; ctx.fillRect(0, y, W, h); }
    }
    raf = requestAnimationFrame(frame);
    return {
      name: 'elevator',
      setFrac(f) { st.frac = f; }, setMode(m) { Object.assign(st, m); }, idle(b) { st.idle = b; },
      setFloor(n) { L.floor = n; },
      question() { L.snapped = false; L.drop = 0; L.dropV = 0; L.doorT = 1; },
      right(fast = 0.5) { L.doorT = 0; st.boost = 0.6 + fast * 1.6; st.kick = 5 + fast * 12; setTimeout(() => { L.rise += 1; L.floor += 1; }, 140); },
      wrong() {
        return new Promise((res) => {
          L.flicker = 0.55; L.doorT = 0;
          setTimeout(() => { L.snapped = true; for (let i = 0; i < 40; i++) L.sparks.push({ x: st.W / 2, y: (st.H * 0.24) * 0.6, vx: (Math.random() - 0.5) * 6, vy: -Math.random() * 4, l: 20 + Math.random() * 20 }); }, 520);
          setTimeout(res, 1500);
        });
      },
      destroy() { cancelAnimationFrame(raf); ro.disconnect(); },
    };
  }
  window.Scenes = { corridor, chamber, elevator };
})();
