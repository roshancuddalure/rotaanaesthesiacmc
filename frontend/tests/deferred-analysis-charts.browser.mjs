import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import ts from 'typescript';
import { chromium } from 'playwright';
const base = process.env.MEMBER_TEST_URL || 'http://127.0.0.1:5190';
const ui = await readFile(new URL('../src/ui.ts', import.meta.url), 'utf8');
const moduleUrl = source => 'data:text/javascript;base64,' + Buffer.from(ts.transpileModule(source.replace('import { esc as escapeHtml } from "./ui";', `${ui}\nconst escapeHtml = esc;`), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2021 } }).outputText).toString('base64');
const candidateUrl = moduleUrl(await readFile(new URL('../src/analysis-charts.ts', import.meta.url), 'utf8'));
const baselineUrl = moduleUrl(execFileSync('git', ['show', 'cb25f7d:frontend/src/analysis-charts.ts'], { encoding: 'utf8' }));
const report = { scope: 'Actual chart module; isolated fixture, no API or data writes. Synthetic 1500-entry stress case; no universal performance claim.', checks: [], measurements: [], errors: [] };
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.on('pageerror', error => report.errors.push(error.message));
  await page.route('**/__chart-defer', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><html lang="en"><head><title>Chart verification</title><link rel="stylesheet" href="/src/styles.css"></head><body><h1>Chart verification</h1><div style="height:3000px"></div><main id="fixture"></main></body></html>' }));
  await page.goto(base + '/__chart-defer');
  await page.evaluate(async ({ candidateUrl, baselineUrl }) => {
    window.chartModule = await import(candidateUrl);
    window.baselineChartModule = await import(baselineUrl);
    window.entries = Array.from({ length: 1500 }, (_, i) => ({ label: `Person ${i}`, total: i % 20, weekend: Math.min(i % 20, i % 3) }));
    window.chartModule.installDeferredAnalysisCharts(document);
    window.chartModule.installDeferredAnalysisCharts(document);
    document.querySelector('#fixture').innerHTML = window.chartModule.renderAnalysisBars(window.entries, 'Large comparison');
  }, { candidateUrl, baselineUrl });
  const check = (actual, expected, name) => { assert.equal(actual, expected, name); report.checks.push(name); };
  await page.waitForTimeout(150);
  check(await page.locator('.bar-col').count(), 0, 'Offscreen large chart has no decorative bar DOM');
  check(await page.locator('tbody tr').count(), 1500, 'All exact data rows immediately available');
  await page.locator('.chart-data summary').evaluate(el => el.focus({ preventScroll: true }));
  await page.waitForFunction(() => document.querySelectorAll('.bar-col').length === 1500);
  check(await page.locator('[data-deferred-analysis-chart]').getAttribute('data-deferred-analysis-chart'), 'ready', 'Keyboard focus hydrates chart');
  check(await page.locator('script[data-analysis-chart-payload]').count(), 0, 'Consumed payload removed');
  const reset = async title => {
    await page.evaluate(title => {
      window.scrollTo(0, 0);
      document.querySelector('#fixture').innerHTML = window.chartModule.renderAnalysisBars(window.entries, title);
    }, title);
    await page.waitForTimeout(100);
  };
  await reset('Print comparison');
  check(await page.locator('.bar-col').count(), 0, 'Dynamic replacement starts deferred');
  await page.evaluate(() => dispatchEvent(new Event('beforeprint')));
  check(await page.locator('.bar-col').count(), 1500, 'Before-print synchronously hydrates offscreen visual chart');
  await reset('Viewport comparison');
  check(await page.locator('.bar-col').count(), 0, 'Replacement remains deferred offscreen');
  await page.locator('.analysis-chart').scrollIntoViewIfNeeded();
  await page.waitForFunction(() => document.querySelectorAll('.bar-col').length === 1500);
  check(await page.locator('.bar-col').count(), 1500, 'Near-viewport observation hydrates chart');
  await page.evaluate(() => { window.scrollTo(0, 0); document.querySelector('#fixture').replaceChildren(); });
  // Detached hosts compare synchronous markup + DOM creation without viewport hydration.
  report.measurements = await page.evaluate(() => {
    const rows = [];
    for (let repeat = 0; repeat < 7; repeat++) {
      for (const variant of repeat % 2 ? ['candidate', 'baseline'] : ['baseline', 'candidate']) {
        const module = variant === 'baseline' ? window.baselineChartModule : window.chartModule;
        const host = document.createElement('div');
        const start = performance.now();
        host.innerHTML = module.renderAnalysisBars(window.entries, 'Stress comparison');
        rows.push({ repeat, variant, milliseconds: performance.now() - start, elements: host.querySelectorAll('*').length, columns: host.querySelectorAll('.bar-col').length, dataRows: host.querySelectorAll('tbody tr').length });
      }
    }
    return rows;
  });
  const summarize = variant => {
    const rows = report.measurements.filter(row => row.variant === variant);
    const times = rows.map(row => row.milliseconds).sort((a, b) => a - b);
    return { medianMilliseconds: times[3], minimumMilliseconds: times[0], maximumMilliseconds: times[6], elements: rows[0].elements, columns: rows[0].columns, dataRows: rows[0].dataRows };
  };
  report.summary = { baseline: summarize('baseline'), candidate: summarize('candidate') };
  check(report.summary.baseline.columns, 1500, 'Baseline constructs all visual columns synchronously');
  check(report.summary.candidate.columns, 0, 'Candidate defers all visual columns');
  check(report.summary.candidate.dataRows, 1500, 'Candidate retains all exact data rows');
  await page.evaluate(() => {
    window.scrollTo(0, 0);
    const entries = Array.from({ length: 41 }, (_, i) => ({ label: i ? `Safe ${i}` : '</script><img src=x onerror="window.injected=true">', total: i }));
    document.querySelector('#fixture').innerHTML = window.chartModule.renderAnalysisBars(entries, 'Escaping verification');
    document.querySelector('.bar-chart').focus({ preventScroll: true });
  });
  check(await page.locator('.bar-col small').first().textContent(), '</script><img src=x onerror="window.injected=true">', 'Hydrated hostile label round-trips as exact literal text');
  check(await page.locator('#fixture img').count(), 0, 'Hydrated label cannot inject an image element');
  check(await page.evaluate(() => window.injected === undefined), true, 'Hydrated label cannot execute an event handler');
  await page.evaluate(() => {
    const entries = Array.from({ length: 41 }, (_, i) => ({ label: `Invalid ${i}`, total: 4, weekend: i === 0 ? NaN : 1 }));
    document.querySelector('#fixture').innerHTML = window.chartModule.renderAnalysisBars(entries, 'Invalid breakdown');
    document.querySelector('.bar-chart').focus({ preventScroll: true });
  });
  check(await page.locator('.bar-col').first().locator('.chart-unavailable').count(), 1, 'Invalid weekend remains unplottable after JSON hydration');
  check(await page.locator('.bar-col').first().locator('.bar').count(), 0, 'Invalid weekend cannot become a fabricated zero visual segment');
  const fallback = await browser.newPage();
  await fallback.goto(base);
  const fallbackColumns = await fallback.evaluate(async url => {
    Object.defineProperty(window, 'IntersectionObserver', { value: undefined, configurable: true });
    const module = await import(url);
    document.body.innerHTML = module.renderAnalysisBars(Array.from({ length: 41 }, (_, i) => ({ label: `Fallback ${i}`, total: i })), 'Fallback');
    module.installDeferredAnalysisCharts(document);
    return document.querySelectorAll('.bar-col').length;
  }, candidateUrl);
  check(fallbackColumns, 41, 'No-IntersectionObserver fallback renders immediately');
  await fallback.close();
  check(report.errors.length, 0, 'No JavaScript errors');
  report.status = 'passed';
} catch (error) { report.status = 'failed'; report.failure = String(error); throw error; }
finally { await browser.close(); await writeFile('../docs/allocation-progress/deferred-analysis-chart-verification.json', JSON.stringify(report, null, 2)); console.log(JSON.stringify(report)); }
