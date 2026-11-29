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
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  page.on('pageerror', (e) => console.log('pageerror:', e.message));
  page.on('dialog', (d) => d.accept());
  const shot = async (n) => { await page.screenshot({ path: `${OUT}/${n}.png` }); console.log('shot', n); };
  await page.goto(BASE + '/', { waitUntil: 'networkidle0' });
  await sleep(800); await page.type('#in-name', process.env.SHOT_NAME || 'Elijah'); await sleep(500);
  await shot('01-title');
  await page.click('#btn-accept');
  await page.waitForSelector('#s-lobby.active'); await sleep(1500);
  await shot('02-lobby');
  await page.click('.tile[data-sid="f_naruto"]');
  await page.waitForSelector('#s-source.active'); await sleep(500);
  await page.click('#tiers button[data-t="real"]'); await sleep(900);
  await shot('03-ladder-real-one');
  const state = () => page.evaluate(() => ({ q: document.querySelector('#q-text').textContent, tf: document.querySelector('#answers').classList.contains('tf'), text: !document.querySelector('#precision').classList.contains('hidden'), ev: document.querySelector('#event-tag').classList.contains('hidden') ? null : document.querySelector('#event-tag').textContent, locked: document.querySelector('#answers').classList.contains('locked'), over: !document.querySelector('#result').classList.contains('hidden') }));
  async function answerNow(wrong) {
    const st = await state(); const right = ANS[st.q];
    if (st.text) { await page.type('#in-precision', wrong ? 'no idea' : right || 'x'); return page.click('#precision .btn'); }
    if (st.tf) { let t = right ? right === 'True' : true; if (wrong) t = !t; return page.click(`#answers .ans[data-v="${t ? 1 : 0}"]`); }
    const texts = await page.$$eval('#answers .ans', (bs) => bs.map((b) => b.textContent.slice(1)));
    let idx = right ? texts.findIndex((t) => t === right) : 0; if (idx < 0) idx = 0; if (wrong) idx = (idx + 1) % texts.length;
    const btns = await page.$$('#answers .ans'); await btns[idx].click();
  }
  async function run(prefix, { dieAt = -1, shots = {} } = {}) {
    await page.waitForSelector('#intro:not(.hidden)'); await sleep(1100);
    if (shots.intro) await shot(prefix + '-intro');
    await page.waitForSelector('#intro.hidden', { timeout: 45000 });
    let gotSurge = false;
    for (let k = 0; k < 20; k++) {
      await page.waitForFunction(() => !document.querySelector('#answers').classList.contains('locked') || !document.querySelector('#result').classList.contains('hidden') || !document.querySelector('#lift').classList.contains('hidden'), { timeout: 30000 });
      if (await page.$eval('#lift', (e) => !e.classList.contains('hidden'))) break;
      const st = await state(); if (st.over) break;
      await sleep(350);
      if (k === 0 && shots.q) await shot(prefix + '-door');
      let tookTime = false;
      if (k >= 1 && shots.tunnel && !shots.tunnelDone) { const sec = await page.evaluate(() => (G.q.event === 'glitch' ? 0 : G.q.sec)); if (sec >= 4.5) { shots.tunnelDone = true; tookTime = true; await sleep(sec * 1000 - 1700); await shot(prefix + '-tunnel'); } }
      if (st.ev && /SURGE/.test(st.ev) && !gotSurge && shots.surge) { gotSurge = true; await sleep(300); await shot(prefix + '-surge'); }
      if (st.ev && /BLACKOUT/.test(st.ev) && shots.blackout && !tookTime) { await sleep(1100); await shot(prefix + '-blackout'); }
      const wrong = k === dieAt;
      await answerNow(wrong);
      if (wrong) { await sleep(900); await shot(prefix + '-fall'); break; }
      if (k === 0 && shots.open) { await sleep(330); await shot(prefix + '-door-open'); }
    }
    await page.waitForFunction(() => !document.querySelector('#result').classList.contains('hidden') || !document.querySelector('#lift').classList.contains('hidden'), { timeout: 40000 });
    if (await page.$eval('#lift', (e) => !e.classList.contains('hidden'))) { await sleep(600); await shot(prefix + '-elevator'); await sleep(700); await shot(prefix + '-elevator-up'); return 'lift'; }
    await sleep(800);
    await shot(prefix + '-result');
  }
  await page.click('#ladder .gcard[data-k="1"]');
  await run('04', { dieAt: 4, shots: { intro: true, q: true, open: true, tunnel: true, surge: true, blackout: true } });
  await page.click('#res-again');
  await page.waitForSelector('#intro:not(.hidden)'); await sleep(1300); await shot('05-rerun-intro');
  const how = await run('05', { shots: { q: true, surge: true } });
  if (how === 'lift') {
    await page.waitForSelector('#intro:not(.hidden)', { timeout: 20000 }); await sleep(1000); await shot('06-floor2-intro');
    await page.waitForSelector('#intro.hidden', { timeout: 45000 }); await sleep(600); await shot('06-floor2-ice');
    await page.click('#g-quit'); await page.waitForSelector('#result:not(.hidden)', { timeout: 20000 }); await sleep(1500);
  }
  await page.click('#res-back'); await page.waitForSelector('#s-source.active'); await sleep(700);
  await shot('06-ladder-after');
  await page.click('[data-back]'); await page.waitForSelector('#s-lobby.active'); await sleep(600);
  await page.click('#tabs button[data-tab="study"]'); await sleep(400); await shot('07-study-tab');
  await page.click('#tabs button[data-tab="article"]'); await sleep(400); await shot('08-articles-tab');
  await page.goto(BASE + '/?end=1', { waitUntil: 'networkidle0' }); await sleep(1500); await shot('09-end-card');
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
