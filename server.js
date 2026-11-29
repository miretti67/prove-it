// Prove It: a survival quiz game master that lives on a Fly.io Sprite.
// Zero dependencies. Node >= 20.
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFile } = require('child_process');
const llm = require('./llm');
const { CATALOG, BANK } = require('./catalog');
require('./content-loader').merge(CATALOG, BANK);

const PORT = Number(process.env.PORT || 8080);
const DATA = path.resolve(process.env.DATA_DIR || path.join(__dirname, 'data'));
const PUB = path.join(__dirname, 'public');
const START_PLAYERS = 500;
const SCENE = process.env.SCENE || 'corridor'; // corridor | chamber | elevator
for (const d of ['players', 'sources', 'pool', 'daily']) fs.mkdirSync(path.join(DATA, d), { recursive: true });

// ---------- tiny JSON store ----------
const fileFor = (kind, id) => path.join(DATA, kind, String(id).replace(/[^a-zA-Z0-9_-]/g, '_') + '.json');
const cache = new Map();
function load(kind, id, def = null) {
  const f = fileFor(kind, id);
  if (cache.has(f)) return cache.get(f);
  try { const v = JSON.parse(fs.readFileSync(f, 'utf8')); cache.set(f, v); return v; } catch { return def; }
}
function save(kind, id, v) {
  const f = fileFor(kind, id);
  cache.set(f, v);
  fs.writeFileSync(f + '.tmp', JSON.stringify(v));
  fs.renameSync(f + '.tmp', f);
}
const rid = (n = 8) => crypto.randomBytes(n).toString('hex');
const hashq = (q) => crypto.createHash('sha1').update(String(q).toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 80)).digest('hex').slice(0, 12);
const shuffle = (a) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

// ---------- games, tiers, ranks ----------
const GAMES = {
  1: { k: 1, type: 'corridor', name: 'The Corridor', n: 6, sec: 9, blurb: 'A hallway of doors, one question each. Right opens it. Wrong or slow and it slams. Clear them all to reach the elevator.' },
  2: { k: 2, type: 'ice', name: 'Thin Ice', n: 8, sec: 8, blurb: '8 panels of ice. True or false. One wrong step and it cracks. You restart on the panel you fell through.' },
  3: { k: 3, type: 'tug', name: 'Tug of War', n: 14, sec: 9, blurb: 'Race a ghost. Every right answer pulls the rope. Wrong answers hand it slack.' },
  4: { k: 4, type: 'lights', name: 'Lights Out', n: 7, sec: 6, blurb: 'The final. Every question that ever killed you comes back at half time. One life. The last one has no options.' },
};
const TIERS = {
  casual: { label: 'casual', time: 1.25, desc: 'casual viewer: main characters, big famous moments, easy to recall' },
  fan: { label: 'fan', time: 1.0, desc: 'real fan: named side characters, specific well-known events, signature powers or techniques, places, who-did-what' },
  real: { label: 'real one', time: 0.8, desc: 'the real one: deeper cuts that fans would still know and that are well documented on fan wikis (side characters, signature techniques, who fought whom, who said a famous line). No invented numbers, times or counts' },
};
function rankFor(streak) {
  if (streak >= 10) return 'Game Master';
  if (streak >= 6) return 'Watcher';
  if (streak >= 3) return 'Veteran';
  if (streak >= 1) return 'Survivor';
  return 'Contestant';
}
// how many of the 500 are still standing after question i of n (deterministic-ish curve)
function leftAfter(i, n, seed = 0) {
  const frac = clamp((i + 1) / n, 0, 1);
  const base = START_PLAYERS * Math.pow(1 - frac, 1.6) + 3;
  const jitter = ((seed * 9301 + i * 49297) % 233280) / 233280;
  return Math.max(1, Math.round(base * (0.9 + 0.2 * jitter)));
}

// ---------- players ----------
function newPlayer(name) {
  let num; do { num = 1 + Math.floor(Math.random() * 500); } while (num === 456);
  const p = { id: rid(12), name: String(name || 'Player').slice(0, 24), num, created: Date.now(), streak: 0, bestStreak: 0,
    totals: { survived: 0, deaths: 0, answered: 0, correct: 0 }, progress: {}, weak: {}, asked: {}, daily: {} };
  save('players', p.id, p);
  return p;
}
const getPlayer = (id) => (id ? load('players', id) : null);
function publicPlayer(p) {
  return { id: p.id, name: p.name, num: p.num, streak: p.streak, bestStreak: p.bestStreak, rank: rankFor(p.streak), totals: p.totals, daily: p.daily };
}
function prog(p, sid) { return (p.progress[sid] ||= { unlocked: 1, survived: {}, deaths: {}, glass: {}, killers: {} }); }

// ---------- sources ----------
function catalogSource(c) {
  return { id: 'f_' + c.id, arena: 'fandom', title: c.title, kind: c.kind, emoji: c.emoji, color: c.color, unit: c.unit, units: c.units.map((name) => ({ name })), bank: c.id };
}
function getSource(sid) {
  if (sid.startsWith('f_')) { const c = CATALOG.find((x) => 'f_' + x.id === sid); return c ? catalogSource(c) : null; }
  return load('sources', sid);
}
function ladder(src) {
  const n = src.units.length;
  return [1, 2, 3, 4].map((k) => {
    const to = k === 4 ? n - 1 : clamp(Math.round((n * k) / 4) - 1, 0, n - 1);
    const label = k === 4 ? `the whole ${src.arena === 'fandom' ? 'thing' : 'text'}` : to === 0 ? src.units[0].name : `${src.units[0].name} to ${src.units[to].name}`;
    return { ...GAMES[k], from: 0, to, label };
  });
}

