// Prove It client. Plain JS, phone first.
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pad = (n) => String(n).padStart(3, '0');
const roman = (n) => (typeof ROMAN === 'function' ? ROMAN(n) : String(n));
const KIND = { anime: 'Anime', movie: 'Film', film: 'Film', show: 'Show', tv: 'Show', book: 'Book', title: 'Title' };
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const api = async (p, body) => {
  const r = await fetch('/api/' + p, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {});
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.error || 'something broke'), { data: j, status: r.status });
  return j;
};
const qs0 = new URLSearchParams(location.search);
const S = { me: null, tier: localStorage.getItem('pi-tier') || 'fan', src: null, catalog: null, scene: qs0.get('scene') || localStorage.getItem('pi-scene') || null };
if (qs0.get('scene')) localStorage.setItem('pi-scene', qs0.get('scene'));
function show(id) { $$('.screen').forEach((s) => s.classList.toggle('active', s.id === id)); document.body.classList.toggle('playing', id === 's-game'); window.scrollTo(0, 0); }
function toast(t, ms = 2400) { const el = $('#toast'); el.textContent = t; el.classList.remove('hidden'); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.add('hidden'), ms); }
const buzz = (p) => { try { navigator.vibrate && navigator.vibrate(p); } catch {} };

// ---------- sound: all synthesized ----------
const Snd = {
  ctx: null, on: true, drone: null,
  init() { if (!this.ctx) { try { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch {} } if (this.ctx?.state === 'suspended') this.ctx.resume(); },
  tone(f, d, type = 'sine', g = 0.2, when = 0, slide) {
    if (!this.ctx || !this.on) return; const t = this.ctx.currentTime + when;
    const o = this.ctx.createOscillator(), v = this.ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t); if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + d);
    v.gain.setValueAtTime(g, t); v.gain.exponentialRampToValueAtTime(0.0001, t + d);
    o.connect(v).connect(this.ctx.destination); o.start(t); o.stop(t + d + 0.02);
  },
  noise(d, g = 0.4, hp = 400, sweep) {
    if (!this.ctx || !this.on) return; const t = this.ctx.currentTime;
    const b = this.ctx.createBuffer(1, Math.max(1, this.ctx.sampleRate * d), this.ctx.sampleRate), ch = b.getChannelData(0);
    for (let i = 0; i < ch.length; i++) ch[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / ch.length, 2);
    const s = this.ctx.createBufferSource(), f = this.ctx.createBiquadFilter(), v = this.ctx.createGain();
    f.type = sweep ? 'bandpass' : 'highpass'; f.frequency.setValueAtTime(hp, t); if (sweep) f.frequency.exponentialRampToValueAtTime(sweep, t + d);
    v.gain.value = g; s.buffer = b; s.connect(f).connect(v).connect(this.ctx.destination); s.start(t);
  },
  droneStart() {
    if (!this.ctx || !this.on || this.drone) return;
    const o = this.ctx.createOscillator(), o2 = this.ctx.createOscillator(), v = this.ctx.createGain(), f = this.ctx.createBiquadFilter();
    o.type = 'sawtooth'; o2.type = 'sine'; o.frequency.value = 55; o2.frequency.value = 55.7; f.type = 'lowpass'; f.frequency.value = 300; v.gain.value = 0.0001;
    o.connect(f); o2.connect(f); f.connect(v).connect(this.ctx.destination); o.start(); o2.start();
    this.drone = { o, o2, v, f };
  },
  droneSet(frac) { // rises as time drains
    if (!this.drone) return; const t = this.ctx.currentTime, k = 1 - frac;
    this.drone.o.frequency.setTargetAtTime(55 + k * 70, t, 0.1); this.drone.o2.frequency.setTargetAtTime(55.7 + k * 72, t, 0.1);
    this.drone.f.frequency.setTargetAtTime(250 + k * 900, t, 0.1); this.drone.v.gain.setTargetAtTime(0.03 + k * 0.07, t, 0.1);
  },
  droneStop() { if (!this.drone) return; const d = this.drone; this.drone = null; d.v.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.01); setTimeout(() => { try { d.o.stop(); d.o2.stop(); } catch {} }, 120); },
  tick(urgent) { this.tone(urgent ? 1700 : 1100, 0.025, 'square', urgent ? 0.05 : 0.03); },
  heart() { this.tone(62, 0.12, 'sine', 0.5); this.tone(55, 0.14, 'sine', 0.4, 0.17); },
  right(streak = 0) { this.tone(2400, 0.02, 'square', 0.08); this.noise(0.28, 0.25, 600, 4000); this.tone(440 * Math.pow(2, Math.min(streak, 14) / 12), 0.25, 'triangle', 0.1, 0.05); },
  wrong() { this.noise(0.25, 0.6, 1800); this.tone(48, 1.1, 'sine', 0.7, 0.02, 30); this.tone(96, 0.4, 'sawtooth', 0.12, 0.02, 40); },
  slam() { this.tone(70, 0.3, 'square', 0.3, 0, 40); this.noise(0.15, 0.5, 200); },
  surge() { [392, 523, 659, 784].forEach((f, i) => this.tone(f, 0.18, 'triangle', 0.09, i * 0.07)); },
  win() { [523, 659, 784, 1047, 1319].forEach((f, i) => this.tone(f, 0.22, 'triangle', 0.1, i * 0.1)); },
  speak(t) { try { if (!this.on || !window.speechSynthesis) return; const u = new SpeechSynthesisUtterance(t); u.rate = 1.02; u.pitch = 0.55; u.volume = 0.9; speechSynthesis.cancel(); speechSynthesis.speak(u); } catch {} },
};
document.addEventListener('pointerdown', () => Snd.init(), { passive: true });

