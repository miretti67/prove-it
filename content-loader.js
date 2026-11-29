// Loads the hand-written fallback bank (content/questions.json) and merges it into the built-in one.
// Format: {titles:[{id,name,category,questions:[{tier:'casual'|'fan'|'real_one', type:'mc'|'tf'|'exact', q, choices?, answer, accept?, topic, seconds}]}]}
const fs = require('fs');
const path = require('path');
const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
const ALIAS = { avengers: 'marvel', marvelavengers: 'marvel', mcu: 'marvel', thedarkknight: 'dark-knight', darkknight: 'dark-knight', darkknighttrilogy: 'dark-knight', spiderman: 'spider-verse', spiderverse: 'spider-verse', attackontitan: 'aot', jujutsukaisen: 'jjk', harrypotter: 'harry-potter', starwars: 'star-wars', onepiece: 'one-piece', demonslayer: 'demon-slayer', deathnote: 'death-note', sololeveling: 'solo-leveling', dragonball: 'dragon-ball', lordoftherings: 'lotr', breakingbad: 'breaking-bad' };
function convert(q) {
  const tier = q.tier === 'real_one' ? 'real' : q.tier === 'casual' ? 'casual' : 'fan';
  const base = { tier, t: String(q.topic || 'misc').slice(0, 40), sec: Number(q.seconds) || undefined, why: q.why || '', curated: true };
  if (q.type === 'tf') return { ...base, kind: 'tf', q: q.q, truth: q.answer === true || String(q.answer).toLowerCase() === 'true' };
  if (q.type === 'exact') return { ...base, kind: 'exact', q: q.q, answer: String(q.answer), accept: (q.accept || []).map(String) };
  const c = (q.choices || []).map(String);
  const a = typeof q.answer === 'number' ? q.answer : c.findIndex((x) => norm(x) === norm(q.answer));
  if (c.length !== 4 || a < 0) return null;
  return { ...base, kind: 'mc', q: q.q, c, a };
}
function merge(CATALOG, BANK, file = path.join(__dirname, 'content', 'questions.json')) {
  let j; try { j = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return 0; }
  let added = 0;
  for (const t of j.titles || []) {
    const keys = [norm(t.id), norm(t.name)];
    let c = CATALOG.find((x) => keys.includes(norm(x.id)) || keys.includes(norm(x.title)) || keys.some((k) => ALIAS[k] === x.id));
    if (!c) { // new title from the content pack
      c = { id: String(t.id || norm(t.name)).toLowerCase().replace(/[^a-z0-9-]/g, '-'), title: t.name, kind: t.category === 'anime' ? 'anime' : 'movie', emoji: t.emoji || '🎞️', color: t.color || '#ff6a2b', unit: 'Part', units: ['The beginning', 'The middle', 'The ending'] };
      CATALOG.push(c);
    }
    const qs = (t.questions || []).map(convert).filter(Boolean);
    BANK[c.id] = [...qs, ...(BANK[c.id] || [])];
    added += qs.length;
  }
  console.log(`[content] merged ${added} curated questions from ${path.basename(file)}`);
  return added;
}
module.exports = { merge };