function segmentText(text, kind = 'study') {
  text = String(text).replace(/\r/g, '').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  const lines = text.split('\n');
  const head = /^\s*(#{1,3}\s+\S.*|(chapter|unit|section|lesson|module|part|topic|week)\s+([0-9]+|[ivxlc]+|[a-z])\b.*)$/i;
  const idx = [];
  lines.forEach((l, i) => { if (head.test(l) && l.length < 90) idx.push(i); });
  let units = [];
  if (kind === 'study' && idx.length >= 2 && idx.length <= 60) {
    if (idx[0] > 0 && lines.slice(0, idx[0]).join(' ').split(/\s+/).length > 80) idx.unshift(-1);
    for (let j = 0; j < idx.length; j++) {
      const s = idx[j], e = j + 1 < idx.length ? idx[j + 1] : lines.length;
      const name = s < 0 ? 'Intro' : lines[s].replace(/^#+\s*/, '').trim().slice(0, 50);
      const body = lines.slice(s < 0 ? 0 : s + 1, e).join('\n').trim();
      if (body.split(/\s+/).length > 25) units.push({ name, text: body });
    }
    while (units.length > 12) { // merge neighbours
      const merged = [];
      for (let j = 0; j < units.length; j += 2) {
        const a = units[j], b = units[j + 1];
        merged.push(b ? { name: `${a.name} + ${b.name}`.slice(0, 60), text: a.text + '\n\n' + b.text } : a);
      }
      units = merged;
    }
  }
  if (units.length < 2) {
    const paras = text.split(/\n\s*\n|\n/).map((s) => s.trim()).filter(Boolean);
    const words = text.split(/\s+/).length;
    const parts = kind === 'article' ? (words < 350 ? 1 : words < 900 ? 2 : 3) : clamp(Math.ceil(words / 700), 1, 8);
    const per = Math.ceil(words / parts);
    units = []; let cur = [], count = 0;
    for (const p of paras) {
      cur.push(p); count += p.split(/\s+/).length;
      if (count >= per && units.length < parts - 1) { units.push(cur.join('\n\n')); cur = []; count = 0; }
    }
    if (cur.length) units.push(cur.join('\n\n'));
    units = units.map((t, i) => ({ name: `Part ${i + 1}: ${t.split(/\s+/).slice(0, 4).join(' ').replace(/[^\w\s'’-]/g, '')}…`, text: t }));
  }
  return units;
}
function excerpt(src, from, to, max = 9000) {
  const t = src.units.slice(from, to + 1).map((u) => `[${u.name}]\n${u.text}`).join('\n\n');
  if (t.length <= max) return t;
  const win = Math.floor(max / 6), out = [];
  for (let k = 0; k < 6; k++) { const s = Math.floor(((t.length - win) * k) / 5); out.push(t.slice(s, s + win)); }
  return out.join('\n…\n');
}

// ---------- question generation ----------
const STOP = new Set('the and that with from this have which their there were been would could about after before other these those while where what when your into than then them they will shall should because between through during under again further also only very just more most some such each every'.split(' '));
function clozeQuestions(src, from, to, n) {
  const text = src.units.slice(from, to + 1).map((u) => u.text).join(' ');
  const sents = (text.match(/[^.!?]+[.!?]/g) || []).map((s) => s.trim()).filter((s) => { const w = s.split(/\s+/).length; return w >= 8 && w <= 32; });
  const pool = [...new Set((text.match(/\b[A-Za-z][a-z]{5,}\b/g) || []).filter((w) => !STOP.has(w.toLowerCase())))];
  const out = [];
  for (const s of shuffle(sents)) {
    if (out.length >= n) break;
    const cands = (s.match(/\b[A-Za-z][a-z]{5,}\b/g) || []).filter((w) => !STOP.has(w.toLowerCase()));
    if (!cands.length) continue;
    const ans = cands.sort((a, b) => b.length - a.length)[0];
    const wrong = shuffle(pool.filter((w) => w.toLowerCase() !== ans.toLowerCase() && Math.abs(w.length - ans.length) <= 3)).slice(0, 3);
    if (wrong.length < 3) continue;
    let gap = s.replace(new RegExp(`\\b${ans}\\b`), '_____');
    if (gap.length > 150) { const at = gap.indexOf('_____'); gap = '…' + gap.slice(Math.max(0, at - 70), at + 75) + '…'; }
    out.push({ q: `Fill the gap: "${gap}"`, c: [ans, ...wrong], a: 0, t: 'the text', why: 'Straight from the text.' });
  }
  return out;
}
function bankQuestions(src, from, to, tier) {
  let b = BANK[src.bank] || [];
  if (tier) { const tt = b.filter((x) => !x.tier || x.tier === tier); if (tt.length >= 5) b = tt; }
  const inRange = b.filter((x) => x.u === undefined || (x.u >= from && x.u <= to));
  return (inRange.length >= 4 ? inRange : b).map((x) => ({ ...x, kind: x.kind || 'mc', why: x.why || '' }));
}
function normalizeLLM(list) {
  const out = [];
  for (const x of Array.isArray(list) ? list : []) {
    const q = String(x.q || x.question || '').trim();
    let opts = (x.options || x.choices || []).map((o) => String(o).trim()).filter(Boolean);
    let a = typeof x.answer === 'number' ? x.answer : opts.indexOf(String(x.answer || '').trim());
    if (!q || opts.length !== 4 || new Set(opts.map((o) => o.toLowerCase())).size !== 4 || !(a >= 0 && a <= 3)) continue;
    out.push({ kind: 'mc', q: q.slice(0, 160), c: opts.map((o) => o.slice(0, 60)), a, t: String(x.topic || '').slice(0, 40) || 'misc', why: String(x.why || '').slice(0, 140) });
  }
  return out;
}
async function llmQuestions(src, from, to, tier, count, { avoid = [], weak = [], fast = false } = {}) {
  const T = TIERS[tier] || TIERS.fan;
  const rules = `Write ${count} multiple-choice questions for a fast survival quiz read on a phone.
Rules: question max 90 characters; exactly 4 options, each max 32 characters; exactly one correct; wrong options plausible and of the same type; no "all of the above"; vary topics.
Accuracy matters more than anything: only ask about facts you are completely sure of. Never invent scenes, techniques, numbers or names. If unsure, ask about something more famous instead.
Difficulty: ${T.desc}.
${weak.length ? `The player died on these topics before. Include 2 or 3 HARDER questions on them: ${weak.slice(0, 5).join('; ')}.` : ''}
${avoid.length ? `Do not repeat these questions: ${avoid.slice(0, 12).map((q) => JSON.stringify(q)).join(' | ')}` : ''}
Return only JSON: {"questions":[{"q":"...","options":["a","b","c","d"],"answer":0,"topic":"2-4 words","why":"one short fact, max 80 chars"}]}`;
  let user;
  if (src.arena === 'fandom') {
    const names = src.units.slice(from, to + 1).map((u) => u.name);
    const last = src.units[to].name;
    const wiki = src.wiki ? `\nReference (Wikipedia summary, use it to stay accurate): ${src.wiki.slice(0, 1500)}\n` : '';
    user = `Title: ${src.title} (${src.kind}).${wiki}\nOnly use ${src.units.length > 1 ? `these ${src.unit.toLowerCase()}s: ${names.join(', ')}` : 'the whole work'}. No spoilers after "${last}".\n${rules}`;
  } else {
    user = `Source: "${src.title}" (${src.unit} ${from + 1} to ${to + 1}). Questions must be answerable ONLY from this text, about its key facts, names, numbers, claims and conclusions.\n"""\n${excerpt(src, from, to)}\n"""\n${rules}`;
  }
  const res = await llm.chatJson([
    { role: 'system', content: 'You are the masked game master of a survival quiz. You write sharp, factually correct quiz questions. Output JSON only.' },
    { role: 'user', content: user },
  ], { maxTokens: fast ? 1200 : 3000, temperature: 0.7, timeoutMs: fast ? 9000 : 20000, reasoning: src.arena === 'fandom' && !fast ? 'medium' : 'low' });
  let qs = normalizeLLM(res?.questions);
  if (src.arena !== 'fandom') return selfCheck(src, from, to, qs);
  if (!qs.length || fast) return qs;
  return verifyQuestions(src, from, to, qs);
}
// a strict second pass that drops anything the checker is not sure about
async function verifyQuestions(src, from, to, qs) {
  const list = qs.map((q, i) => `${i}. ${q.q}\n   options: ${q.c.map((c, j) => (j === q.a ? `[${c}]` : c)).join(' | ')}`).join('\n');
  const names = src.units.slice(from, to + 1).map((u) => u.name).join(', ');
  const res = await llm.chatJson([
    { role: 'system', content: 'You are a strict fact checker for trivia about films, anime, shows and books. Output JSON only.' },
    { role: 'user', content: `Work: ${src.title}. Allowed part: ${names}.\nThe marked [answer] must be definitely correct in canon, the other options definitely wrong, and the event inside the allowed part. Reject anything invented, doubtful, ambiguous or outside the part.\n${list}\nReturn {"keep":[indices you are sure about]}` },
  ], { maxTokens: 1500, temperature: 0, timeoutMs: 15000, reasoning: 'medium' }).catch(() => null);
  if (!res || !Array.isArray(res.keep)) return qs; // checker down: keep, better than stalling
  const keep = new Set(res.keep.map(Number));
  const out = qs.filter((_, i) => keep.has(i));
  if (out.length < qs.length) console.log(`[self-check] ${qs.length - out.length} question${qs.length - out.length > 1 ? 's' : ''} discarded, unverified (${src.title})`);
  return out;
}
// notes / articles: every answer must be supported by the source text (cheap keyword check, no extra LLM call)
function selfCheck(src, from, to, qs) {
  const hay = ' ' + norm(src.units.slice(from, to + 1).map((u) => u.text || '').join(' ')) + ' ';
  const ok = qs.filter((q) => {
    const a = norm(q.c[q.a]); if (!a) return false;
    if (hay.includes(' ' + a + ' ') || hay.includes(a)) return true;
    const words = a.split(' ').filter((w) => w.length >= 3 || /\d/.test(w));
    if (!words.length) return false;
    const hit = words.filter((w) => hay.includes(w.length > 4 ? w.slice(0, -1) : w)).length;
    return hit / words.length >= 0.6;
  });
  if (ok.length < qs.length) console.log(`[self-check] ${qs.length - ok.length} question${qs.length - ok.length > 1 ? 's' : ''} discarded, unverified (${src.title})`);
  return ok;
}
const inflight = new Map();
function poolKey(sid, from, to, tier) { return `${sid}__${from}-${to}__${tier}`; }
async function fillPool(src, from, to, tier, want, opts = {}) {
  const key = poolKey(src.id, from, to, tier);
  if (inflight.has(key)) return inflight.get(key);
  const pr = (async () => {
    const pool = load('pool', key, { qs: [] });
    const fresh = await llmQuestions(src, from, to, tier, want, opts).catch(() => []);
    const seen = new Set(pool.qs.map((q) => hashq(q.q)));
    for (const q of fresh) if (!seen.has(hashq(q.q))) { pool.qs.push({ ...q, src: 'llm' }); seen.add(hashq(q.q)); }
    if (pool.qs.length > 120) pool.qs = pool.qs.slice(-120);
    save('pool', key, pool);
    return fresh.length;
  })().finally(() => inflight.delete(key));
  inflight.set(key, pr);
  return pr;
}
// pick n base questions for a player; LLM first (with a deadline), then the built-in bank / cloze fallback
async function pickQuestions(p, src, from, to, tier, n, { weakTopics = [], deadlineMs = 9000 } = {}) {
  const key = poolKey(src.id, from, to, tier);
  const asked = new Set((p.asked[src.id] || []).map((x) => x.h));
  const unused = () => load('pool', key, { qs: [] }).qs.filter((q) => !asked.has(hashq(q.q)));
  let got = weakTopics.length ? [] : unused();
  if (got.length < n) {
    const avoid = (p.asked[src.id] || []).slice(-12).map((x) => x.q);
    const job = fillPool(src, from, to, tier, Math.max(n + 4, 10), { avoid, weak: weakTopics });
    await Promise.race([job, new Promise((r) => setTimeout(r, deadlineMs))]);
    got = unused();
    if (weakTopics.length) { // put questions on the killer topics first
      const wt = weakTopics.map((w) => w.toLowerCase());
      got.sort((a, b) => (wt.some((w) => b.t.toLowerCase().includes(w) || w.includes(b.t.toLowerCase())) ? 1 : 0) - (wt.some((w) => a.t.toLowerCase().includes(w) || w.includes(a.t.toLowerCase())) ? 1 : 0));
    }
  }
  let via = got.length >= n ? 'llm' : null;
  if (got.length < n) {
    const fb = (src.arena === 'fandom' ? shuffle(bankQuestions(src, from, to, tier)) : clozeQuestions(src, from, to, n * 2)).filter((q) => !asked.has(hashq(q.q)) && !got.some((g) => hashq(g.q) === hashq(q.q)));
    got = [...got, ...fb];
    via = via || (got.length ? 'mixed-fallback' : null);
  }
  if (got.length < n) { // allow repeats rather than stall
    const all = [...load('pool', key, { qs: [] }).qs, ...(src.arena === 'fandom' ? bankQuestions(src, from, to) : [])];
    for (const q of shuffle(all)) { if (got.length >= n) break; if (!got.some((g) => g.q === q.q)) got.push(q); }
  }
  const picked = weakTopics.length ? got.slice(0, n) : shuffle(got.slice(0, Math.max(n, Math.min(got.length, n + 4)))).slice(0, n);
  return { qs: picked, via };
}
// can a multiple-choice question stand as a typed door? short answer, no "which of these" style
function typeable(b) {
  if (b.kind === 'exact') return true;
  if (b.kind === 'tf' || !b.c) return false;
  const a = String(b.c[b.a] || '');
  if (!a || a.length > 24 || a.split(/\s+/).length > 3) return false;
  if (/which of (these|the following)|following|\bnot\b|\bexcept\b|true or false|how many|what year|percent/i.test(b.q)) return false;
  if (/all of the above|none of the above|both/i.test(b.c.join(' '))) return false;
  return true;
}
function toItem(base, type) {
  if (base.kind === 'tf') return { type: 'tf', q: base.q, claim: null, answer: !!base.truth, answerText: base.truth ? 'True' : 'False', t: base.t, why: base.why, base, bsec: base.sec };
  if (base.kind === 'exact') return { type: 'text', q: base.q, answerText: base.answer, accept: base.accept || [], t: base.t, why: base.why, base, bsec: base.sec };
  if (type === 'tf') {
    const truth = Math.random() < 0.5;
    const wrong = base.c.filter((_, j) => j !== base.a);
    const claim = truth ? base.c[base.a] : wrong[Math.floor(Math.random() * wrong.length)];
    return { type, q: base.q, claim, answer: truth, answerText: base.c[base.a], t: base.t, why: base.why, base };
  }
  if (type === 'text') return { type, q: base.q, answerText: base.c[base.a], t: base.t, why: base.why, base };
  if (base.sec) type = type; // keep
  const order = shuffle([0, 1, 2, 3]);
  return { type: 'mcq', q: base.q, choices: order.map((j) => base.c[j]), answer: order.indexOf(base.a), answerText: base.c[base.a], t: base.t, why: base.why, base, bsec: base.sec };
}
const norm = (s) => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\b(the|a|an|of)\b/g, ' ').replace(/\s+/g, ' ').trim();
function lev(a, b) {
  const m = a.length, n = b.length, d = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)]);
  for (let j = 1; j <= n; j++) d[0][j] = j;
  for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[m][n];
}
function textMatches(guess, answer, accept = []) {
  if (accept.some((x) => norm(x) === norm(guess))) return true;
  const g = norm(guess), a = norm(answer);
  if (!g) return false;
  if (g === a || lev(g, a) <= Math.max(1, Math.floor(a.length / 5))) return true;
  const aw = a.split(' ').filter((w) => w.length >= 4 && !/^\d+$/.test(w));
  const gw = g.split(' ');
  if (/^\d+$/.test(a.replace(/\D/g, '')) && a.replace(/\D/g, '') && g.replace(/\D/g, '') === a.replace(/\D/g, '')) return true;
  return aw.some((w) => gw.some((x) => x.length >= 4 && lev(x, w) <= (w.length > 6 ? 1 : 0)));
}