// ---------- game master intercom ----------
let icT;
function intercom(text, { speak = true, ms = 2600 } = {}) {
  const el = $('#intercom'), t = $('#intercom-t'); if (!el) return;
  clearTimeout(icT); t.textContent = ''; el.classList.add('on');
  let i = 0; const type = () => { t.textContent = text.slice(0, ++i); if (i < text.length) icT = setTimeout(type, 18); else icT = setTimeout(() => el.classList.remove('on'), ms); };
  type(); if (speak) Snd.speak(text);
}

// ---------- boot ----------
let titleScene;
async function boot() {
  const pid = localStorage.getItem('pi-pid');
  if (qs0.get('end')) return showEnd();
  if (pid) { try { S.me = await api('player/' + pid); } catch { localStorage.removeItem('pi-pid'); } }
  S.catalog = await api('catalog').catch(() => ({ titles: [] }));
  S.health = await api('health').catch(() => null);
  if (!S.scene) S.scene = S.health?.scene || 'corridor';
  renderTiles();
  if (!S.me) {
    show('s-title');
    titleScene = Scenes.corridor(document.getElementById('title-canvas'), { num: 1 + Math.floor(Math.random() * 499) }); titleScene.idle(true);
    S.pendingPlay = qs0.get('play'); return;
  }
  await enterLobby();
  if (qs0.get('play')) openSource(qs0.get('play'));
}
function showEnd() {
  show('s-end'); const sc = Scenes.corridor(document.getElementById('end-canvas'), { num: 1 + Math.floor(Math.random() * 499) }); sc.idle(true);
  $('#end-url').textContent = location.host;
}
$('#btn-accept').onclick = async () => {
  Snd.init(); Snd.right(0);
  const name = $('#in-name').value.trim() || 'Player';
  try { S.me = await api('player', { name }); } catch (e) { return toast(e.message); }
  localStorage.setItem('pi-pid', S.me.id);
  buzz(30); titleScene?.destroy(); titleScene = null;
  toast(`You are Player ${pad(S.me.num)}.`);
  await enterLobby();
  if (S.pendingPlay) openSource(S.pendingPlay);
};
$('#in-name').addEventListener('keydown', (e) => e.key === 'Enter' && $('#btn-accept').click());

