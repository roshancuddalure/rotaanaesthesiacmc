import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import AxeBuilder from '@axe-core/playwright';
const base = process.env.MEMBER_TEST_URL || 'http://127.0.0.1:5190';
const row = { call_level: '4TH_CALL', members: 4, minimum: 10, maximum: 12, gap: 2, adjusted_gap: 0.5 };
const cases = [
  { name: 'equal', value: { allocation_mode: 'equal_counts', status: 'within_target', changed: 3, after: [row] }, title: 'Equal-count allocation', summary: '2', success: true },
  { name: 'availability', value: { allocation_mode: 'availability', status: 'within_target', changed: 3, after: [{ ...row, minimum: 1, gap: 11 }] }, title: 'Availability-based allocation', summary: '11', success: true },
  { name: 'unknown', value: { allocation_mode: 'future_policy', status: 'within_target', changed: 3, after: [row] }, title: 'Allocation policy not reported', summary: '2', success: false },
  { name: 'missing', value: { allocation_mode: 'equal_counts', status: 'within_target', changed: 3, after: [] }, title: 'Equal-count allocation', summary: 'Not reported', success: false },
  { name: 'inconsistent', value: { allocation_mode: 'equal_counts', status: 'within_target', changed: 3, after: [{ ...row, gap: 1 }] }, title: 'Equal-count allocation', summary: 'Not reported', success: false },
  { name: 'equal-over-target', value: { allocation_mode: 'equal_counts', status: 'within_target', changed: 3, after: [{ ...row, minimum: 1, gap: 11 }] }, title: 'Equal-count allocation', summary: '11', success: false },
];
const report = { scope: 'Current proposal-fairness.ts on browser presentation fixture with actual shared styles. Synthetic response cases; no allocation-engine or API claims.', cases: [], errors: [], writes: 0 };
const browser = await chromium.launch();
try {
  for (const width of [390, 1440]) for (const colorScheme of ['light', 'dark']) {
    const context = await browser.newContext({ viewport: { width, height: 900 }, colorScheme });
    const page = await context.newPage();
    page.on('pageerror', error => report.errors.push(error.message));
    page.on('request', request => { if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method())) report.writes++; });
    await page.route('**/__fairness-presentation', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Proposal fairness presentation</title><link rel="stylesheet" href="/src/styles.css"><link rel="stylesheet" href="/src/premium-theme.css"><link rel="stylesheet" href="/src/interface-upgrade.css"></head><body><main style="max-width:1200px;margin:auto;padding:16px"><h1>Duty rota</h1><h2>Proposal fairness review</h2><div id="fixture" class="panel"></div></main></body></html>' }));
    await page.goto(base + '/__fairness-presentation');
    for (const scenario of cases) {
      let checks = 0;
      const check = (actual, expected, name) => { assert.equal(actual, expected, `${width}/${colorScheme}/${scenario.name}: ${name}`); checks++; };
      await page.evaluate(async value => {
        const { proposalFairnessReview } = await import('/src/proposal-fairness.ts');
        document.querySelector('#fixture').innerHTML = proposalFairnessReview(value);
      }, scenario.value);
      await page.evaluate(() => document.fonts.ready);
      check(await page.locator('h3').textContent(), scenario.title, 'Policy title');
      check(await page.locator('.fairness-summary-cards div').nth(2).locator('dd').textContent(), scenario.summary, 'Largest raw gap');
      check((await page.locator('[data-proposal-fairness]').textContent()).includes('Server reports the selected count target met in this draft'), scenario.success, 'Success badge agrees with validated policy and counts');
      check(await page.locator('tbody tr').count(), scenario.value.after.length, 'Exact returned rows retained');
      if (scenario.value.after.length) {
        const expected = scenario.value.after[0];
        for (const [label, number] of [['Minimum', expected.minimum], ['Maximum', expected.maximum], ['Raw gap', expected.gap]]) {
          check(await page.locator(`td[data-label="${label}"]`).textContent(), String(number), `Exact ${label}`);
        }
        if (scenario.name !== 'inconsistent') {
          const range = await page.locator('.fairness-range-track i').evaluate(el => ({ left: parseFloat(el.style.left), width: parseFloat(el.style.width) }));
          check(Math.abs(range.left - expected.minimum / expected.maximum * 100) < 0.001, true, 'Plotted minimum agrees with exact table');
          check(Math.abs(range.width - (expected.maximum - expected.minimum) / expected.maximum * 100) < 0.001, true, 'Plotted range width agrees with exact minimum and maximum');
        }
      }
      if (scenario.name === 'inconsistent') check(await page.locator('.fairness-range-track i').count(), 0, 'Invalid range withheld');
      check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true, 'No page overflow');
      const accessibility = await new AxeBuilder({ page }).include('[data-proposal-fairness]').analyze();
      check(accessibility.violations.length, 0, `No scoped axe violations (${accessibility.violations.map(item => item.id).join(', ')})`);
      report.cases.push({ width, colorScheme, scenario: scenario.name, checks, axeViolations: accessibility.violations.length });
    }
    await context.close();
  }
  assert.equal(report.errors.length, 0);
  assert.equal(report.writes, 0);
  report.status = 'passed';
} catch (error) { report.status = 'failed'; report.failure = String(error); throw error; }
finally { await browser.close(); await writeFile('../docs/allocation-progress/proposal-fairness-presentation-verification.json', JSON.stringify(report, null, 2)); console.log(JSON.stringify(report)); }