// ---------- rounds ----------
const rounds = new Map();
// the game master's log: a short public record of what the agent did (no secrets, no urls)
const GLOG = [];
function glog(msg) { GLOG.push({ t: Date.now(), m: String(msg).slice(0, 160) }); if (GLOG.length > 60) GLOG.shift(); }
{ const ol = console.log.bind(console); console.log = (...a) => { const m = a.join(' '); if (m.startsWith('[self-check]')) glog(m.replace('[self-check] ', 'self-check: ')); ol(...a); }; }
function publicItem(r, i) {
  const it = r.items[i]; if (!it) return null;
  const o = { i, n: r.plan ? r.plan.length : r.items.length, type: it.type, q: it.q, topic: it.t, sec: it.sec || r.sec, speedup: !!it.speedup, event: it.event || null, left: r.left[i - 1] ?? START_PLAYERS, leftNext: r.left[i], returning: !!it.returning };
  if (it.type === 'mcq') o.choices = it.choices;
  if (it.type === 'tf') o.claim = it.claim;
  return o;
}
async function buildRound(r, p, src) {
  const n = r.n, g = prog(p, src.id);
  const total = r.type === 'ice' && r.startPanel ? Math.max(1, n - r.startPanel) : n;
  r.items = []; r.waiters = r.waiters || []; r.done = false;
  r.plan = makePlan(r, total, { deaths: g.deaths[r.game] || 0, fast: (g.avgFrac ?? 0.6) < 0.4 });
  r.left = Array.from({ length: total }, (_, i) => leftAfter(i + (r.startPanel || 0), n, r.seed));
  const asked = new Set((p.asked[src.id] || []).map((x) => x.h));
  const add = (bases) => {
    for (const b of bases) {
      if (r.items.length >= total) break;
      if (!b.returning && asked.has(hashq(b.q)) && r.items.length) continue;
      const i = r.items.length;
      let type = r.type === 'ice' ? 'tf' : r.type === 'lights' && i === total - 1 ? 'text' : (r.plan[i] && r.plan[i].kind) || 'mcq';
      if (type === 'text' && !typeable(b)) type = 'mcq';
      const it = toItem(b, type); it.returning = !!b.returning; applyPlan(it, r.plan[i], r);
      r.items.push(it); asked.add(hashq(b.q));
      p.asked[src.id] = [...(p.asked[src.id] || []), { h: hashq(b.q), q: b.q }].slice(-300);
    }
    if (r.items.length) r.status = 'live';
    r.waiters.splice(0).forEach((f) => f());
  };
  const weakTopics = r.replay ? Object.keys(g.killers || {}).slice(-5) : [];
  if (r.type === 'lights') add((p.weak[src.id] || []).slice(-4).map((w) => ({ ...w.base, returning: true })));
  else if (r.replay && r.type === 'corridor') { // a rerun opens with the exact door that got you
    const last = (p.weak[src.id] || []).slice(-1)[0];
    if (last) add([{ ...last.base, returning: true }]);
  }
  const key = poolKey(src.id, r.from, r.to, r.tier);
  const unused = load('pool', key, { qs: [] }).qs.filter((q) => !asked.has(hashq(q.q))).length;
  const hasBank = !!BANK[src.bank];
  if (!hasBank && unused < total - r.items.length) { // typed topic / notes: stream a small fast batch first
    // notes: first section first, so the first door lands fast
    const job = llmQuestions(src, r.from, src.arena === 'fandom' ? r.to : r.from, r.tier, 4, { fast: true, weak: weakTopics }).catch(() => []);
    let first = await Promise.race([job, new Promise((f) => setTimeout(() => f(null), 3200))]);
    if (first === null && src.arena !== 'fandom') { // model is slow: open with fill-the-gap doors cut from the text itself, then keep going
      add(clozeQuestions(src, r.from, r.from, 2)); r.via = 'text';
    }
    if (first === null) first = await job;
    if (first.length) { r.via = r.via || 'llm'; add(first); }
  }
  if (r.items.length < total) {
    const { qs, via } = await pickQuestions(p, src, r.from, r.to, r.tier, total - r.items.length, { weakTopics, deadlineMs: hasBank ? 1200 : 28000 });
    r.via = r.via || via; add(qs);
  }
  r.done = true; if (!r.items.length) r.status = 'empty';
  { const c = (t) => r.items.filter((x) => x.type === t).length; const pl = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`; glog(`built floor ${r.game || 1} of ${src.title} (${r.tier === 'real' ? 'real one' : r.tier}): ${pl(c('mcq'), 'choice door')}, ${pl(c('tf'), 'true/false door')}, ${pl(c('text'), 'typed door')}, from ${r.via === 'llm' ? 'the model' : r.via === 'text' ? 'the text' : 'the bank'}`); }
  r.waiters.splice(0).forEach((f) => f());
  save('players', p.id, p);
}
// the game master sets the pace: uneven clocks from 3 to 12s, by tier and history, plus chaos events
function makePlan(r, total, { deaths = 0, fast = false } = {}) {
  const [lo, hi] = { casual: [7, 12], fan: [5, 10], real: [3, 8] }[r.tier] || [5, 10];
  const rnd = mulberry(r.seed || 1);
  const adj = Math.min(2, deaths * 0.5) + (fast ? 1 : 0);
  const plan = Array.from({ length: total }, (_, i) => {
    const text = r.type === 'lights' && i === total - 1;
    let sec = lo + rnd() * (hi - lo);
    if (r.type === 'lights') sec /= 2;
    if (r.type === 'ice') sec = Math.max(sec, 5);
    sec -= adj;
    if (text) sec = sec * 2 + 4;
    // mix door kinds: buttons, true/false, typed. more typed doors on higher tiers and floors
    let kind = null;
    if (!text && i > 0 && (r.type === 'corridor' || r.type === 'lights' || r.type === 'tug')) {
      const fl = Math.max(1, r.game || 1);
      const pText = r.type === 'tug' ? 0 : ({ casual: 0.08, fan: 0.18, real: 0.3 }[r.tier] || 0.18) + (fl - 1) * 0.08;
      const pTf = r.type === 'lights' ? 0.1 : 0.2;
      const x = rnd();
      if (x < pText) kind = 'text'; else if (x < pText + pTf) kind = 'tf';
    }
    if (kind === 'text') { sec = sec * 2 + 4; }
    return { sec: Math.round(clamp(sec, 3, text || kind === 'text' ? 20 : 12) * 10) / 10, speedup: !text && !kind && rnd() < 0.25, event: null, adj, text: text || kind === 'text', kind };
  });
  if (r.type === 'corridor' || r.type === 'lights') {
    const last = total - 1;
    if (total >= 6) { // one surge per run: 3 quick questions, double points, half time
      const s0 = 2 + Math.floor(rnd() * Math.max(1, total - 5));
      for (let i = s0; i < s0 + 3 && i < last; i++) { if (plan[i].text) continue; plan[i].event = 'surge'; plan[i].sec = Math.max(3, Math.round(plan[i].sec * 5) / 10); plan[i].speedup = false; }
    }
    const free = plan.map((pl, i) => (!pl.event && i > 0 && i < last && !pl.text ? i : -1)).filter((i) => i >= 0);
    if (free.length && rnd() < 0.6) { const i = free.splice(Math.floor(rnd() * free.length), 1)[0]; plan[i].event = 'blackout'; plan[i].sec = Math.max(plan[i].sec, 5); }
    if (free.length && rnd() < 0.4) { const i = free[Math.floor(rnd() * free.length)]; plan[i].event = 'glitch'; plan[i].speedup = false; }
  }
  return plan;
}
function applyPlan(it, pl, r) {
  if (!pl) { it.sec = r.sec; return; }
  let sec = pl.sec;
  if (pl.kind === 'text' && it.type !== 'text') sec = Math.max(3, Math.round(((pl.sec - 4) / 2) * 10) / 10);
  if (it.bsec && !pl.event && !pl.text && it.type !== 'text') sec = Math.round(clamp(it.bsec * (r.type === 'lights' ? 0.5 : 1) - pl.adj, 3, 12) * 10) / 10;
  if (it.type === 'text' && !pl.text) sec = Math.min(20, sec * 2 + 4);
  it.sec = sec; it.speedup = pl.speedup && it.type !== 'text'; it.event = pl.event;
}
function mulberry(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function intercom(p, src, r) {
  const g = prog(p, src.id), lines = [];
  const killer = Object.entries(g.killers || {}).sort((a, b) => b[1] - a[1])[0]?.[0];
  const deaths = g.deaths[r.game] || 0;
  const t = src.title.toLowerCase();
  if (killer && deaths) lines.push(`you died on ${killer.toLowerCase()} last time. it's coming back.`);
  if (g.slow) lines.push(`you were slow on ${g.slow.toLowerCase()} last time.`);
  if (!killer && !g.slow) lines.push(p.totals.answered ? `player ${String(p.num).padStart(3, '0')}. back again.` : `player ${String(p.num).padStart(3, '0')}. you say you know ${t}. prove it.`);
  if (p.streak >= 3) lines.push(`${p.streak} in a row. the cable is getting thinner.`);
  if (r.type === 'lights') lines.push('lights out. everything that ever killed you, half the time.');
  return lines.slice(0, 2);
}
function dailyKey() { return new Date().toISOString().slice(0, 10); }
function dailySpec(day = dailyKey()) {
  const h = parseInt(crypto.createHash('md5').update(day).digest('hex').slice(0, 8), 16);
  const c = CATALOG[h % CATALOG.length];
  return { day, catalogId: c.id, title: c.title, emoji: c.emoji, n: 8, sec: 10, tier: 'fan' };
}
async function ensureDaily(day = dailyKey()) {
  let d = load('daily', day);
  if (d && d.items?.length) return d;
  if (inflight.has('daily' + day)) return inflight.get('daily' + day);
  const pr = (async () => {
    let spec = dailySpec(day);
    let src = getSource('f_' + spec.catalogId);
    const fake = { asked: {}, id: 'daily' };
    let { qs, via } = await pickQuestions(fake, src, 0, src.units.length - 1, spec.tier, spec.n, { deadlineMs: 20000 });
    if (qs.length < spec.n) { // LLM down and no bank for this title: fall back to a title with a built-in bank
      const banked = CATALOG.filter((c) => BANK[c.id]);
      const c = banked[parseInt(crypto.createHash('md5').update(day).digest('hex').slice(0, 6), 16) % banked.length];
      spec = { ...spec, catalogId: c.id, title: c.title, emoji: c.emoji };
      src = getSource('f_' + c.id);
      ({ qs, via } = await pickQuestions(fake, src, 0, src.units.length - 1, spec.tier, spec.n, { deadlineMs: 1 }));
    }
    d = { ...spec, sid: src.id, via, items: qs.map((b) => toItem(b, 'mcq')), results: [] };
    save('daily', day, d);
    return d;
  })().finally(() => inflight.delete('daily' + day));
  inflight.set('daily' + day, pr);
  return pr;
}

function notePace(p, r) {
  if (r.daily || !r.fracs?.length) return;
  const g = prog(p, r.sid);
  const avg = r.fracs.reduce((a, x) => a + x.f, 0) / r.fracs.length;
  g.avgFrac = Math.round(((g.avgFrac ?? avg) * 0.5 + avg * 0.5) * 100) / 100;
  const slow = [...r.fracs].sort((a, b) => b.f - a.f)[0];
  if (slow && slow.f > 0.55) g.slow = slow.t; else delete g.slow;
}
function recordDeath(p, r, it, reason) {
  r.status = 'dead'; notePace(p, r);
  p.totals.deaths++; p.streak = 0;
  if (r.daily) { const d = load('daily', r.day); const left = r.left[r.at] ?? START_PLAYERS; p.daily[r.day] = { reached: r.at, n: r.items.length, left, dead: true }; d.results.push({ num: p.num, name: p.name, reached: r.at, left, dead: true, at: Date.now() }); save('daily', r.day, d); }
  else {
    const g = prog(p, r.sid);
    g.deaths[r.game] = (g.deaths[r.game] || 0) + 1;
    if (it) { g.killers[it.t] = Date.now(); const k = Object.keys(g.killers); if (k.length > 8) delete g.killers[k[0]]; }
    if (r.type === 'ice') g.glass[r.game] = (r.startPanel || 0) + r.at;
    if (it) p.weak[r.sid] = [...(p.weak[r.sid] || []).filter((w) => w.base.q !== it.base.q), { base: it.base, t: it.t, at: Date.now() }].slice(-20);
  }
  p.bestStreak = Math.max(p.bestStreak, p.streak);
  save('players', p.id, p);
  return { reason, killer: it?.t };
}
function recordSurvive(p, r) {
  r.status = 'survived'; notePace(p, r);
  p.totals.survived++; p.streak++; p.bestStreak = Math.max(p.bestStreak, p.streak);
  if (r.daily) { const d = load('daily', r.day); p.daily[r.day] = { reached: r.items.length, n: r.items.length, left: r.left[r.items.length - 1], dead: false }; d.results.push({ num: p.num, name: p.name, reached: r.items.length, left: r.left[r.items.length - 1], dead: false, at: Date.now() }); save('daily', r.day, d); }
  else if (r.game) {
    const g = prog(p, r.sid);
    g.survived[r.game] = true; g.unlocked = Math.max(g.unlocked, Math.min(4, r.game + 1)); delete g.glass[r.game];
    if (r.game === 4) g.final = true;
  }
  save('players', p.id, p);
}

// ---------- article fetch ----------
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', mdash: '-', ndash: '-', hellip: '…' };
const decode = (s) => s.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e) => (e[0] === '#' ? String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : ENT[e.toLowerCase()] ?? m));
function extractArticle(html) {
  const meta = (n) => (html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${n}["'][^>]*content=["']([^"']+)`, 'i')) || [])[1];
  let title = decode(meta('og:title') || (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || 'Untitled').trim();
  let body = html.replace(/<(script|style|noscript|svg|nav|footer|header|aside|form|figure|iframe)[\s\S]*?<\/\1>/gi, ' ');
  const art = body.match(/<article[\s\S]*?<\/article>/gi);
  if (art) { const best = art.sort((a, b) => b.length - a.length)[0]; if (best.length > 2000) body = best; }
  const blocks = [];
  body.replace(/<(p|h[1-3]|li|blockquote)[^>]*>([\s\S]*?)<\/\1>/gi, (_, tag, inner) => {
    const t = decode(inner.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
    if (t.length >= (tag[0] === 'h' ? 3 : 40)) blocks.push(t);
  });
  return { title: title.slice(0, 120), text: blocks.join('\n\n') };
}
// optional grounding for typed topics: Wikipedia REST summary, abandoned after 1.5s
async function wikiSummary(title) {
  try {
    const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 1500);
    const r = await fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title.replace(/ /g, '_'))}?redirect=true`, { signal: ctrl.signal, headers: { 'User-Agent': 'ProveIt/1.0 (Fly.io Hacksgiving game)' } });
    clearTimeout(t);
    if (!r.ok) return null;
    const j = await r.json();
    return j.type === 'disambiguation' ? null : String(j.extract || '').slice(0, 2000) || null;
  } catch { return null; }
}
function blockedHost(h) {
  return /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|0\.|\[?::1\]?|.*\.internal$)/i.test(h);
}