function renderMe() {
  const m = S.me;
  $('#me-badge .pn').textContent = pad(m.num); $('#me-name').textContent = m.name;
  $('#me-rank').textContent = m.rank; $('#me-streak').textContent = `streak ${m.streak}`;
}
async function enterLobby() {
  renderMe(); show('s-lobby'); loadDaily(); loadWall(); loadLog();
  api('health').then((h) => { $('#foot').innerHTML = `The game master lives on its own computer: Fly.io Sprite <b>${esc(h.sprite || '')}</b>. It remembers ${h.players} players. Questions come from its own bank or the ${esc(h.llm?.connector || 'model')}. <a href="?end=1">End card</a>`; }).catch(() => {});
}
const HOOKS = ['naruto', 'one piece', 'attack on titan', 'harry potter', 'star wars', 'death note', 'jujutsu kaisen', 'the dark knight'];
function renderTiles() {
  const t = S.catalog.titles || [];
  let n = 0;
  const tile = (x) => `<button class="row tile" data-sid="${x.id}"><span class="n">${String(++n).padStart(2, '0')}</span><span class="nm">${esc(x.title)}</span><span class="k">${KIND[x.kind] || esc(x.kind)}</span></button>`;
  $('#grid-anime').innerHTML = t.filter((x) => x.kind === 'anime').map(tile).join('');
  $('#grid-movie').innerHTML = t.filter((x) => x.kind !== 'anime').map(tile).join('');
  $$('.tile').forEach((b) => (b.onclick = () => openSource(b.dataset.sid)));
  let h = 0; clearInterval(renderTiles.iv);
  renderTiles.iv = setInterval(() => { h = (h + 1) % HOOKS.length; for (const id of ['#hook-title', '#title-hook']) { const el = $(id); if (el) el.textContent = HOOKS[h]; } }, 2200);
}
$('#tabs').onclick = (e) => {
  const b = e.target.closest('button'); if (!b) return;
  $$('#tabs button').forEach((x) => x.classList.toggle('on', x === b));
  ['fandom', 'study', 'article'].forEach((k) => $('#tab-' + k).classList.toggle('hidden', k !== b.dataset.tab));
};
$('#f-custom').onsubmit = async (e) => {
  e.preventDefault(); const title = $('#in-custom').value.trim(); if (!title) return;
  try { const v = await api('source/custom', { title, pid: S.me.id }); openSource(v.id); } catch (er) { toast(er.message); }
};
$('#st-file').onchange = () => { const f = $('#st-file').files[0]; $('#st-file-l').textContent = f ? `file: ${f.name}` : 'or upload a PDF or .txt (first 30 pages)'; if (f && !$('#st-title').value) $('#st-title').value = f.name.replace(/\.[^.]+$/, ''); };
$('#st-go').onclick = async () => {
  const btn = $('#st-go'); $('#st-err').textContent = '';
  const f = $('#st-file').files[0];
  const body = { pid: S.me.id, title: $('#st-title').value.trim() || 'My notes', text: $('#st-text').value };
  btn.disabled = true; btn.innerHTML = '<span class="spin"></span> Reading your notes…';
  try {
    if (f && !body.text.trim()) {
      if (f.type === 'application/pdf' || /\.pdf$/i.test(f.name)) {
        if (f.size > 11e6) throw new Error('that PDF is too big. paste the text instead.');
        const buf = new Uint8Array(await f.arrayBuffer()); let bin = '';
        for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
        body.pdfBase64 = btoa(bin);
      } else body.text = await f.text();
    }
    const v = await api('source/study', body); openSource(v.id);
  } catch (er) { $('#st-err').textContent = er.message; }
  btn.disabled = false; btn.textContent = 'Build my floors';
};
$('#ar-go').onclick = async () => {
  const btn = $('#ar-go'); $('#ar-err').textContent = '';
  btn.disabled = true; btn.innerHTML = '<span class="spin"></span> The game master is reading it…';
  try { const v = await api('source/article', { url: $('#ar-url').value.trim(), pid: S.me.id }); openSource(v.id); } catch (er) { $('#ar-err').textContent = er.message; }
  btn.disabled = false; btn.textContent = 'Open the article';
};
async function loadDaily() {
  try {
    const d = await api('daily?pid=' + S.me.id); S.daily = d;
    $('#gd-date').textContent = new Date(d.day + 'T12:00:00Z').toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
    $('#gd-title').textContent = d.title;
    if (d.mine) { $('#gd-sub').textContent = d.mine.dead ? `You fell at door ${d.mine.reached + 1} with ${d.mine.left} of 500 left. ${d.players} played.` : `You made it. ${d.mine.left} of 500 did. ${d.players} played.`; $('#gd-play').textContent = 'Share'; }
    else { $('#gd-sub').textContent = `Same ${d.n} doors for everyone today. ${d.players} played, ${d.survivors} made it.`; $('#gd-play').textContent = 'Play'; }
  } catch { $('#gd-title').textContent = 'Game Day'; }
}
$('#gd-play').onclick = () => { const d = S.daily; if (!d) return; if (d.mine) return share(dailyShareText(d.mine, d)); startRound({ daily: true }, { title: d.title, emoji: d.emoji }); };
const dailyShareText = (m, d) => `Prove It · Game Day ${d.day} · ${d.title}\nPlayer ${pad(S.me.num)} ${m.dead ? `fell at door ${m.reached + 1}. ${m.left} of 500 were still standing.` : `made it through. only ${m.left} of 500 did.`}\nyou know it? prove it.`;
async function loadLog() {
  try {
    const { log } = await api('log');
    const hh = (t) => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
    $('#glog').innerHTML = log.length ? log.slice(0, 8).map((x) => `<li class="${/discarded|busy/.test(x.m) ? 'hot' : ''}"><span class="t">${hh(x.t)}</span><span class="m">${esc(x.m)}</span></li>`).join('') : '<li><span class="t">--:--</span><span class="m">quiet. waiting for the first player.</span></li>';
    $('#glog-n').textContent = log.length ? `${log.length} entries` : '';
  } catch {}
}
async function loadWall() {
  try { const b = await api('board'); $('#wall').innerHTML = b.top.length ? b.top.slice(0, 8).map((p) => `<li><span class="n">${pad(p.num)}</span><span class="nm">${esc(p.name)}</span><span class="rk">${p.rank}</span><span class="x">${p.streak} · ${p.deaths}</span></li>`).join('') : '<li>Nobody yet.</li>'; } catch {}
}

