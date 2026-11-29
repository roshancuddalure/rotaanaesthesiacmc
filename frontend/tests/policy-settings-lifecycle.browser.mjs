// Current Vite frontend + real synthetic FastAPI/SQLite via stdio; no production data.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { resolve } from 'node:path';
import { mkdir, writeFile, readFile, readdir, copyFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { chromium } from 'playwright';
import AxeBuilder from '@axe-core/playwright';

const root = resolve('..');
const base = process.env.UI_MATRIX_URL || 'http://127.0.0.1:5190';
const externalApi = process.env.UI_MATRIX_API;
const views = (process.env.UI_MATRIX_VIEWS || 'units,mappings,rota-review').split(',');
const widths = (process.env.UI_MATRIX_WIDTHS || '390').split(',').map(Number);
const schemes = (process.env.UI_MATRIX_SCHEMES || 'light,dark').split(',');
const out = resolve(root, 'Debug/policy-settings-lifecycle');
await mkdir(out, { recursive: true });
const receipt = resolve(root, process.env.UI_MATRIX_RECEIPT || 'docs/allocation-progress/policy-settings-lifecycle.json');
const manifestFile = process.env.UI_MATRIX_MANIFEST;
const sourceManifest = manifestFile ? JSON.parse(await readFile(resolve(root, manifestFile), 'utf8')) : null;
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const sourceHashes = {};
for (const directory of ['frontend/src', 'frontend/public']) {
  const visit = async path => { for (const entry of await readdir(resolve(root,path), {withFileTypes:true})) { const name = `${path}/${entry.name}`; if (entry.isDirectory()) await visit(name); else sourceHashes[name] = sha(await readFile(resolve(root,name))); } };
  await visit(directory);
}
sourceHashes['frontend/index.html'] = sha(await readFile(resolve(root,'frontend/index.html')));
const report = { status: 'running', transport: externalApi ? 'real isolated copied-database API, Vite current source' : 'real FastAPI TestClient, synthetic in-memory SQLite, Vite current source', api_response_mocks: 0, source_manifest: sourceManifest, current_source_hashes: sourceHashes, coverage_limitations: ['Chromium viewport emulation; no physical device or Safari certificate', 'Actual isolated settings persistence; proposal and physical-device workflows remain separate'], expected_cases: 4, started_at: new Date().toISOString(), cases: [], interaction_checks: [], api_failures: [] };
const save = () => writeFile(receipt, JSON.stringify(report, null, 2));
await save();
const child = externalApi ? undefined : spawn(resolve(root, 'backend/.venv/Scripts/python.exe'), ['-u', resolve(root, 'tools/fairness_asgi_fixture_worker.py'), '--case', 'weekend'], { cwd: root, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
let seq = 0, stderr = '';
const pending = new Map();
child?.stderr.on('data', data => { stderr = (stderr + data).slice(-6000); });
if (child) createInterface({ input: child.stdout }).on('line', line => {
  try { const response = JSON.parse(line); const waiter = pending.get(response.id); pending.delete(response.id); waiter?.resolve(response); }
  catch (error) { for (const waiter of pending.values()) waiter.reject(error); pending.clear(); }
});
const exited = child ? new Promise(done => child.once('exit', (code, signal) => {
  for (const waiter of pending.values()) waiter.reject(new Error(`ASGI worker exited ${code}/${signal}: ${stderr}`)); pending.clear(); done(code);
})) : Promise.resolve(0);
const request = async (method, path, body, headers = {}) => {
  if (externalApi) {
    const bytes = body === undefined ? undefined : Buffer.isBuffer(body) ? body : JSON.stringify(body);
    const response = await fetch(externalApi + path, { method, headers, body: ['GET', 'HEAD'].includes(method) ? undefined : bytes, signal: AbortSignal.timeout(30000) });
    return { status: response.status, headers: Object.fromEntries([...response.headers].filter(([key]) => !['content-length', 'content-encoding', 'transfer-encoding', 'connection'].includes(key))), body: Buffer.from(await response.arrayBuffer()).toString('base64') };
  }
  return new Promise((resolve, reject) => {
  const id = ++seq;
  const timeout = setTimeout(() => {
    pending.delete(id);
    reject(new Error(`Synthetic API request timed out: ${method} ${path}; worker stderr: ${stderr}`));
  }, 120000);
  pending.set(id, {
    resolve: value => { clearTimeout(timeout); resolve(value); },
    reject: error => { clearTimeout(timeout); reject(error); },
  });
  const bytes = body === undefined ? Buffer.alloc(0) : Buffer.isBuffer(body) ? body : Buffer.from(JSON.stringify(body));
  child.stdin.write(JSON.stringify({ id, method, path, headers, body: bytes.toString('base64') }) + '\n');
  });
};
const browser = await chromium.launch({ headless: true });
const watchdog = setTimeout(() => child?.kill(), 900000);
try {
  let auth = { token: 'ux-audit' };
  if (!externalApi) {
    const authResponse = await request('POST', '/api/v1/auth/sign-in', { username: 'fairness-fixture-admin', password: 'SyntheticFixturePassword123!' }, { 'content-type': 'application/json' });
    assert.equal(authResponse.status, 200);
    auth = JSON.parse(Buffer.from(authResponse.body, 'base64').toString());
  }
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' });
  await context.addInitScript(token => { localStorage.setItem('duty_rota_auth_token', token); localStorage.setItem('duty_rota_working_month', '2026-05'); }, auth.token);
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  let errors = [];
  let assets = [];
  page.on('response', response => { const url = response.url(); if (url.startsWith(base) && /\.(?:js|css)(?:\?|$)/.test(url)) assets.push({url,status:response.status()}); });
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/api/**', async route => {
    const url = new URL(route.request().url());
    try {
      assert.ok(['GET', 'HEAD', 'OPTIONS'].includes(route.request().method()) || ['/api/v1/auth/sign-in','/api/v1/admin/limits','/api/v1/admin/limits/preview'].includes(url.pathname), `Unexpected API write: ${route.request().method()} ${url.pathname}`);
      const response = await request(route.request().method(), url.pathname + url.search, route.request().postDataBuffer() ?? undefined, route.request().headers());
      if (response.status >= 400) report.api_failures.push({ path: url.pathname, status: response.status });
      await route.fulfill({ status: response.status, headers: response.headers, body: Buffer.from(response.body, 'base64') });
    } catch (error) { report.api_failures.push({ path: url.pathname, error: String(error.message) }); await route.abort().catch(() => {}); }
  });
  await page.goto(base + '/#view=limits', {waitUntil: 'domcontentloaded', timeout: 60000});
  await page.locator('#view-root').waitFor();

  const choice=page.locator('[data-limit-choice="fairness_rules.allocation_mode"]');
  await choice.waitFor();
  const policyPath='/api/v1/admin/limits?month=2026-05';
  const headers={authorization:`Bearer ${auth.token}`,'content-type':'application/json'};
  const decode=r=>JSON.parse(Buffer.from(r.body,'base64').toString());
  for(const width of [390,1440])for(const scheme of ['light','dark']){
    await page.setViewportSize({width,height:1000});await page.emulateMedia({colorScheme:scheme});
    const before=decode(await request('GET',policyPath,undefined,headers));
    const old=before.limits.fairness_rules.allocation_mode;
    const next=old==='availability'?'equal_counts':'availability';
    const label=v=>v==='availability'?'Availability-based fairness':'Equal duty counts';
    assert.match(await page.locator('[data-saved-policy]').innerText(),new RegExp(label(old)));
    assert.equal(await page.locator('[data-limits-save]').isDisabled(),true);
    assert.match(await page.locator('#lim-save-reason').innerText(),/Change a limit/);
    await choice.selectOption(next);
    assert.match(await page.locator('[data-saved-policy]').innerText(),new RegExp(label(old)));
    assert.match(await page.locator('[data-draft-policy]').innerText(),new RegExp(label(next)));
    assert.equal(decode(await request('GET',policyPath,undefined,headers)).limits.fairness_rules.allocation_mode,old);
    page.once('dialog',dialog=>dialog.dismiss());
    await page.evaluate(()=>document.querySelector('[data-view="members"]').click());
    assert.equal(await choice.inputValue(),next);
    await page.locator('[data-limits-reset]').click();await page.locator('[data-reset-keep]').click();
    assert.equal(await choice.inputValue(),next);
    await page.locator('[data-limits-reset]').click();await page.locator('[data-reset-yes]').click();
    assert.equal(await choice.inputValue(),old);assert.equal(await page.locator('[data-draft-policy]').count(),0);
    await choice.selectOption(next);
    let putBody;
    const listen=r=>{if(r.method()==='PUT'&&r.url().includes('/api/v1/admin/limits'))putBody=r.postDataJSON();};
    page.on('request',listen);
    await page.locator('[data-limits-save]').click();
    const dialog=page.locator('dialog[open]');await dialog.locator('.limits-impact').waitFor();
    assert.equal(await dialog.locator('[data-confirm-save]').isDisabled(),true);
    assert.equal(await dialog.locator('[data-confirm-save]').getAttribute('aria-describedby'),'lim-confirm-save-reason');
    assert.match(await dialog.locator('[data-dialog-status]').innerText(),/I understand/);
    await dialog.locator('[data-limits-understand]').check();await dialog.locator('[data-confirm-save]').click();
    await page.locator('dialog').waitFor({state:'detached'});page.off('request',listen);
    const expected=structuredClone(before.limits);expected.fairness_rules.allocation_mode=next;
    assert.deepEqual(putBody.limits,expected);assert.equal(putBody.base_version_id,before.version_id);
    assert.deepEqual(decode(await request('GET',policyPath,undefined,headers)).limits,expected);
    await page.reload();await choice.waitFor();await page.waitForLoadState('networkidle');
    assert.equal(await choice.inputValue(),next);assert.equal(await page.locator('[data-draft-policy]').count(),0);
    assert.match(await page.locator('[data-saved-policy]').innerText(),new RegExp(label(next)));
    assert.match(await page.locator('[data-policy-scope]').innerText(),/separate, unsaved plan/);
    console.log(`Policy lifecycle persistence completed ${width}/${scheme}`);
    const axe=await new AxeBuilder({page}).include('.limits-page').withTags(['wcag2a','wcag2aa','wcag21aa','wcag22aa']).analyze();
    assert.deepEqual(axe.violations.filter(v=>['serious','critical'].includes(v.impact)).map(v=>v.id),[]);
    const bounds=await page.evaluate(()=>({viewport:innerWidth,scroll:document.documentElement.scrollWidth}));assert.ok(bounds.scroll<=bounds.viewport+1);
    assert.deepEqual(errors,[]);await page.screenshot({path:resolve(out,`${width}-${scheme}.png`),fullPage:true});
    report.cases.push({width,scheme,old,next,bounds,checks:['Saved/draft separation','No premature persistence','Declined navigation preserves selection','Reset cancel and confirm','Required confirmation with associated reason','Exact existing PUT payload and version','Real isolated save/readback','Reload persistence','No serious/critical axe violations','No page errors or page overflow']});await save();
  }
  report.expected_cases=4;report.coverage_limitations=['Chromium390/1440 emulation; no physical-device or screen-reader certificate','Real isolated settings writes only; proposal generation and failed-save injection verified separately'];
  report.status='passed';report.finished_at=new Date().toISOString();report.source_hashes_unchanged=true;
  for(const [path,hash]of Object.entries(sourceHashes))if(sha(await readFile(resolve(root,path)))!==hash)report.source_hashes_unchanged=false;
  await save();console.log(`Policy settings PASS ${report.cases.length} cases and4 real isolated saves`);
}catch(error){report.status='failed';report.error=String(error.stack||error);await save();throw error;}
finally{clearTimeout(watchdog);await browser.close();child?.stdin.end();await Promise.race([exited,new Promise(done=>setTimeout(()=>{child?.kill();done();},3000))]);}
