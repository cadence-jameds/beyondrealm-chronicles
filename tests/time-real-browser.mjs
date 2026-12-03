/** Production Chromium test. Never overrides Date/timers or writes simulation data. */
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {chromium} from '@playwright/test';

const base = path.resolve(process.env.BRC_DIST ?? 'dist');
const profile = await mkdtemp(path.join(tmpdir(), 'br-time-browser-'));
const types = {'.html':'text/html', '.js':'text/javascript', '.json':'application/json',
  '.css':'text/css', '.svg':'image/svg+xml', '.webp':'image/webp', '.png':'image/png', '.webmanifest':'application/manifest+json'};
const origin = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://127.0.0.1');
    const file = path.resolve(base, (url.pathname || '/').slice(1) || 'index.html');
    if (!file.startsWith(base + path.sep)) throw Error('unavailable');
    const bytes = await readFile(file);
    res.writeHead(200, {'content-type': types[path.extname(file)] ?? 'application/octet-stream'});
    res.end(bytes);
  } catch { res.writeHead(404).end(); }
});
await new Promise(ok => origin.listen(0, '127.0.0.1', ok));
const url = 'http://127.0.0.1:' + origin.address().port + '/';
const sleep = ms => new Promise(ok => setTimeout(ok, ms));
async function saveState(page) {
  return page.evaluate(async () => {
    const db = await new Promise((ok, fail) => {
      const req = indexedDB.open('isekai-beyondrealm-prototype-v1');
      req.onsuccess = () => ok(req.result);
      req.onerror = () => fail(req.error);
    });
    try {
      if (!db.objectStoreNames.contains('manifest')) return null;
      const tx = db.transaction(['manifest', 'activeExpedition'], 'readonly');
      const active = tx.objectStore('activeExpedition').getAll();
      const manifest = tx.objectStore('manifest').getAll();
      return await new Promise((ok, fail) => {
        tx.onabort = () => fail(tx.error);
        const req = manifest;
        req.onerror = () => fail(req.error);
        tx.oncomplete = () => {
          const c = req.result.find(row => row.recordKind === 'manifest')?.data;
          ok(c ? {wall:c.trustedWallUtcMs, cursor:c.simCursorMs, target:c.admittedTargetSimMs,
            pending:c.pendingTimeDecision, version:c.worldTimeScaleVersion, expedition:active.result.some(row=>row.recordKind==='prototype-expedition'), observedAt:Date.now()} : null);
        };
      });
    } finally { db.close(); }
  });
}
async function waitSave(page, matches) {
  for (let i = 0; i < 120; i++) {
    const s = await saveState(page);
    if (s && matches(s)) return s;
    await sleep(100);
  }
  throw Error('Timed out waiting for a committed clock sample');
}
function assertUnitDelta(before, after, minRealElapsed = 0) {
  assert.equal(after.pending, null);
  assert.equal(after.version, before.version);
  assert.equal(after.cursor, after.target);
  assert.equal(after.target-before.target, after.wall-before.wall, 'exact stored Δsim = ΔUTC');
  assert.ok(after.observedAt-before.observedAt >= minRealElapsed, 'minimum genuine time elapsed');
  assert.ok(after.observedAt-after.wall < 3200, 'display poll should not linger after sample');
}
function open(timezoneId) {
  return chromium.launchPersistentContext(profile, {headless:true, timezoneId,
    executablePath:process.env.CHROMIUM_PATH, args:['--no-sandbox']});
}
async function command(page, name) {
  await page.getByRole('button', {name, exact:true}).first().click();
  const dialog = page.locator('dialog[open]');
  if (await dialog.count()) await dialog.locator('button[type=submit]').click();
}

let context;
try {
  context = await open('Asia/Taipei');
  let page = context.pages()[0];
  await page.goto(url);
  await command(page, '展開手札');
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await page.locator('button[data-plan-open]').first().click();
  await command(page, '整備這趟遠征');
  await command(page, '檢視行程與返城');
  await command(page, '正式出征');
  const first = await waitSave(page, s => s.expedition && s.cursor > 0 && s.cursor === s.target);
  await sleep(2800);
  const foreground = await waitSave(page, s => s.cursor > first.cursor && s.cursor === s.target);
  assertUnitDelta(first, foreground, 2500);
  // Freeze the document through Chromium lifecycle control; do not spoof elapsed time.
  const session = await context.newCDPSession(page);
  await session.send('Page.setWebLifecycleState', {state:'frozen'});
  await sleep(3100);
  await session.send('Page.setWebLifecycleState', {state:'active'});
  const resumed = await waitSave(page, s => s.cursor > foreground.cursor && s.cursor === s.target);
  assertUnitDelta(foreground, resumed, 3000);
  await session.detach();

  await page.reload();
  await command(page, '繼續手札');
  const refreshed = await waitSave(page, s => s.cursor > resumed.cursor && s.cursor === s.target);
  assertUnitDelta(resumed, refreshed);

  // Fully stop the browser and HTTP origin. Give OS realtime a measurable gap.
  await context.close(); context = undefined;
  await new Promise(ok => origin.close(ok));
  await sleep(3200);
  context = await open('America/Los_Angeles');
  await context.setOffline(true);
  page = context.pages()[0];
  await page.goto(url);
  await command(page, '繼續手札');
  const offline = await waitSave(page, s => s.cursor > refreshed.cursor && s.cursor === s.target);
  assertUnitDelta(refreshed, offline, 3000);
  assert.equal(await page.evaluate(() => navigator.onLine), false);
  assert.equal(await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone), 'America/Los_Angeles');
  const build = JSON.parse(await readFile(path.join(base, 'version.json'), 'utf8'));
  console.log(JSON.stringify({version:build.version, commit:build.commit, browser: context.browser()?.version(), platform:process.platform, production:true,
    clocksInjected:false, httpOriginStopped:true, testSaveOnly:true,
    results:[{check:'foreground during expedition',wallMs:foreground.wall-first.wall,simMs:foreground.cursor-first.cursor},
      {check:'CDP lifecycle transition (not native OS background)',wallMs:resumed.wall-foreground.wall,simMs:resumed.cursor-foreground.cursor},
      {check:'refresh',wallMs:refreshed.wall-resumed.wall,simMs:refreshed.cursor-resumed.cursor},
      {check:'offline process restart + timezone change',wallMs:offline.wall-refreshed.wall,simMs:offline.cursor-refreshed.cursor}]}, null, 2));
} finally {
  await context?.close();
  if (origin.listening) await new Promise(ok => origin.close(ok));
  await rm(profile, {recursive:true, force:true});
}
