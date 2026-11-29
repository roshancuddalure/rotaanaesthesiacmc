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
const views = (process.env.UI_MATRIX_VIEWS || 'rota-template,rota-review,rota-publish').split(',');
const widths = (process.env.UI_MATRIX_WIDTHS || '390,1440').split(',').map(Number);
const schemes = (process.env.UI_MATRIX_SCHEMES || 'light,dark').split(',');
const out = resolve(root, process.env.UI_MATRIX_OUT || (externalApi ? 'Debug/frontend-upgrade-matrix' : 'Debug/rota-context-integrated'));
await mkdir(out, { recursive: true });
const receipt = resolve(root, process.env.UI_MATRIX_RECEIPT || 'docs/allocation-progress/rota-context-integrated-verification.json');
const manifestFile = process.env.UI_MATRIX_MANIFEST;
const sourceManifest = manifestFile ? JSON.parse(await readFile(resolve(root, manifestFile), 'utf8')) : null;
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const sourceHashes = {};
for (const directory of ['frontend/src', 'frontend/public']) {
  const visit = async path => { for (const entry of await readdir(resolve(root,path), {withFileTypes:true})) { const name = `${path}/${entry.name}`; if (entry.isDirectory()) await visit(name); else sourceHashes[name] = sha(await readFile(resolve(root,name))); } };
  await visit(directory);
}
sourceHashes['frontend/index.html'] = sha(await readFile(resolve(root,'frontend/index.html')));
const report = { status: 'running', transport: externalApi ? 'real isolated copied-database API; frontend transport recorded by source manifest' : 'real FastAPI TestClient, synthetic in-memory SQLite; frontend transport recorded by source manifest', api_response_mocks: 0, source_manifest: sourceManifest, current_source_hashes: sourceHashes, build_phase: process.env.UI_MATRIX_PHASE || 'pre-integration-baseline', coverage_limitations: ['Chromium viewport emulation; no physical device or Safari certificate', process.env.UI_MATRIX_PHASE === 'final-integrated-delta' ? 'Final integrated build: eight affected screens at phone and desktop widths; baseline matrix covers remaining screen combinations' : 'Current integrated frontend with real synthetic API; this run covers only rota template/review/publish'], expected_cases: views.length * widths.length * schemes.length, started_at: new Date().toISOString(), cases: [], interaction_checks: [], api_failures: [] };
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
  const id = ++seq; pending.set(id, { resolve, reject });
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
      const response = await request(route.request().method(), url.pathname + url.search, route.request().postDataBuffer() ?? undefined, route.request().headers());
      if (response.status >= 400) report.api_failures.push({ path: url.pathname, status: response.status });
      await route.fulfill({ status: response.status, headers: response.headers, body: Buffer.from(response.body, 'base64') });
    } catch (error) { report.api_failures.push({ path: url.pathname, error: String(error.message) }); await route.abort().catch(() => {}); }
  });
  await page.goto(base + '/');
  await page.locator('#view-root').waitFor();
  for (const view of views) {
    await page.evaluate(view => {
      const button = document.querySelector(`[data-view="${view}"]`);
      if (!button) throw new Error(`Missing navigation target ${view}`);
      button.click();
    }, view);
    await page.waitForLoadState('networkidle', { timeout: 20000 }).catch(() => {});
    await page.waitForFunction(() => !document.querySelector('#view-root [aria-busy="true"], #view-root .skeleton'), null, { timeout: 20000 }).catch(() => {});
    for (const width of widths) for (const scheme of schemes) {
      await page.setViewportSize({ width, height: 1000 });
      await page.emulateMedia({ colorScheme: scheme });
      await page.waitForFunction(() => (document.getElementById('view-root')?.textContent?.trim().length ?? 0) > 20 && !document.querySelector('#view-root [aria-busy="true"], #view-root .skeleton'));
      await page.waitForLoadState('networkidle');
      const measurements = await page.evaluate(() => ({
        page_width: document.documentElement.scrollWidth,
        viewport_width: innerWidth,
        heading: document.querySelector('#section-title')?.textContent?.trim(),
        content_text_length: document.getElementById('view-root')?.textContent?.trim().length ?? 0,
        loading: !!document.querySelector('#view-root [aria-busy="true"], #view-root .skeleton'),
        alerts: [...document.querySelectorAll('#view-root [role="alert"]')].map(e => e.textContent?.trim()),
        unavailable: /could not load|cannot reach|startup unavailable|failed to load/i.test(document.getElementById('view-root')?.textContent ?? ''),
        density_controls: document.querySelectorAll('[data-interface-display]').length,
        pagination_label_geometry: [...document.querySelectorAll('#view-root .paginator label')].filter(e => e.getClientRects().length).map(e => ({text: e.textContent?.trim(), width: e.getBoundingClientRect().width, height: e.getBoundingClientRect().height})),
      }));
      const sticky_context = await page.evaluate(async () => {
        const results = [];
        const expected = [...document.querySelectorAll('#view-root table')].filter(table => /^(Date|Member|Person)$/.test(table.tHead?.rows[0]?.cells[0]?.textContent?.trim() ?? ''));
        if (expected.some(table => !table.classList.contains('rota-context-table'))) throw new Error('An actual date/person rota table lacks context styling');
        for (const table of document.querySelectorAll('#view-root .rota-context-table')) {
          const region = table.closest('.table-scroll, .table-panel');
          const cell = [...table.querySelectorAll('tbody > tr > :first-child')].find(cell => cell.colSpan === 1 && cell.textContent.trim());
          if (!region || !cell) { results.push({ populated: false, heading: table.tHead?.textContent?.trim() }); continue; }
          region.scrollLeft = 0;
          await new Promise(resolve => requestAnimationFrame(resolve));
          const before = cell.getBoundingClientRect().x;
          const width = cell.getBoundingClientRect().width;
          region.scrollLeft = 220;
          await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
          const after = cell.getBoundingClientRect().x;
          results.push({ populated: true, heading: table.tHead?.rows[0]?.cells[0]?.textContent.trim(), region_width: region.clientWidth, context_width: width, horizontal_offset: region.scrollLeft, context_displacement: Math.abs(after - before), keyboard_reachable: region.tabIndex === 0, background: getComputedStyle(cell).backgroundColor });
          region.scrollLeft = 0;
        }
        return results;
      });
      for (const table of sticky_context.filter(row => row.populated)) {
        assert.ok(table.keyboard_reachable, 'Actual populated rota report keyboard reachable');
        if (table.horizontal_offset > 0) {
          assert.ok(table.context_displacement < 2, 'Actual populated context remains fixed when scrolled');
          assert.ok(table.context_width < table.region_width * 0.5, 'Context preserves room for other data');
        }
      }
      const scan = await new AxeBuilder({ page }).include('#app').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
      const axe = scan.violations.map(v => ({ id: v.id, impact: v.impact, count: v.nodes.length, targets: v.nodes.slice(0, 4).map(n => n.target) }));
      const screenshot = `${view}-${width}-${scheme}.png`;
      await page.screenshot({ path: resolve(out, screenshot), fullPage: true });
      const result = { view, width, scheme, sticky_context, ...measurements, fragmented_pagination: measurements.pagination_label_geometry.some(r => r.height > 90), sideways_overflow: measurements.page_width > width + 1, axe, page_errors: [...errors], screenshot };
      errors = [];
      report.cases.push(result);
      await save();
      console.log(`${view} ${width} ${scheme}: axe=${axe.filter(v => ['serious', 'critical'].includes(v.impact)).length} overflow=${result.sideways_overflow} JS=${result.page_errors.length}`);
    }
  }
  assert.ok(report.cases.filter(row => row.view === 'rota-review' && row.width === 390).every(row => row.sticky_context.some(table => table.populated && table.horizontal_offset > 0)), 'Actual phone review cases must include populated, horizontally scrolled person/date context');
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.evaluate(() => document.querySelector('[data-view="members"]').click());
  await page.waitForLoadState('networkidle');
  const compact = page.getByRole('button', { name: 'Compact', exact: true });
  await compact.focus(); await page.keyboard.press('Enter');
  assert.equal(await compact.getAttribute('aria-pressed'), 'true');
  report.interaction_checks.push('Actual app table spacing operable by keyboard');
  const beforeBack = await page.locator('#section-title').textContent();
  await page.evaluate(() => document.querySelector('[data-view="leave"]').click());
  await page.waitForLoadState('networkidle');
  await page.goBack();
  await page.waitForFunction(expected => document.querySelector('#section-title')?.textContent === expected, beforeBack);
  report.interaction_checks.push('Browser Back restores prior section');
  assert.equal(await page.evaluate(() => localStorage.getItem('duty_rota_working_month')), '2026-05');
  report.interaction_checks.push('Working month retained across all inspected sections');
  assert.equal(await page.locator('html').getAttribute('data-table-density'), 'compact');
  report.interaction_checks.push('Density preference retained across navigation');
  await context.close();
  report.asset_responses = assets;
  report.case_count_verified = report.cases.length === report.expected_cases;
  report.status = !report.case_count_verified || report.api_failures.length > 0 || report.cases.some(r => r.loading || r.unavailable || r.fragmented_pagination || r.sideways_overflow || r.content_text_length < 20 || r.page_errors.length || r.axe.some(v => ['serious', 'critical'].includes(v.impact))) ? 'findings' : 'passed';
} catch (error) { report.status = 'failed'; report.error = error.stack; process.exitCode = 1; }
finally {
  report.finished_at = new Date().toISOString();
  report.source_hashes_unchanged = true;
  for (const [path, digest] of Object.entries(sourceHashes)) if (sha(await readFile(resolve(root,path))) !== digest) { report.source_hashes_unchanged = false; break; }
  if (report.status !== 'passed') process.exitCode = 1;
  await save();
  clearTimeout(watchdog); await browser.close(); child?.stdin.end();
  const force = setTimeout(() => child?.kill(), 5000); await exited; clearTimeout(force);
}
console.log(JSON.stringify({ status: report.status, cases: report.cases.length, interactions: report.interaction_checks.length, receipt }));