// ---------- source ----------
async function openSource(sid) {
  try { const v = await api(`source/${sid}?pid=${S.me.id}&tier=${S.tier}`); S.src = v; renderSource(); show('s-source'); history.replaceState(null, '', '?play=' + sid); } catch (e) { toast(e.message); }
}
function renderSource() {
  const v = S.src;
  $('#src-emoji').textContent = { fandom: 'Fandom', study: 'Study', article: 'Article' }[v.arena] || 'Floors'; $('#src-title').textContent = v.title;
  $('#tiers').innerHTML = [['casual', 'casual'], ['fan', 'fan'], ['real', 'real one']].map(([k, l]) => `<button data-t="${k}" class="${S.tier === k ? 'on' : ''}">${l}</button>`).join('');
  $$('#tiers button').forEach((b) => (b.onclick = () => { S.tier = b.dataset.t; localStorage.setItem('pi-tier', S.tier); openSource(v.id); }));
  const note = $('#src-note'); note.textContent = v.note || ''; note.classList.toggle('hidden', !v.note);
  const rem = $('#src-remembers');
  if (v.killers?.length) { rem.innerHTML = `<span class="who">The Game Master</span><span>Last time ${esc(v.killers.map((k) => k.toLowerCase()).join(', '))} got you. It remembers.</span>`; rem.classList.remove('hidden'); } else rem.classList.add('hidden');
  $('#ladder').innerHTML = v.games.map((g) => {
    const st = g.locked ? 'Locked' : g.survived ? 'Cleared' : g.deaths ? `Fell ${g.deaths}×` : '<span class="red">Run &#8594;</span>';
    const extra = g.type === 'ice' && g.glassAt ? ` · back on panel ${g.glassAt + 1}` : '';
    return `<div class="card gcard ${g.locked ? 'locked' : ''} ${g.survived ? 'won' : ''}" data-k="${g.k}"><div class="gk">${roman(g.k)}</div><div style="min-width:0"><h4>${esc(g.name)}</h4><p><span class="rg">${esc(g.label)}</span>${extra}</p><p>${esc(g.blurb)}</p></div><div class="st">${st}</div></div>`;
  }).join('');
  $$('#ladder .gcard').forEach((c) => (c.onclick = () => {
    const g = v.games[c.dataset.k - 1];
    if (g.locked) { buzz(60); return toast(`Clear ${v.games[g.k - 2].name} first.`); }
    startRound({ sid: v.id, game: g.k, tier: S.tier }, v);
  }));
  const opts = v.units.map((u) => `<option value="${u.i}">${esc(u.name)}</option>`).join('');
  $('#rg-from').innerHTML = opts; $('#rg-to').innerHTML = opts; $('#rg-to').value = String(v.units.length - 1);
  $('#src-share').classList.toggle('hidden', !v.share);
  if (v.share) $('#share-embed').textContent = v.share.embed;
}
$('#rg-go').onclick = () => startRound({ sid: S.src.id, custom: true, from: +$('#rg-from').value, to: Math.max(+$('#rg-from').value, +$('#rg-to').value), tier: S.tier }, S.src);
$('#copy-embed').onclick = () => copy(S.src.share.embed, 'Badge copied');
$('#copy-link').onclick = () => copy(S.src.share.link, 'Link copied');
$$('[data-back]').forEach((b) => (b.onclick = () => { history.replaceState(null, '', '/'); enterLobby(); }));
async function copy(t, msg) { try { await navigator.clipboard.writeText(t); toast(msg); } catch { prompt('Copy this', t); } }
async function share(text, url = location.origin) { try { if (navigator.share) { await navigator.share({ text, url }); return; } } catch { return; } copy(text + '\n' + url, 'Copied. Paste it anywhere.'); }

// ---------- game ----------
const G = {};
function crowdInit() {
  const nums = new Set([S.me.num]);
  while (nums.size < 48) nums.add(1 + Math.floor(Math.random() * 500));
  const arr = [...nums].sort(() => Math.random() - 0.5);
  $('#crowd').innerHTML = arr.map((n) => `<i data-n="${n}" class="${n === S.me.num ? 'me' : ''}">${pad(n)}</i>`).join('');
}
function setLeft(n) { G.alive = n; $('#g-left').textContent = n; }
function killSome(k = 1, loud = false) {
  const live = $$('#crowd i:not(.out):not(.me)');
  for (let j = 0; j < k && live.length; j++) {
    const el = live.splice(Math.floor(Math.random() * live.length), 1)[0]; el.classList.add('out', 'pop');
    if (j === 0 && loud) { const sp = document.createElement('span'); sp.textContent = `Player ${el.dataset.n} fell`; $('#ticker').appendChild(sp); setTimeout(() => sp.remove(), 2300); }
  }
}
function liveDrain(target, ms) {
  clearInterval(G.drainIv);
  const start = G.alive, steps = Math.max(1, Math.floor(ms / 800)); let s = 0;
  G.drainIv = setInterval(() => { s++; const now = Math.round(start - ((start - target) * s) / steps); if (now < G.alive) { const d = G.alive - now; setLeft(now); if (Math.random() < Math.min(0.8, d / 12)) killSome(1, Math.random() < 0.3); } if (s >= steps) clearInterval(G.drainIv); }, 800);
}
function kick(px) { const g = $('#s-game'); g.style.setProperty('--k', px + 'px'); g.classList.remove('kick'); void g.offsetWidth; g.classList.add('kick'); }
function setFuse(f, mode) { $('#fuse-bar').style.transform = `scaleY(${f})`; const fu = $('#fuse'); fu.classList.toggle('surge', mode === 'surge'); fu.classList.toggle('frozen', mode === 'glitch'); }
function newScene() {
  G.scene?.destroy();
  const t = G.r?.type;
  G.sceneName = t === 'ice' ? 'ice' : t === 'tug' ? 'tug' : t === 'lights' ? 'lights' : 'corridor';
  G.scene = Scenes[G.sceneName]($('#scene'), { num: S.me.num, floor: G.r?.game || 1, ghost: G.r?.ghost?.name });
}