// ---------- http ----------
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.ttf': 'font/ttf', '.woff2': 'font/woff2' };
function send(res, code, obj, type = 'application/json') {
  const body = type === 'application/json' ? JSON.stringify(obj) : obj;
  res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' });
  res.end(body);
}
function readBody(req, limit = 15e6) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', (c) => { size += c.length; if (size > limit) { reject(new Error('too big')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}); } catch (e) { reject(e); } });
  });
}
const baseUrl = (req) => `${req.headers['x-forwarded-proto'] || (req.headers.host?.includes('localhost') ? 'http' : 'https')}://${req.headers.host}`;
function sourceView(src, p) {
  const g = p ? prog(p, src.id) : { unlocked: 1, survived: {}, deaths: {}, glass: {}, killers: {} };
  return {
    id: src.id, note: src.note, arena: src.arena, title: src.title, kind: src.kind, emoji: src.emoji, color: src.color, unit: src.unit, url: src.url,
    units: src.units.map((u, i) => ({ i, name: u.name, words: u.text ? u.text.split(/\s+/).length : undefined })),
    games: ladder(src).map((x) => ({ ...x, locked: x.k > g.unlocked, survived: !!g.survived[x.k], deaths: g.deaths[x.k] || 0, glassAt: g.glass[x.k] || 0 })),
    killers: Object.keys(g.killers || {}).slice(-3).reverse(), final: !!g.final, hasBank: !!BANK[src.bank],
  };
}

