// Current Vite frontend + real synthetic FastAPI/SQLite via stdio; no production data.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { resolve } from 'node:path';
import { mkdir, writeFile, readFile, readdir, copyFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { chromium, firefox, webkit } from 'playwright';
import AxeBuilder from '@axe-core/playwright';

const root = resolve('..');
const base = process.env.UI_MATRIX_URL || 'http://127.0.0.1:5186';
const externalApi = process.env.UI_MATRIX_API;
const views = (process.env.UI_MATRIX_VIEWS || 'overview,analysis,members,leave,units,rota-setup,rota-template,rota-review,rota-publish,user-guide,rota-rules,call-clusters,mappings,imports,accounts,diagnostics,compute-settings,recycle-bin').split(',');
const widths = (process.env.UI_MATRIX_WIDTHS || '1440,1024,768,390').split(',').map(Number);
const schemes = (process.env.UI_MATRIX_SCHEMES || 'light,dark').split(',');
const out = resolve(root, process.env.UI_MATRIX_OUT || (externalApi ? 'Debug/frontend-upgrade-matrix' : 'Debug/frontend-upgrade-matrix-synthetic'));
await mkdir(out, { recursive: true });
const receipt = resolve(root, process.env.UI_MATRIX_RECEIPT || 'docs/frontend-upgrade/duty-statistics-app.json');
const manifestFile = process.env.UI_MATRIX_MANIFEST;
const sourceManifest = manifestFile ? JSON.parse(await readFile(resolve(root, manifestFile), 'utf8')) : null;
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const sourceHashes = {};
for (const directory of ['frontend/src', 'frontend/public']) {
  const visit = async path => { for (const entry of await readdir(resolve(root,path), {withFileTypes:true})) { const name = `${path}/${entry.name}`; if (entry.isDirectory()) await visit(name); else sourceHashes[name] = sha(await readFile(resolve(root,name))); } };
  await visit(directory);
}
sourceHashes['frontend/index.html'] = sha(await readFile(resolve(root,'frontend/index.html')));
const report = { status: 'running', transport: externalApi ? 'real isolated copied-database API; frontend transport recorded by source manifest' : 'real FastAPI TestClient, synthetic in-memory SQLite; frontend transport recorded by source manifest', api_response_mocks: 0, source_manifest: sourceManifest, current_source_hashes: sourceHashes, build_phase: process.env.UI_MATRIX_PHASE || 'pre-integration-baseline', coverage_limitations: ['Chromium viewport emulation; no physical device or Safari certificate', 'Runtime page rendering and named navigation/actions; component workflow suites separately cover edits/imports. Source start/end hashes disclose concurrent changes.'], expected_cases: views.length * widths.length * schemes.length, started_at: new Date().toISOString(), cases: [], interaction_checks: [], api_failures: [] };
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
const browserName=process.env.MONTHLY_BROWSER||'chromium';
report.browser=browserName;
const browser = await ({chromium,firefox,webkit}[browserName]).launch({ headless: true });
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
  await page.routeWebSocket("**", socket => socket.close());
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
      await page.waitForTimeout(100);
      if (view === 'analysis') {
        await page.locator('[data-analysis-tab="monthly-report"]').click();
        await page.locator('[data-stats-filters]').waitFor({state:'visible',timeout:120000});
        await page.waitForFunction(()=>document.querySelector('[data-stats-status]')?.textContent.includes('Saved figures checked'));
        const response=await request('GET','/api/v1/analysis/monthly-statistics?month=2026-05',undefined,{authorization:`Bearer ${auth.token}`});
        assert.equal(response.status,200);
        const stats=JSON.parse(Buffer.from(response.body,'base64').toString());
        const summary=page.getByRole('table',{name:'Individual duty statistics',exact:true});
        const register=page.getByRole('table',{name:'Complete duty register',exact:true});
        assert.equal(await summary.locator('tbody tr').count(),stats.people.length);
        assert.equal(await register.locator('tbody tr').count(),stats.register.length);
        assert.equal(await page.locator('[data-stats-results] code').textContent(),stats.data_fingerprint);
        assert((await page.locator('[data-stats-results]').innerText()).includes(`${stats.totals.duties} duties`));
        const assigned=stats.people.find(p=>p.total>0);
        await page.locator('[data-stats-search]').fill(assigned.name);
        assert.equal(await summary.locator('tbody tr').count(),1);
        const headers=await summary.locator('thead th').allTextContents();
        assert.equal(Number(await summary.locator('tbody tr').first().locator('td').nth(headers.indexOf('Total')).innerText()),assigned.total);
        await page.locator('[data-stats-reset]').click();
        const duty=stats.by_duty_type[0];
        await page.locator('[data-stats-duty]').selectOption(duty.key);
        assert((await page.locator('[data-stats-results]').innerText()).includes(`${duty.total} duties`));
        assert((await register.locator('tbody tr').allTextContents()).every(t=>t.includes(duty.label)));
        await page.locator('[data-stats-reset]').click();
        const chosenUnit=stats.by_unit.find(u=>u.unit);
        if(chosenUnit){await page.locator('[data-stats-unit]').selectOption(chosenUnit.unit);assert((await page.locator('[data-stats-results]').innerText()).includes(`${chosenUnit.total} duties`));await page.locator('[data-stats-reset]').click()}
        const chosenLevel=stats.people[0].call_level;
        await page.locator('[data-stats-level]').selectOption(chosenLevel);
        const levelCount=stats.register.filter(e=>e.assignment_id&&e.call_level===chosenLevel).length;
        assert((await page.locator('[data-stats-results]').innerText()).includes(`${levelCount} duties`));await page.locator('[data-stats-reset]').click();
        const date=stats.register.find(e=>e.assignment_id).date;
        await page.locator('[data-stats-from]').fill(date);await page.locator('[data-stats-from]').press('Tab');
        await page.locator('[data-stats-until]').fill(date);await page.locator('[data-stats-until]').press('Tab');
        const dayCount=stats.register.filter(e=>e.assignment_id&&e.date===date).length;
        assert((await page.locator('[data-stats-results]').innerText()).includes(`${dayCount} duties`));await page.locator('[data-stats-reset]').click();
        const htmlResponse=await request('GET','/api/v1/extra-duty/report?month=2026-05&format=html',undefined,{authorization:`Bearer ${auth.token}`});
        assert.equal(htmlResponse.status,200);
        const html=Buffer.from(htmlResponse.body,'base64').toString();
        assert(html.includes(stats.data_fingerprint));assert(html.includes('Complete duty register'));
        const printed=await context.newPage();
        await printed.setViewportSize({width:1122,height:794});await printed.setContent(html);await printed.emulateMedia({media:'print'});
        const printGeometry=await printed.evaluate(()=>[...document.querySelectorAll('#individual_statistics table,#duty_register table')].map(t=>({right:t.getBoundingClientRect().right,limit:t.closest('section').getBoundingClientRect().right,width:t.getBoundingClientRect().width})));
        assert.equal(printGeometry.length,3);assert(printGeometry.every(t=>t.right<=t.limit+1),'New report tables fit the landscape print section');
        await printed.close();

        await Promise.all([page.waitForResponse(r=>r.url().includes('/analysis/monthly-statistics')&&r.status()===200),page.locator('[data-stats-refresh]').click()]);
        await page.waitForFunction(()=>document.querySelector('[data-stats-status]')?.textContent.includes('Saved figures checked'));
        await Promise.all([page.waitForResponse(r=>r.url().includes('/analysis/monthly-statistics')&&r.status()===200),page.evaluate(()=>window.dispatchEvent(new CustomEvent('duty-rota:data-change',{detail:{path:'/api/v1/rota-publish/publish',at:Date.now()}})))]);
        await page.waitForFunction(()=>document.querySelector('[data-stats-status]')?.textContent.includes('Saved figures checked'));
        await page.locator('[data-stats-month]').fill('2026-06');await page.locator('[data-stats-month]').press('Tab');
        await page.waitForFunction(()=>document.querySelector('[data-stats-status]')?.textContent.includes('Saved figures checked')&&document.querySelector('[data-stats-results]')?.textContent.includes('0 duties'));
        assert.equal(await page.evaluate(()=>localStorage.getItem('duty_rota_working_month')),'2026-06');
        await page.locator('[data-stats-month]').fill('2026-05');await page.locator('[data-stats-month]').press('Tab');
        await page.waitForFunction(()=>document.querySelector('[data-stats-status]')?.textContent.includes('Saved figures checked')&&document.querySelector('[data-stats-results]')?.textContent.includes('Source fingerprint:'));
        report.interaction_checks.push('Monthly canonical source/API/HTML parity, person and duty filters, manual/event refresh and synchronized month picker');
      }
      const measurements = await page.evaluate(() => ({
        page_width: document.documentElement.scrollWidth,
        viewport_width: innerWidth,
        heading: document.querySelector('#section-title')?.textContent?.trim(),
        section_help: !!document.querySelector('#section-help-button, [data-section-help], #section-help'),
        current_navigation: [...document.querySelectorAll('[data-view][aria-current="page"]')].map(e=>e.getAttribute('data-view')),
        navigation_groups: [...document.querySelectorAll('.sidebar-group-title, .nav-group-title, .nav-group-label')].map(e=>e.textContent?.trim()),
        unnamed_visible_controls: [...document.querySelectorAll('#app button, #app input:not([type=hidden]), #app select, #app textarea')].filter(e=>e.getClientRects().length&&!e.textContent?.trim()&&!e.getAttribute('aria-label')&&!e.getAttribute('aria-labelledby')&&!e.getAttribute('title')&&!(e.labels?.length)).map(e=>e.outerHTML.slice(0,160)),
        visible_statuses: [...document.querySelectorAll('#view-root .status, #view-root .status-pill')].filter(e=>e.getClientRects().length).map(e=>({text:e.textContent?.trim(),class:e.className})),
        content_text_length: document.getElementById('view-root')?.textContent?.trim().length ?? 0,
        loading: !!document.querySelector('#view-root [aria-busy="true"], #view-root .skeleton'),
        alerts: [...document.querySelectorAll('#view-root [role="alert"]')].map(e => e.textContent?.trim()),
        unavailable: /could not load|cannot reach|startup unavailable|failed to load/i.test(document.getElementById('view-root')?.textContent ?? ''),
        density_controls: document.querySelectorAll('[data-interface-display]').length,
        pagination_label_geometry: [...document.querySelectorAll('#view-root .paginator label')].filter(e => e.getClientRects().length).map(e => ({text: e.textContent?.trim(), width: e.getBoundingClientRect().width, height: e.getBoundingClientRect().height})),
      }));
      if (process.env.TABLE_NATIVE_FLOWS === '1' && view === 'analysis') {
        for (const tab of ['personnel','weekend','duty-types','cart-schell','fifth-call','shifts-pac','postings','promotions']) {
          await page.locator(`[data-analysis-tab="${tab}"]`).click();
          await page.waitForFunction(id => document.querySelector(`[data-analysis-tab="${id}"]`)?.getAttribute('aria-selected') === 'true', tab);
          const ids = await page.locator('[data-table-paginator]:visible').evaluateAll(nodes => nodes.map(n=>n.dataset.tablePaginator));
          for (const id of ids) {
            const pager = page.locator(`[data-table-paginator="${id}"]:visible`);
            await pager.locator('[data-page-size]').selectOption('50');
            await pager.locator('[data-page-size]').selectOption('100');
            const last = pager.getByRole('button',{name:'Last',exact:true});
            if (await last.isEnabled()) await last.click();
            const numbers = (await pager.locator('.page-label').innerText()).match(/Page (\d+) of (\d+)/);
            assert.equal(numbers[1],numbers[2], 'Native Analysis last page is reachable');
            const first = pager.getByRole('button',{name:'First',exact:true});
            if (await first.isEnabled()) await first.click();
            await pager.locator('[data-page-size]').selectOption('10');
            report.interaction_checks.push(`Native Analysis ${tab}:50/100row options and first/last boundaries`);
          }
        }
        await page.locator('[data-analysis-tab="overview"]').click();
      }
      if (process.env.TABLE_NATIVE_FLOWS === '1' && view === 'units') {
        const keys = await page.locator('[data-unit-member-size]:visible').evaluateAll(nodes=>nodes.map(n=>n.dataset.unitMemberSize));
        for (const key of keys) {
          await page.locator(`[data-unit-member-size="${key}"]:visible`).selectOption('100');
          const host = page.locator(`[data-unit-member-list="${key}"]`);
          const last = host.getByRole('button',{name:'Last',exact:true});
          if (await last.isEnabled()) await last.click();
          const first = host.getByRole('button',{name:'First',exact:true});
          if (await first.isEnabled()) await first.click();
          await page.locator(`[data-unit-member-size="${key}"]:visible`).selectOption('10');
          report.interaction_checks.push('Native Unit member pager:100rows and boundary controls');
        }
      }
      const tableReadability = await page.evaluate(() => {
        let brokenWords = 0, brokenUnits = 0, tables = 0;
        const pagination = [];
        for (const table of document.querySelectorAll('#view-root table')) {
          if (!table.getClientRects().length) continue;
          tables++;
          const walker = document.createTreeWalker(table, NodeFilter.SHOW_TEXT);
          for (let node; node = walker.nextNode();) {
            if (!node.parentElement.getClientRects().length || node.parentElement.closest('pre, code, select, textarea')) continue;
            for (const match of node.textContent.matchAll(/Unit\s*\d+|[A-Za-z][A-Za-z0-9_-]{2,18}/g)) {
              const range = document.createRange(); range.setStart(node, match.index); range.setEnd(node, match.index + match[0].length);
              if (new Set([...range.getClientRects()].filter(r=>r.width>0).map(r=>Math.round(r.y))).size > 1) {
                brokenWords++; if (/^Unit\s*\d+$/.test(match[0])) brokenUnits++;
              }
            }
          }
          const parent = table.parentElement;
          const anchor = parent.matches('.table-scroll, .table-panel') && parent.querySelectorAll(':scope > table').length === 1 ? parent : table;
          const pager = anchor.nextElementSibling;
          if (pager?.matches('.list-paginator') && !pager.hidden) pagination.push({rows:[...table.tBodies].reduce((n,b)=>n+b.rows.length,0),visibleRows:[...table.tBodies].flatMap(b=>[...b.rows]).filter(r=>r.getClientRects().length).length,controlsOutsideHorizontalScroll:pager.parentElement!==table.parentElement});
        }
        return {tables,brokenWords,brokenUnits,pagination};
      });
      assert.equal(tableReadability.brokenWords, 0, 'Ordinary table words must not fragment across lines');
      assert.equal(tableReadability.brokenUnits, 0, 'Unit labels stay together');
      const scan = await new AxeBuilder({ page }).include('#app').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
      const axe = scan.violations.map(v => ({ id: v.id, impact: v.impact, count: v.nodes.length, targets: v.nodes.slice(0, 4).map(n => n.target) }));
      const screenshot = `${view}-${width}-${scheme}.png`;
      await page.screenshot({ path: resolve(out, screenshot), fullPage: true });
      assert.ok(measurements.heading, 'Every actual section has a visible title');
      assert.ok(measurements.current_navigation.includes(view), 'Active navigation follows actual route');
      assert.deepEqual(measurements.unnamed_visible_controls, [], 'Visible actions and fields have labels');
      const result = { view, width, scheme, tableReadability, ...measurements, fragmented_pagination: measurements.pagination_label_geometry.some(r => r.height > 90), sideways_overflow: measurements.page_width > width + 1, axe, page_errors: [...errors], screenshot };
      errors = [];
      report.cases.push(result);
      await save();
      console.log(`${view} ${width} ${scheme}: axe=${axe.filter(v => ['serious', 'critical'].includes(v.impact)).length} overflow=${result.sideways_overflow} JS=${result.page_errors.length}`);
    }
  }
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
