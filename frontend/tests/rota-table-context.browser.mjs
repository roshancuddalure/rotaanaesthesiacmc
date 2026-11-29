import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { chromium, firefox, webkit } from 'playwright';

const base = process.env.MEMBER_TEST_URL || 'http://127.0.0.1:5197';
const source = await readFile('src/main.ts', 'utf8');
// Reuse the application's actual header markup; synthetic rows contain no real people.
const review = source.slice(source.indexOf('function renderReviewItemsTable('));
const dateHead = review.match(/<thead>[\s\S]*?<\/thead>/)[0];
const memberHead = source.match(/<thead><tr><th>Member<\/th><th>Total<\/th>[\s\S]*?<\/thead>/)[0];
const report = {
  status: 'running', cases: [],
  scope: 'Actual application date/person header markup, installed orientation helper and production CSS; synthetic long-name rows. No API or domain writes.',
  limitations: ['Isolated table fixture, not a full live rota workflow', 'Desktop engines with viewport emulation, not physical mobile devices'],
};
try {
  for (const [engineName, engine] of Object.entries({ chromium, firefox, webkit })) {
    const browser = await engine.launch();
    try {
      for (const width of [390, 1440]) for (const scheme of ['light', 'dark']) {
        const context = await browser.newContext({ viewport: { width, height: 950 }, colorScheme: scheme });
        const page = await context.newPage();
        const errors = []; page.on('pageerror', e => errors.push(e.message));
        await page.route('**/__rota-context', route => route.fulfill({ contentType: 'text/html', body: `<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Rota context verification</title><link rel="stylesheet" href="/src/styles.css"><link rel="stylesheet" href="/src/premium-theme.css"><link rel="stylesheet" href="/src/interface-upgrade.css"><style>body{padding:16px}main{max-width:800px;margin:auto}.table-panel{margin-bottom:20px}td{min-width:130px}.rota-context-table td:first-child{min-width:96px}</style></head><body><main><h1 id="section-title">Rota Review</h1><section id="view-root"><section class="panel table-panel" id="dates"><h3>Open slots</h3><table>${dateHead}<tbody><tr><td>2026-11-01</td><td>Included unit</td><td>24-hour duty</td><td>Assigned</td><td>Review note</td><td>Synthetic person</td><td>Available</td><td><button type="button">Open</button></td></tr><tr><td colspan="8">Empty-state full-width row must not freeze.</td></tr></tbody></table></section><section class="panel table-panel" id="people"><h3>Person-wise duty load</h3><table>${memberHead}<tbody><tr><td>Synthetic Extremelylongunbrokendoctornamethatmustwrapinthecontextcolumn Person</td><td>4</td><td>2</td><td>3 / 1</td><td>1</td><td>0</td><td>Yesterday</td></tr></tbody></table></section><section class="panel table-panel" id="other"><table><thead><tr><th>Call Level</th><th>Count</th></tr></thead><tbody><tr><td>First</td><td>4</td></tr></tbody></table></section><input id="draft" value="Unsaved text"></section></main></body></html>` }));
        await page.goto(base + '/__rota-context');
        await page.evaluate(async () => {
          const { installWorkspaceOrientation } = await import('/src/workspace-orientation.ts');
          installWorkspaceOrientation(document);
          window.savedCell = document.querySelector('#people tbody td');
        });
        // Actual app uses the eyebrow for section identity and a workflow description as title.
        await page.locator('#section-title').evaluate(node => {
          const eyebrow = document.createElement('p'); eyebrow.id = 'section-eyebrow';
          eyebrow.textContent = 'Rota Review'; node.before(eyebrow);
          node.textContent = 'Step 4 · Resolve warnings and approve changes';
        });
        await page.locator('.rota-context-table').first().waitFor();
        let checks = 0;
        const check = (value, message) => { assert.ok(value, `${engineName}/${width}/${scheme}: ${message}`); checks++; };
        check(await page.locator('.rota-context-table').count() === 2, 'Only date and member tables freeze');
        for (const id of ['dates', 'people']) {
          const result = await page.locator('#' + id).evaluate(async region => {
            const cell = region.querySelector('tbody td');
            const original = cell.getBoundingClientRect();
            region.scrollLeft = 250;
            await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
            const current = cell.getBoundingClientRect();
            const header = region.querySelector('thead th').getBoundingClientRect();
            return { offset: region.scrollLeft, before: original.x, after: current.x, width: current.width, region: region.getBoundingClientRect().width, header: header.x, background: getComputedStyle(cell).backgroundColor, emptyPosition: region.querySelector('[colspan]') ? getComputedStyle(region.querySelector('[colspan]')).position : null };
          });
          check(result.offset > 100, `${id}: fixture actually scrolled`);
          check(Math.abs(result.before - result.after) < 2, `${id}: context cell stays visible`);
          check(Math.abs(result.after - result.header) < 2, `${id}: header remains aligned`);
          check(result.width < result.region * 0.5, `${id}: context leaves room to read other columns`);
          check(!['transparent', 'rgba(0, 0, 0, 0)'].includes(result.background), `${id}: opaque context surface`);
          if (id === 'dates') check(result.emptyPosition !== 'sticky', 'Full-width empty row is not frozen');
        }
        check(await page.locator('#people').getAttribute('tabindex') === '0', 'Scrollable report keyboard reachable');
        await page.locator('#people').evaluate(region => { region.scrollLeft = 0; });
        await page.locator('#people').focus(); await page.keyboard.press('ArrowRight'); await page.waitForTimeout(250);
        check(await page.locator('#people').evaluate(region => region.scrollLeft > 0), 'Keyboard can scroll report');
        check(await page.evaluate(() => window.savedCell === document.querySelector('#people tbody td')), 'Existing person node preserved');
        check(await page.locator('#draft').inputValue() === 'Unsaved text', 'Draft value unchanged');
        check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'Page itself does not overflow');
        check(errors.length === 0, 'No JavaScript errors');
        // A non-rota view must not inherit frozen columns when the same root survives navigation.
        await page.locator('#section-eyebrow').evaluate(node => { node.textContent = 'Members'; });
        await page.waitForFunction(() => !document.querySelector('.rota-context-table'));
        check(await page.locator('.rota-context-table').count() === 0, 'Leaving rota clears context styling');
        report.cases.push({ engine: engineName, width, scheme, checks });
        await context.close();
      }
    } finally { await browser.close(); }
  }
  report.status = 'passed';
} catch (error) { report.status = 'failed'; report.error = error.message; process.exitCode = 1; }
await writeFile('../docs/allocation-progress/rota-table-context-verification.json', JSON.stringify(report, null, 2));
console.log(JSON.stringify(report));