async function startRound(opts, src) {
  Snd.init();
  let r;
  try { r = await api('round/start', { pid: S.me.id, ...opts }); } catch (e) { return toast(e.message, 3000); }
  r.sid = r.sid || opts.sid;
  Object.assign(G, { r, opts, src, i: 0, over: false, pos: 0, next: null, score: 0, streak: 0, cleared: 0, best: null, surgeOn: false, alive: 500 });
  show('s-game'); crowdInit(); setLeft(500); $('#g-score').textContent = '0';
  $('#g-name').textContent = r.name.replace(/^Game Day · /, 'Game Day');
  $('#g-sub').textContent = `${src.title} · ${r.tier === 'real' ? 'real one' : r.tier}${r.replay ? ' · rerun' : ''}`;
  const usesScene = true;
  $('#scene').classList.toggle('hidden', !usesScene);
  $('#bridge').classList.toggle('hidden', r.type !== 'ice');
  $('#rope').classList.toggle('hidden', r.type !== 'tug');
  $('#stage').className = 'stage' + (r.type === 'lights' ? ' dark' : '');
  if (usesScene) newScene(); else { G.scene?.destroy(); G.scene = null; }
  if (r.type === 'ice') drawBridge(r.startPanel);
  if (r.type === 'tug') { $('#rope-ghost').textContent = (r.ghost?.name || 'ghost').toUpperCase(); $('#rope-you').textContent = `YOU · ${pad(S.me.num)}`; setRope(0); }
  $('#answers').innerHTML = ''; $('#q-text').textContent = ''; $('#q-claim').classList.add('hidden'); $('#precision').classList.add('hidden'); $('#event-tag').classList.add('hidden');
  setFuse(1);
  const blurbs = {
    corridor: 'A hallway of doors, one question each. Right opens it. Wrong or slow and it slams. The lights behind you go out one by one. Clear every door to reach the elevator.',
    ice: '8 panels of ice. Each is true or false. One wrong step and it cracks.',
    tug: 'Every right answer pulls the rope your way. The ghost never stops pulling.',
    lights: 'Everything that ever got you comes back. Half the time. One life. The last one has no options.',
  };
  $('#intro-k').textContent = opts.daily ? 'Game Day' : r.game ? (r.game === 4 ? 'Floor iv · the last one' : `Floor ${roman(r.game)}`) : 'Free run';
  $('#intro-name').textContent = r.name.replace(/^Game Day · /, '');
  $('#intro-blurb').textContent = blurbs[r.type] + (r.type === 'ice' && r.startPanel ? ` You restart on panel ${r.startPanel + 1}.` : '');
  const line = (r.intercom || [])[0];
  const rem = $('#intro-rem');
  if (line) { rem.innerHTML = `<span class="who">The Game Master</span><span>${esc(line.charAt(0).toUpperCase() + line.slice(1))}</span>`; rem.classList.remove('hidden'); } else rem.classList.add('hidden');
  $('#intro').classList.remove('hidden'); $('#result').classList.add('hidden');
  const first = fetchQ(0);
  if (line) Snd.speak(line);
  for (let c = 3; c > 0; c--) { const ic = $('#intro-count'); ic.textContent = c; ic.style.animation = 'none'; void ic.offsetWidth; ic.style.animation = ''; Snd.heart(); buzz(40); await sleep(line ? 1000 : 800); }
  let waited = 0;
  while (!first.done && waited < 40000) { $('#intro-count').textContent = '…'; $('#intro-wait').textContent = 'The game master is building this floor…'; await sleep(200); waited += 200; }
  $('#intro-wait').textContent = ''; $('#intro').classList.add('hidden');
  const q = await first.p;
  if (!q || q.error) { toast(q?.error || 'The game master froze. Try again.', 3500); return backToSource(); }
  if ((r.intercom || [])[1]) intercom(r.intercom[1], { speak: false });
  Snd.droneStart();
  playQuestion(q);
}
function fetchQ(i) { const o = { done: false }; o.p = api(`round/${G.r.id}/q/${i}`).catch((e) => ({ error: e.message })).then((x) => { o.done = true; return x; }); return o; }
function backToSource() { stopAll(); if (G.opts?.daily || !G.r?.sid) return enterLobby(); openSource(G.r.sid); }
function clearTimers() { document.body.classList.remove('typing'); clearInterval(G.drainIv); clearInterval(G.ghostIv); G.ghostIv = null; cancelAnimationFrame(G.raf); clearTimeout(G.blackT); clearTimeout(G.tickT); document.body.classList.remove('tunnel'); $('#tunnel').style.opacity = 0; }
function stopAll() { clearTimers(); Snd.droneStop(); G.scene?.destroy(); G.scene = null; document.body.classList.remove('playing'); }
$('#g-quit').onclick = () => { if (G.over) return backToSource(); if (confirm('Leave the run? Leaving counts as a fall.')) answer({ timedOut: true }); };