async function api(req, res, url) {
  const parts = url.pathname.split('/').filter(Boolean); // ['api', ...]
  const M = req.method;
  if (parts[1] === 'log') return send(res, 200, { log: GLOG.slice(-25).reverse() });
  if (parts[1] === 'health') {
    return send(res, 200, { ok: true, game: 'prove-it', scene: SCENE, sprite: process.env.SPRITE_NAME || null, llm: llm.stats(), players: fs.readdirSync(path.join(DATA, 'players')).length, sources: fs.readdirSync(path.join(DATA, 'sources')).length, daily: dailySpec() });
  }
  if (parts[1] === 'catalog') return send(res, 200, { titles: CATALOG.map((c) => ({ id: 'f_' + c.id, title: c.title, kind: c.kind, emoji: c.emoji, color: c.color, unit: c.unit, units: c.units.length, hero: !!c.hero, bonus: !!c.bonus })), tiers: Object.entries(TIERS).map(([k, v]) => ({ k, label: v.label })) });
  if (parts[1] === 'player' && M === 'POST') {
    const b = await readBody(req);
    let p = getPlayer(b.id);
    if (!p) p = newPlayer(b.name);
    else if (b.name) { p.name = String(b.name).slice(0, 24); save('players', p.id, p); }
    return send(res, 200, publicPlayer(p));
  }
  if (parts[1] === 'player' && parts[2]) {
    const p = getPlayer(parts[2]); if (!p) return send(res, 404, { error: 'no such player' });
    return send(res, 200, publicPlayer(p));
  }
  if (parts[1] === 'source' && parts[2] === 'custom' && M === 'POST') {
    const b = await readBody(req);
    const title = String(b.title || '').trim().slice(0, 60);
    if (title.length < 2) return send(res, 400, { error: 'type a title' });
    const sid = 'c_' + title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40);
    let src = load('sources', sid);
    if (!src) {
      src = { id: sid, arena: 'fandom', title, kind: 'title', emoji: '🎞️', color: '#ff6a2b', unit: 'Part', units: [{ name: 'The beginning' }, { name: 'The middle' }, { name: 'The ending' }], created: Date.now() };
      save('sources', sid, src);
      glog(`new topic typed: ${title}`);
      wikiSummary(title).then((w) => { if (w) { src.wiki = w; save('sources', sid, src); glog(`read the wikipedia summary for ${title}`); } });
    }
    return send(res, 200, sourceView(src, getPlayer(b.pid)));
  }
  if (parts[1] === 'source' && parts[2] === 'study' && M === 'POST') {
    const b = await readBody(req);
    let text = String(b.text || ''), note = null;
    if (b.pdfBase64) {
      const tmp = path.join('/tmp', 'up-' + rid(6) + '.pdf');
      fs.writeFileSync(tmp, Buffer.from(b.pdfBase64, 'base64'));
      let pages = 0;
      await new Promise((resolve) => execFile('pdfinfo', [tmp], { timeout: 5000 }, (err, out) => { pages = Number(((out || '').match(/Pages:\s+(\d+)/) || [])[1] || 0); resolve(); }));
      text = await new Promise((resolve) => execFile('pdftotext', ['-enc', 'UTF-8', '-f', '1', '-l', '30', tmp, '-'], { timeout: 15000, maxBuffer: 30e6 }, (err, out) => { fs.rmSync(tmp, { force: true }); resolve(err ? '' : out); }));
      if (text.replace(/\s/g, '').length < 200) return send(res, 400, { error: 'this looks like a scan, paste the text instead' });
      if (pages > 30) note = `read the first 30 pages (this PDF has ${pages}).`;
    }
    const words = text.split(/\s+/);
    if (words.length > 20000) { text = words.slice(0, 20000).join(' '); note = note || 'read the first 20,000 words.'; }
    if (text.split(/\s+/).length < 60) return send(res, 400, { error: 'need at least ~60 words of notes' });
    const units = segmentText(text.slice(0, 400000), 'study');
    const src = { note, id: 's_' + rid(6), arena: 'study', title: String(b.title || 'My notes').slice(0, 60), kind: 'notes', emoji: '📚', color: '#249f9c', unit: 'Section', units, created: Date.now(), by: b.pid };
    save('sources', src.id, src); glog(`read notes "${src.title}": ${units.length} sections${note ? ', ' + note : ''}`);
    { const g1 = ladder(src)[0]; fillPool(src, g1.from, g1.to, 'fan', 10).catch(() => {}); }
    return send(res, 200, sourceView(src, getPlayer(b.pid)));
  }
  if (parts[1] === 'source' && parts[2] === 'article' && M === 'POST') {
    const b = await readBody(req);
    let u; try { u = new URL(String(b.url || '').trim()); } catch { return send(res, 400, { error: 'that is not a link' }); }
    if (!/^https?:$/.test(u.protocol) || blockedHost(u.hostname)) return send(res, 400, { error: 'that link is not allowed' });
    const sid = 'a_' + crypto.createHash('sha1').update(u.href).digest('hex').slice(0, 10);
    let src = load('sources', sid);
    if (!src) {
      let html;
      try {
        const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 12000);
        const r = await fetch(u.href, { signal: ctrl.signal, redirect: 'follow', headers: { 'User-Agent': 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131 Mobile Safari/537.36 ProveIt/1.0', Accept: 'text/html,*/*' } });
        clearTimeout(t);
        if (!r.ok) return send(res, 400, { error: `that page answered ${r.status}` });
        html = (await r.text()).slice(0, 3e6);
      } catch (e) { return send(res, 400, { error: 'could not open that page' }); }
      const { title, text } = extractArticle(html);
      if (text.split(/\s+/).length < 150) return send(res, 400, { error: 'could not find enough article text on that page' });
      src = { id: sid, arena: 'article', title, kind: 'article', emoji: '📰', color: '#f5b301', unit: 'Part', url: u.href, units: segmentText(text, 'article'), created: Date.now() };
      save('sources', sid, src); glog(`read an article: ${title.slice(0, 80)} (${src.units.length} parts)`);
      { const g1 = ladder(src)[0]; fillPool(src, g1.from, g1.to, 'fan', 10).catch(() => {}); }
    }
    const v = sourceView(src, getPlayer(b.pid));
    const base = baseUrl(req);
    v.share = { link: `${base}/?play=${sid}`, embed: `<iframe src="${base}/embed/${sid}" width="100%" height="140" style="border:0" title="Prove you read this"></iframe>` };
    return send(res, 200, v);
  }
  if (parts[1] === 'source' && parts[2]) {
    const src = getSource(parts[2]); if (!src) return send(res, 404, { error: 'not found' });
    const p = getPlayer(url.searchParams.get('pid'));
    const v = sourceView(src, p);
    if (src.arena === 'article') { const base = baseUrl(req); v.share = { link: `${base}/?play=${src.id}`, embed: `<iframe src="${base}/embed/${src.id}" width="100%" height="140" style="border:0" title="Prove you read this"></iframe>` }; }
    // warm the pool for the next game this player will face
    const tier = url.searchParams.get('tier') || 'fan';
    const next = v.games.find((g) => !g.locked && !g.survived) || v.games[0];
    const key = poolKey(src.id, next.from, next.to, tier);
    if (load('pool', key, { qs: [] }).qs.length < 10) fillPool(src, next.from, next.to, tier, 10).catch(() => {});
    return send(res, 200, v);
  }
  if (parts[1] === 'daily' && M === 'GET') {
    let spec = dailySpec();
    ensureDaily().catch(() => {});
    const d = load('daily', spec.day);
    if (d?.items?.length) spec = { ...spec, catalogId: d.catalogId, title: d.title, emoji: d.emoji };
    const res2 = d?.results || [];
    const p = getPlayer(url.searchParams.get('pid'));
    return send(res, 200, { ...spec, ready: !!d?.items?.length, players: res2.length, survivors: res2.filter((x) => !x.dead).length, mine: p?.daily?.[spec.day] || null, recent: res2.slice(-8).reverse() });
  }
  if (parts[1] === 'round' && parts[2] === 'start' && M === 'POST') {
    const b = await readBody(req);
    const p = getPlayer(b.pid); if (!p) return send(res, 400, { error: 'no player' });
    const r = { id: rid(8), pid: p.id, seed: Math.floor(Math.random() * 1e6), status: 'loading', at: 0, items: [], left: [], waiters: [], done: false, started: Date.now() };
    if (b.daily) {
      let spec = dailySpec();
      const dd = load('daily', spec.day); if (dd?.items?.length) spec = { ...spec, catalogId: dd.catalogId, title: dd.title, emoji: dd.emoji };
      if (p.daily[spec.day]) return send(res, 400, { error: 'you already played today\'s Game Day', mine: p.daily[spec.day] });
      Object.assign(r, { daily: true, day: spec.day, sid: 'f_' + spec.catalogId, type: 'corridor', game: 0, name: `Game Day · ${spec.title}`, n: spec.n, sec: spec.sec, tier: spec.tier, from: 0, to: 0 });
      r.ready = ensureDaily(spec.day).then((d) => { r.sid = d.sid; r.name = `Game Day · ${d.title}`; r.items = d.items.map((x) => ({ ...x })); r.via = d.via; r.seed = parseInt(spec.day.replace(/-/g, ''), 10); r.left = r.items.map((_, i) => leftAfter(i, r.items.length, 7)); r.plan = makePlan(r, r.items.length); r.items.forEach((it, i) => applyPlan(it, r.plan[i], r)); r.done = true; r.status = r.items.length ? 'live' : 'empty'; r.waiters.splice(0).forEach((f) => f()); r.intercom = ['game day. same doors for everyone. how far do you get?']; });
    } else {
      const src = getSource(String(b.sid || '')); if (!src) return send(res, 404, { error: 'unknown title' });
      const tier = TIERS[b.tier] ? b.tier : 'fan';
      const g = prog(p, src.id);
      let game, from, to;
      if (b.custom) { game = { ...GAMES[1], k: 0, name: 'Free play' }; from = clamp(b.from | 0, 0, src.units.length - 1); to = clamp(b.to | 0, from, src.units.length - 1); }
      else {
        const L = ladder(src); const k = clamp(b.game | 0 || 1, 1, 4);
        if (k > g.unlocked) return send(res, 403, { error: 'survive the game before it first' });
        game = L[k - 1]; from = game.from; to = game.to;
      }
      const deaths = g.deaths[game.k] || 0;
      const replay = !!b.replay || deaths > 0;
      const sec = Math.max(4, Math.round(game.sec * TIERS[tier].time - Math.min(3, deaths) * 0.5));
      Object.assign(r, { sid: src.id, type: game.type, game: game.k, name: game.name, n: game.n, sec, tier, from, to, replay, startPanel: game.type === 'ice' ? g.glass[game.k] || 0 : 0 });
      r.intercom = intercom(p, src, r);
      r.ready = buildRound(r, p, src);
      // prefetch the next game's questions in the background
      if (game.k && game.k < 4) { const nx = ladder(src)[game.k]; setTimeout(() => fillPool(src, nx.from, nx.to, tier, 10).catch(() => {}), 2500); }
    }
    rounds.set(r.id, r);
    r.ready = r.ready.catch((e) => { console.error('round build failed', e); r.done = true; if (!r.items.length) r.status = 'empty'; r.waiters.splice(0).forEach((f) => f()); });
    const p2 = getPlayer(p.id); const deathsNow = r.daily ? 0 : (prog(p2, r.sid).deaths[r.game] || 0);
    return send(res, 200, { id: r.id, type: r.type, name: r.name, game: r.game, n: r.n, sec: r.sec, tier: r.tier, startPanel: r.startPanel || 0, replay: !!r.replay, deaths: deathsNow, killers: r.daily ? [] : Object.keys(prog(p2, r.sid).killers || {}).slice(-3).reverse(), ghost: ghostFor(r), intercom: r.intercom || [], scene: SCENE });
  }
  if (parts[1] === 'round' && parts[2]) {
    const r = rounds.get(parts[2]); if (!r) return send(res, 404, { error: 'round expired' });
    if (parts[3] === 'q') {
      const i = parts[4] | 0;
      const t0 = Date.now();
      while (!r.items[i] && !r.done && Date.now() - t0 < 40000) await new Promise((f) => { r.waiters.push(f); setTimeout(f, 5000); });
      if (!r.items.length) return send(res, 503, { error: 'the game master could not think of questions. try again in a minute.' });
      const item = publicItem(r, i);
      if (!item) {
        // only count it as survived once the last door was actually answered right (a prefetch must not end the round early)
        if (r.type !== 'tug' && r.done && r.status === 'live' && i === r.items.length && r.lastOk === i - 1) { const p = getPlayer(r.pid); recordSurvive(p, r); return send(res, 200, { survived: true, player: publicPlayer(getPlayer(p.id)), left: r.left[i - 1] }); }
        return send(res, 404, { error: 'no more questions' });
      }
      if (!r.served) r.served = {};
      r.served[i] = Date.now();
      return send(res, 200, { ...item, via: r.via });
    }
    if (parts[3] === 'answer' && M === 'POST') {
      const b = await readBody(req);
      const p = getPlayer(r.pid);
      const i = b.i | 0; const it = r.items[i];
      if (!it || r.status !== 'live') return send(res, 400, { error: 'round is over', status: r.status });
      r.at = i;
      let correct = false;
      r.fracs = r.fracs || []; if (!b.timedOut) r.fracs.push({ f: clamp((b.ms || 0) / 1000 / (it.sec || r.sec), 0, 1), t: it.t });
      if (b.timedOut) correct = false;
      else if (it.type === 'mcq') correct = (b.choice | 0) === it.answer;
      else if (it.type === 'tf') correct = !!b.tf === it.answer;
      else correct = textMatches(b.text || '', it.answerText, it.accept);
      p.totals.answered++; if (correct) { p.totals.correct++; r.lastOk = i; }
      const out = { correct, answerText: it.answerText, why: it.why, topic: it.t, left: r.left[i] };
      if (it.type === 'tf') out.truth = it.answer;
      if (it.type === 'mcq') out.answer = it.answer;
      if (r.type === 'tug') { save('players', p.id, p); return send(res, 200, { ...out, status: 'live' }); }
      if (!correct && it.event === 'glitch') { out.free = true; out.status = r.done && i >= r.items.length - 1 ? (recordSurvive(p, r), 'survived') : 'live'; save('players', p.id, p); out.player = publicPlayer(getPlayer(p.id)); return send(res, 200, out); }
      if (!correct) {
        Object.assign(out, recordDeath(p, r, it, b.timedOut ? 'Too slow. The door slammed.' : r.type === 'ice' ? 'The ice cracked.' : 'Wrong. The door slammed shut.'));
        out.status = 'dead'; out.leftWhenDied = r.left[i - 1] ?? START_PLAYERS;
      } else if (r.done && i >= r.items.length - 1) { recordSurvive(p, r); out.status = 'survived'; }
      else { save('players', p.id, p); out.status = 'live'; }
      out.player = publicPlayer(getPlayer(p.id));
      return send(res, 200, out);
    }
    if (parts[3] === 'finish' && M === 'POST') { // tug of war result decided by the rope on the client
      const b = await readBody(req);
      const p = getPlayer(r.pid);
      if (r.status !== 'live') return send(res, 400, { error: 'round is over' });
      let out;
      if (b.won) { recordSurvive(p, r); out = { status: 'survived' }; }
      else { const it = r.items[clamp(b.i | 0, 0, r.items.length - 1)]; out = { status: 'dead', ...recordDeath(p, r, it, 'The ghost dragged you over the edge.'), answerText: it?.answerText, leftWhenDied: r.left[b.i | 0] ?? START_PLAYERS }; }
      out.player = publicPlayer(getPlayer(p.id));
      return send(res, 200, out);
    }
  }
  if (parts[1] === 'board') {
    const ps = fs.readdirSync(path.join(DATA, 'players')).filter((f) => f.endsWith('.json')).map((f) => load('players', f.slice(0, -5))).filter(Boolean);
    const top = ps.sort((a, b) => b.streak - a.streak || b.totals.survived - a.totals.survived).slice(0, 15).map((p) => ({ num: p.num, name: p.name, streak: p.streak, rank: rankFor(p.streak), survived: p.totals.survived, deaths: p.totals.deaths }));
    return send(res, 200, { top, total: ps.length });
  }
  return send(res, 404, { error: 'no route' });
}
function ghostFor(r) {
  if (r.type !== 'tug') return null;
  const ps = fs.readdirSync(path.join(DATA, 'players')).filter((f) => f.endsWith('.json')).map((f) => load('players', f.slice(0, -5))).filter((p) => p && p.id !== r.pid && p.totals.survived > 0);
  const best = ps.sort((a, b) => b.totals.correct / Math.max(1, b.totals.answered) - a.totals.correct / Math.max(1, a.totals.answered))[0];
  const pull = { casual: 3600, fan: 2700, real: 1900 }[r.tier] || 2700;
  return best ? { name: `ghost of Player ${String(best.num).padStart(3, '0')}`, num: best.num, pullMs: pull } : { name: 'the house ghost', num: 0, pullMs: pull };
}

function embedPage(req, sid) {
  const src = getSource(sid);
  const base = baseUrl(req);
  const title = src ? src.title.replace(/[<>&"]/g, '') : 'this article';
  return `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><style>@font-face{font-family:IS;src:url(${base}/fonts/InstrumentSerif-Regular.ttf)}@font-face{font-family:IS;font-style:italic;src:url(${base}/fonts/InstrumentSerif-Italic.ttf)}@font-face{font-family:JB;src:url(${base}/fonts/JetBrainsMono.ttf)}body{margin:0;background:transparent}a{display:flex;gap:16px;align-items:center;padding:16px 18px;background:#f1eee7;color:#0d0d0c;text-decoration:none;border-top:2px solid #0d0d0c;border-bottom:1px solid #0d0d0c}.d{flex:none;width:30px;height:48px;background:#0d0d0c;position:relative}.d:after{content:"";position:absolute;right:-5px;top:0;bottom:0;width:5px;background:#e2321b}.t{font:400 23px/1.05 IS,Georgia,serif;letter-spacing:-.01em}.t em{font-style:italic}.m{display:block;margin-top:6px;font:600 10px JB,monospace;letter-spacing:.12em;text-transform:uppercase;color:#8b877e}.m b{color:#e2321b;font-weight:600}.go{margin-left:auto;font:600 11px JB,monospace;letter-spacing:.12em;text-transform:uppercase;white-space:nowrap}</style><a href="${base}/?play=${sid}" target="_blank" rel="noopener"><span class="d"></span><span><span class="t">Did you really read <em>${title}</em>?</span><span class="m">One wrong answer and you are out · <b>Prove it</b></span></span><span class="go">Prove it &#8594;</span></a>`;
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  try {
    if (url.pathname.startsWith('/api/')) return await api(req, res, url);
    if (url.pathname.startsWith('/embed/')) return send(res, 200, embedPage(req, url.pathname.split('/')[2] || ''), 'text/html; charset=utf-8');
    let f = path.normalize(path.join(PUB, url.pathname === '/' ? 'index.html' : url.pathname));
    if (!f.startsWith(PUB) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(PUB, 'index.html');
    res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream', 'Cache-Control': f.endsWith('.html') ? 'no-cache' : 'public, max-age=300' });
    fs.createReadStream(f).pipe(res);
  } catch (e) {
    console.error(e);
    if (!res.headersSent) send(res, 500, { error: 'game master tripped: ' + e.message });
  }
});
server.listen(PORT, () => {
  console.log(`prove it on :${PORT} · llm ${llm.provider} · data ${DATA}`);
  ensureDaily().catch(() => {}); // pre-build today's Game Day
});
setInterval(() => { const cut = Date.now() - 3 * 3600e3; for (const [k, r] of rounds) if (r.started < cut) rounds.delete(k); }, 600e3).unref();
