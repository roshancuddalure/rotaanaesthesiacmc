import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';
const ui = await readFile(new URL('../src/ui.ts', import.meta.url), 'utf8');
const source = (await readFile(new URL('../src/analysis-charts.ts', import.meta.url), 'utf8')).replace('import { esc as escapeHtml } from "./ui";', `${ui}\nconst escapeHtml = esc;`);
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2021 } }).outputText;
const { renderAnalysisBars } = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`);

test('analysis charts expose exact accessible values and escape all returned labels', () => {
  const html = renderAnalysisBars([{ label: '<img>', title: '<script>', total: 7, weekend: 2 }], '<Title>');
  assert.match(html, /analysis-chart-title visually-hidden">&lt;Title&gt;/);
  assert.match(html, /data-label="Total">7</);
  assert.match(html, /data-label="Weekend">2</);
  assert.match(html, /data-label="Weekday">5</);
  assert.match(html, /<summary>View chart data/);
  assert.doesNotMatch(html, /<img>|<script>/);
});
test('invalid breakdowns do not manufacture negative weekdays or infinite geometry', () => {
  const html = renderAnalysisBars([{ label: 'Invalid', total: 2, weekend: 5 }], 'Bad data', Infinity);
  assert.match(html, /data-label="Weekday">Unavailable</);
  assert.doesNotMatch(html, /height:(?:Infinity|NaN|-)/);
  assert.match(html, /Some values cannot be plotted/);
  assert.match(renderAnalysisBars([], 'Empty'), /No chart data available/);
});


test('large visual charts defer only decorative bars, with exact data and inert escaped payload', () => {
  const entries = Array.from({ length: 41 }, (_, i) => ({ label: i === 0 ? '</script><img src=x>' : `Person ${i}`, total: i, weekend: 0 }));
  const html = renderAnalysisBars(entries, 'Large chart');
  assert.match(html, /data-deferred-analysis-chart="pending"/);
  assert.doesNotMatch(html, /class="bar-col"/);
  assert.equal((html.match(/<tr>/g) || []).length, 42);
  assert.match(html, /data-label="Total">40</);
  assert.doesNotMatch(html, /<img src=x>/);
  const payload = html.match(/data-analysis-chart-payload>([\s\S]*?)<\/script>/)[1];
  assert.equal(JSON.parse(payload).entries[0].label, '</script><img src=x>');
  assert.doesNotMatch(renderAnalysisBars(entries.slice(0, 40), 'Small chart'), /data-deferred-analysis-chart/);
});
