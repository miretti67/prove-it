// Phone-width playthrough of the demo beats + screenshots. Usage: node scripts/shots.js [baseUrl]
// Needs puppeteer-core and Chrome. Knows the bank answers, so it can survive on bank questions.
const puppeteer = require(process.env.PUPPETEER_PATH || 'puppeteer-core');
const fs = require('fs');
const { CATALOG, BANK } = require('../catalog');
require('../content-loader').merge(CATALOG, BANK);
const BASE = process.argv[2] || 'http://localhost:8090';
const OUT = process.env.SHOTS_OUT || __dirname + '/../shots';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ANS = {};
for (const list of Object.values(BANK)) for (const b of list) ANS[b.q] = b.kind === 'tf' ? (b.truth ? 'True' : 'False') : b.kind === 'exact' ? b.answer : b.c[b.a];
(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'], userDataDir: '/tmp/pi-shots-' + Date.now() });
  const page = await browser.newPage();
  await page.setViewport({ width: 430, height: 932, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  page.on('pageerror', (e) => console.log('pageerror:', e.message));
  page.on('dialog', (d) => d.accept());
  page.on('console', (m) => { if (m.type() === 'error') console.log('console:', m.text()); });
  const done = new Set();
  const shot = async (n, full) => { await page.screenshot({ path: `${OUT}/${n}.png`, fullPage: !!full }); done.add(n); console.log('shot', n); };
  await page.goto(BASE + '/', { waitUntil: 'networkidle0' });
  await sleep(1200); await page.type('#in-name', process.env.SHOT_NAME || 'Elijah'); await sleep(400);
  await shot('01-title');
  await page.click('#btn-accept');
  await page.waitForSelector('#s-lobby.active'); await sleep(1500);
  await shot('02-start');
  await page.click('.tile[data-sid="f_naruto"]');
  await page.waitForSelector('#s-source.active'); await sleep(500);
  await page.click('#tiers button[data-t="real"]'); await sleep(900);
  await shot('03-floors-real-one');
  const state = () => page.evaluate(() => ({ q: document.querySelector('#q-text').textContent, claim: document.querySelector('#q-claim').classList.contains('hidden') ? '' : document.querySelector('#q-claim').textContent, tf: document.querySelector('#answers').classList.contains('tf'), text: !document.querySelector('#precision').classList.contains('hidden'), ev: document.querySelector('#event-tag').classList.contains('hidden') ? null : document.querySelector('#event-tag').textContent, type: G.r.type, over: !document.querySelector('#result').classList.contains('hidden') }));
  async function answerNow(wrong, st) {
    const right = ANS[st.q];
    if (st.text) { await page.type('#in-precision', wrong ? 'no idea' : right || 'x'); return page.click('#precision .go'); }
    if (st.tf) {
      let t;
      if (st.claim) { const m = st.claim.match(/The answer is (.*)\. True or false\?/); t = m && right ? m[1] === right : true; }
      else t = right ? right === 'True' : true;
      if (wrong) t = !t; return page.click(`#answers .ans[data-v="${t ? 1 : 0}"]`);
    }
    const texts = await page.$$eval('#answers .ans .t', (bs) => bs.map((b) => b.textContent));
    let idx = right ? texts.findIndex((t) => t === right) : 0; if (idx < 0) idx = 0; if (wrong) idx = (idx + 1) % texts.length;
    const btns = await page.$$('#answers .ans'); await btns[idx].click();
  }
  const ready = () => readyRaw().catch(async (e) => { await page.screenshot({ path: OUT + '/zz-stuck.png' }); console.log('stuck', JSON.stringify(await page.evaluate(() => ({ active: document.querySelector('.screen.active')?.id, cls: document.querySelector('#answers').className, over: G.over, answered: G.answered, q: G.q && { i: G.q.i, n: G.q.n, type: G.q.type }, pos: G.pos, toast: document.querySelector('#toast').textContent })))); throw e; });
  const readyRaw = () => page.waitForFunction(() => !document.querySelector('#answers').classList.contains('locked') || !document.querySelector('#result').classList.contains('hidden') || !document.querySelector('#lift').classList.contains('hidden') || !document.querySelector('#intro').classList.contains('hidden'), { timeout: 30000 });
  async function run(prefix, { dieAt = -1, shots = {} } = {}) {
    await page.waitForSelector('#intro:not(.hidden)'); await sleep(1100);
    if (shots.intro) await shot(prefix + '-intro');
    await page.waitForSelector('#intro.hidden', { timeout: 45000 });
    for (let k = 0; k < 24; k++) {
      await ready();
      if (await page.$eval('#lift', (e) => !e.classList.contains('hidden'))) break;
      if (await page.$eval('#intro', (e) => !e.classList.contains('hidden'))) break;
      const st = await state(); if (st.over) break;
      await sleep(400);
      if (k === 0 && shots.q) await shot(prefix + '-door');
      if (shots.scene && k === 1) await shot(prefix + '-scene');
      if (st.text && shots.typed && !done.has('10-typed-door')) { const r = ANS[st.q] || 'answer'; await page.type('#in-precision', r.slice(0, Math.max(3, r.length - 3))); await sleep(400); await shot('10-typed-door'); await page.$eval('#in-precision', (e) => (e.value = '')); }
      if (st.tf && st.type === 'corridor' && shots.typed && !done.has('11-true-false-door')) { await shot('11-true-false-door'); }
      if (k >= 1 && shots.tunnel && !done.has(prefix + '-tunnel') && !st.text) { const sec = await page.evaluate(() => (G.q.event === 'glitch' ? 0 : G.q.sec)); if (sec >= 4.5) { await sleep(sec * 1000 - 1700); await shot(prefix + '-tunnel'); } }
      if (st.ev && /Surge/.test(st.ev) && shots.surge && !done.has(prefix + '-surge')) { await sleep(300); await shot(prefix + '-surge'); }
      if (st.ev && /Blackout/.test(st.ev) && shots.blackout && !done.has(prefix + '-blackout')) { await sleep(1100); await shot(prefix + '-blackout'); }
      const wrong = k === dieAt;
      await answerNow(wrong, st);
      if (wrong) { await sleep(700); await shot(prefix + '-slam'); break; }
      if (k === 0 && shots.open) { await sleep(380); await shot(prefix + '-door-open'); }
      if (st.text && shots.typed && !done.has('10-typed-door-right')) { await sleep(260); await shot('10-typed-door-right'); }
    }
    await page.waitForFunction(() => !document.querySelector('#result').classList.contains('hidden') || !document.querySelector('#lift').classList.contains('hidden'), { timeout: 40000 });
    if (await page.$eval('#lift', (e) => !e.classList.contains('hidden'))) { await sleep(500); if (shots.lift) await shot(prefix + '-elevator'); await sleep(900); if (shots.lift) await shot(prefix + '-elevator-up'); return 'lift'; }
    await sleep(900);
    await shot(prefix + '-result');
    return 'result';
  }
  await page.click('#ladder .gcard[data-k="1"]');
  await run('04', { dieAt: 4, shots: { intro: true, q: true, open: true, tunnel: true, surge: true, blackout: true, typed: true } });
  await page.click('#res-again');
  await page.waitForSelector('#intro:not(.hidden)'); await sleep(1300); await shot('05-rerun-intro');
  let how = await run('05', { shots: { q: true, typed: true, lift: true } });
  if (how === 'lift') how = await run('06', { shots: { intro: true, scene: true, lift: false } }); // thin ice
  if (how === 'lift') how = await run('07', { shots: { intro: true, scene: true } }); // tug of war
  if (how === 'lift') how = await run('08', { shots: { intro: true, scene: true, typed: true } }); // lights out
  if (await page.$eval('#result', (e) => e.classList.contains('hidden'))) { await page.click('#g-quit'); await page.waitForSelector('#result:not(.hidden)', { timeout: 20000 }); await sleep(1200); }
  await page.click('#res-back'); await page.waitForSelector('#s-source.active'); await sleep(700);
  await shot('09-floors-after');
  await page.click('[data-back]'); await page.waitForSelector('#s-lobby.active'); await sleep(900);
  await page.evaluate(() => document.querySelector('.glog').scrollIntoView({ block: 'center' })); await sleep(400); await shot('12-game-master-log');
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.click('#tabs button[data-tab="study"]'); await sleep(400); await shot('13-study-tab');
  await page.click('#tabs button[data-tab="article"]'); await sleep(400); await shot('14-articles-tab');
  const sid = await page.evaluate(() => fetch('/api/catalog').then((r) => r.json()).then((j) => j.titles[0].id));
  await page.setViewport({ width: 430, height: 200, deviceScaleFactor: 1 });
  await page.goto(BASE + '/embed/' + sid, { waitUntil: 'networkidle0' }); await sleep(600); await shot('15-embed-badge');
  await page.setViewport({ width: 430, height: 932, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  await page.goto(BASE + '/?end=1', { waitUntil: 'networkidle0' }); await sleep(1500); await shot('16-end-card');
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