function playQuestion(q) {
  clearTimers();
  if (q.survived) { G.over = true; return showResult({ status: 'survived', player: q.player, left: q.left }); }
  G.q = q; G.i = q.i; G.answered = false; G.next = q.i + 1 < q.n ? fetchQ(q.i + 1) : null;
  const r = G.r, ev = q.event;
  const fl = r.game || 1, unit = r.type === 'ice' ? 'PANEL' : 'DOOR';
  const dn = (r.startPanel || 0) + q.i + 1, dt = (r.startPanel || 0) + q.n;
  $('#g-name').textContent = r.game ? `Floor ${roman(fl)} · ${unit === 'PANEL' ? 'Panel' : 'Door'} ${dn} of ${dt}` : `${unit === 'PANEL' ? 'Panel' : 'Door'} ${dn} of ${dt}`;
  $('#q-count').textContent = `${q.type === 'text' ? 'typed door' : q.type === 'tf' ? 'true or false' : unit === 'PANEL' ? 'panel' : 'door'} ${dn}`;
  const tp = $('#q-topic'); tp.textContent = q.returning ? '↩ this got you before' : q.topic || ''; tp.classList.toggle('ret', !!q.returning);
  const qt = $('#q-text'); qt.textContent = q.q; qt.classList.remove('blackout');
  $('#precision').classList.remove('right', 'wrong'); document.body.classList.toggle('typing', q.type === 'text');
  const A = $('#answers'); A.className = 'answers'; A.innerHTML = '';
  $('#q-claim').classList.add('hidden'); $('#precision').classList.add('hidden');
  if (q.type === 'mcq') {
    A.innerHTML = q.choices.map((c, j) => `<button class="ans" data-j="${j}"><span class="k">${'ABCD'[j]}</span><span class="t">${esc(c)}</span></button>`).join('');
    $$('#answers .ans').forEach((b) => (b.onclick = () => answer({ choice: +b.dataset.j }, b)));
  } else if (q.type === 'tf') {
    if (q.claim != null) { $('#q-claim').innerHTML = `The answer is <b>${esc(q.claim)}</b>. True or false?`; $('#q-claim').classList.remove('hidden'); }
    A.classList.add('tf'); A.innerHTML = `<button class="ans" data-v="1">True</button><button class="ans" data-v="0">False</button>`;
    $$('#answers .ans').forEach((b) => (b.onclick = () => answer({ tf: b.dataset.v === '1' }, b)));
    markStep((r.startPanel || 0) + q.i);
  } else {
    const lines = ['No options this time. <em>Type it.</em>', 'No doors to guess. <em>Name it.</em>', 'Type it. Spelling slips are <em>forgiven</em>.', 'You say you know it. <em>Spell it.</em>'];
    $('#gm-type').innerHTML = lines[q.i % lines.length];
    $('#precision').classList.remove('hidden'); $('#in-precision').value = ''; setTimeout(() => $('#in-precision').focus(), 50);
  }
  // events
  const tag = $('#event-tag'); tag.className = 'event-tag hidden';
  const wasSurge = G.surgeOn; G.surgeOn = ev === 'surge';
  $('#stage').classList.toggle('surge', G.surgeOn);
  G.scene?.setMode({ surge: G.surgeOn, glitch: ev === 'glitch' });
  G.scene?.question({ event: ev, i: (r.startPanel || 0) + q.i });
  if (ev === 'surge') { tag.textContent = 'Surge · double points · half the time'; tag.className = 'event-tag'; if (!wasSurge) { Snd.surge(); intercom('surge. double points. half the time.'); buzz([20, 30, 20]); } }
  if (ev === 'blackout') { tag.textContent = 'Blackout · one second'; tag.className = 'event-tag blackout'; G.blackT = setTimeout(() => qt.classList.add('blackout'), 1000); intercom('blackout. one second. remember it.', { ms: 1800 }); }
  if (ev === 'glitch') { tag.textContent = 'Glitch · this door is free'; tag.className = 'event-tag glitch'; intercom('...glitch. the dark froze. this door is free.'); }
  // clock: uneven, sometimes speeds up halfway, freezes on a glitch
  const ms = q.sec * 1000; G.ms = ms; G.t0 = performance.now(); G.elapsed = 0; let lastT = G.t0; let sped = false;
  setLeft(Math.min(G.alive, q.left)); liveDrain(Math.round(q.left - (q.left - (q.leftNext ?? q.left)) * 0.7), ms);
  const frozen = ev === 'glitch';
  let nextTick = 0, nextBeat = 0;
  const loop = (now) => {
    const dt = now - lastT; lastT = now;
    const rate = q.speedup && G.elapsed > ms * 0.5 ? 1.7 : 1;
    if (q.speedup && !sped && G.elapsed > ms * 0.5) { sped = true; intercom('faster.', { ms: 900 }); }
    if (!frozen) G.elapsed += dt * rate;
    const rem = ms - G.elapsed, f = Math.max(0, rem / ms);
    setFuse(frozen ? 1 : f, ev); { const cn = $('#clock-n'); const v = (frozen ? ms : Math.max(0, rem)) / 1000; cn.textContent = v.toFixed(1); }
    G.scene?.setFrac(frozen ? 1 : f);
    Snd.droneSet(frozen ? 1 : f);
    // tunnel vision in the last 2s
    const tun = !frozen && rem < 2000 ? 1 - rem / 2000 : 0;
    $('#tunnel').style.opacity = tun; document.body.classList.toggle('tunnel', tun > 0.05);
    // tick: steady, then uneven near zero; heartbeat speeds up
    if (!frozen && now >= nextTick) { Snd.tick(f < 0.3); nextTick = now + (f < 0.25 ? 120 + Math.random() * 480 : 1000 / rate); }
    if (!frozen && now >= nextBeat && f < 0.6) { Snd.heart(); if (f < 0.3) buzz(20); nextBeat = now + 350 + 600 * f; }
    if (rem <= 0) { if (!G.answered) answer({ timedOut: true }); return; }
    G.raf = requestAnimationFrame(loop);
  };
  G.raf = requestAnimationFrame(loop);
  if (r.type === 'tug' && !G.ghostIv) startGhost();
}
// thin ice (true/false panels)
function drawBridge(startPanel = 0) { G.scene?.bridge?.(startPanel); $('#bridge').innerHTML = Array.from({ length: 8 }, (_, i) => `<div class="step ${i < startPanel ? 'done' : ''}" data-s="${i}"><div class="pane ${i < startPanel ? 'solid' : ''}"></div><div class="pane"></div></div>`).join(''); }
function markStep(i) { G.scene?.mark?.(i); $$('#bridge .step').forEach((s) => s.classList.toggle('cur', +s.dataset.s === i)); }
function stepResult(i, leftSide, ok) { G.scene?.step?.(i, leftSide, ok); const s = $(`#bridge .step[data-s="${i}"]`); if (!s) return; s.children[leftSide ? 0 : 1].classList.add(ok ? 'solid' : 'broken'); if (ok) s.classList.add('done'); }
// tug of war
function setRope(pos) { G.pos = Math.max(-6, Math.min(6, pos)); G.scene?.rope?.(G.pos); $('#rope-flag').style.left = `${50 - (G.pos / 6) * 42}%`; }
function startGhost() { const pull = G.r.ghost?.pullMs || 2700; G.ghostIv = setInterval(() => { if (G.over) return; setRope(G.pos - 1); buzz(15); if (G.pos <= -6) tugEnd(false); }, pull); }
async function tugEnd(won) {
  if (G.over) return; G.over = true; clearTimers(); Snd.droneStop();
  const res = await api(`round/${G.r.id}/finish`, { won, i: G.i }).catch(() => ({ status: won ? 'survived' : 'dead' }));
  if (res.player) S.me = res.player;
  if (!won) { Snd.wrong(); await sleep(500); }
  else if (G.r.game && G.r.game < 4 && !G.opts.custom) return elevatorTo(G.r.game + 1);
  showResult(res);
}
$('#precision').onsubmit = (e) => { e.preventDefault(); answer({ text: $('#in-precision').value }); };

async function answer(a, btn) {
  if (G.answered || G.over) return; G.answered = true;
  const r = G.r, q = G.q;
  const ms = Math.round(G.elapsed || 0);
  clearTimers(); Snd.droneStop();
  $('#answers').classList.add('locked');
  let res;
  try { res = await api(`round/${r.id}/answer`, { i: q.i, ms, ...a }); } catch (e) { toast(e.message); return backToSource(); }
  if (res.player) S.me = res.player;
  await sleep(200); // a split second of total silence before the result
  if (q.type === 'mcq') $$('#answers .ans').forEach((b) => { const j = +b.dataset.j; if (j === res.answer) b.classList.add('right'); else if (b === btn) b.classList.add('wrong'); });
  if (q.type === 'text') $('#precision').classList.add(res.correct ? 'right' : 'wrong');
  if (q.type === 'tf') { if (btn) btn.classList.add(res.correct ? 'right' : 'wrong'); if (r.type === 'ice') stepResult((r.startPanel || 0) + q.i, a.tf !== false, res.correct); }
  const fast = Math.max(0, 1 - ms / (q.sec * 1000));
  if (res.correct) {
    G.streak++; G.cleared++; if (!G.best || ms < G.best) G.best = ms;
    const pts = Math.round((100 + 100 * fast) * (q.event === 'surge' ? 2 : 1)); G.score += pts; $('#g-score').textContent = G.score;
    Snd.right(G.streak); buzz(15); kick(6 + fast * 16); G.scene?.right(fast);
    if (fast > 0.75 && Math.random() < 0.5) intercom('fast. noted.', { ms: 900, speak: false });
  }
  if (r.type === 'tug') {
    if (!res.correct) { Snd.slam(); buzz(80); G.streak = 0; }
    setRope(G.pos + (res.correct ? 2.5 : -2)); await sleep(600);
    if (G.pos >= 6) return tugEnd(true);
    if (G.pos <= -6) return tugEnd(false);
    if (q.i + 1 >= q.n) return tugEnd(G.pos > 0);
    const nq = await G.next.p; if (nq.error) return tugEnd(G.pos > 0);
    Snd.droneStart(); return playQuestion(nq);
  }
  if (res.free) { intercom('wrong. but the dark was frozen. walk on.', { ms: 1500 }); G.scene?.right(0.2); }
  if (res.status === 'dead') {
    G.over = true; G.streak = 0; G.killer = res.killer;
    Snd.wrong(); buzz([180, 60, 300]);
    const me = $('#crowd i.me'); me && me.classList.add('out', 'pop');
    if (G.scene) await G.scene.wrong(); else await sleep(900);
    await sleep(250);
    return showResult(res);
  }
  setLeft(Math.min(G.alive, res.left)); killSome(Math.min(3, 1 + Math.floor(Math.random() * 3)), true);
  if (res.status === 'survived') {
    G.over = true;
    if (r.game && r.game < 4 && !G.opts.daily && !G.opts.custom) { await sleep(500); return elevatorTo(r.game + 1); }
    await sleep(800); return showResult(res);
  }
  await sleep(q.type === 'tf' ? 500 : 650);
  const nq = await G.next.p;
  if (!nq || nq.error) { toast(nq?.error || 'lost the next door'); return backToSource(); }
  Snd.droneStart(); playQuestion(nq);
}
// clearing a floor: the runner reaches the elevator, doors close, the counter climbs, doors open on a harder floor
const FLOOR_NAMES = { 2: 'Thin Ice', 3: 'Tug of War', 4: 'Lights Out' };
async function elevatorTo(next) {
  stopAll();
  const o = $('#lift'); o.classList.remove('hidden');
  $('#lift-k').textContent = `Floor ${roman(next - 1)} cleared · going up`; $('#lift-floor').textContent = roman(next - 1); $('#lift-sub').textContent = `${G.score} points. ${G.alive} still standing.`;
  const sc = Scenes.elevator($('#lift-canvas'), { num: S.me.num, floor: next - 1 });
  intercom('floor cleared. get in.', { ms: 1200 });
  await sleep(450);
  sc.right(0.8);
  Snd.tone(180, 1.1, 'sawtooth', 0.05, 0, 720); Snd.noise(1.0, 0.12, 300, 2500);
  await sleep(700); const lf = $('#lift-floor'); lf.textContent = roman(next); lf.classList.remove('roll'); void lf.offsetWidth; lf.classList.add('roll'); $('#lift-k').textContent = `Floor ${roman(next)}`; $('#lift-sub').textContent = FLOOR_NAMES[next] || ''; Snd.tone(1318, 0.5, 'sine', 0.12); buzz(30);
  await sleep(1100);
  sc.destroy(); o.classList.add('hidden');
  startRound({ sid: G.r.sid, game: next, tier: G.r.tier }, G.src);
}
function showResult(res) {
  clearTimers(); Snd.droneStop(); document.body.classList.remove('playing');
  if (res.player) S.me = res.player;
  const r = G.r, dead = res.status === 'dead';
  const o = $('#result'); o.className = 'overlay ' + (dead ? 'dead' : 'won');
  $('#res-k').textContent = `No. ${pad(S.me.num)} · ${S.me.name} · ${r.game ? 'Floor ' + roman(r.game) : 'Free run'}`;
  $('#res-title').textContent = dead ? (r.type === 'ice' ? 'The ice cracked' : r.type === 'tug' ? 'The rope slipped' : 'The door slammed') : r.game === 4 ? 'You proved it' : 'Floor cleared';
  $('#res-reason').textContent = dead ? res.reason || 'Out.' : r.game && r.game < 4 ? 'The next game is open.' : 'Every floor, cleared.';
  const ans = $('#res-ans');
  if (dead && (res.answerText || res.killer)) { ans.innerHTML = `${res.killer ? `<p>what got you: <b class="killer">${esc(res.killer)}</b></p>` : ''}${res.answerText ? `<p>the answer was <b>${esc(res.answerText)}</b></p>` : ''}${res.why ? `<p class="sub">${esc(res.why)}</p>` : ''}`; ans.classList.remove('hidden'); } else ans.classList.add('hidden');
  const left = dead ? res.leftWhenDied ?? G.alive : res.left ?? G.alive;
  $('#res-left').textContent = dead ? `${left} of 500 were still standing when you fell. it will remember this.` : `only ${left} of 500 made it through.`;
  $('#res-grid').innerHTML = `<div><small>players left</small>${left}</div><div><small>score</small>${G.score}</div><div><small>doors</small>${G.cleared}</div><div><small>fastest</small>${G.best ? (G.best / 1000).toFixed(1) + 's' : '-'}</div><div><small>rank</small>${S.me.rank}</div><div><small>streak</small>${S.me.streak}</div>`;
  $('#res-again').textContent = dead ? (r.type === 'ice' ? 'Back on the ice' : 'Run it back. It will be harder.') : r.game && r.game < 4 ? 'Next floor' : 'Run it again';
  $('#res-again').classList.toggle('hidden', !!G.opts.daily);
  $('#res-again').onclick = () => {
    if (!dead && r.game && r.game < 4) return startRound({ sid: r.sid || G.opts.sid, game: r.game + 1, tier: r.tier }, G.src);
    startRound({ ...G.opts, replay: dead }, G.src);
  };
  const t = G.src.title, tier = r.tier === 'real' ? 'real one' : r.tier;
  const text = G.opts.daily ? dailyShareText({ dead, reached: G.i, left }, { day: new Date().toISOString().slice(0, 10), title: t })
    : dead ? `Prove It · ${t} (${tier}): player ${pad(S.me.num)} fell at floor ${r.game || 1}, door ${G.i + 1}. ${left} of 500 were still standing. ${G.score} pts.\nyou know ${t.toLowerCase()}? prove it.`
    : `Prove It · ${t} (${tier}): player ${pad(S.me.num)} cleared ${r.name}. only ${left} of 500 made it. ${G.score} pts.\nyou know ${t.toLowerCase()}? prove it.`;
  $('#res-share').onclick = () => share(text, location.origin + (r.sid && !G.opts.daily ? '/?play=' + r.sid : ''));
  $('#res-back').onclick = backToSource;
  o.classList.remove('hidden');
  if (!dead) { Snd.win(); buzz([40, 60, 40]); }
}
boot();
