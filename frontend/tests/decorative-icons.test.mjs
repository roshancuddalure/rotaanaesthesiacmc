import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';
import { chromium } from 'playwright';

const source = await readFile(new URL('../src/decorative-icons.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 } }).outputText;
const { decorativeIcon } = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`);
const names = ['close', 'menu', 'star', 'warning', 'lock', 'check', 'chevron', 'search'];

test('every shared decorative icon has a self-contained accessible-safe SVG and escaped class', () => {
  for (const name of names) {
    const html = decorativeIcon(name, 'sample" onload="bad <&>');
    assert.match(html, /^<svg /);
    assert.match(html, /aria-hidden="true"/);
    assert.match(html, /focusable="false"/);
    assert.match(html, /stroke="currentColor"/);
    assert.match(html, /viewBox="0 0 24 24"/);
    assert.match(html, /class="app-icon sample&quot; onload=&quot;bad &lt;&amp;&gt;"/);
    assert.doesNotMatch(html, /<script|<image|<use|href=|style=/);
  }
});

test('shared icons keep existing control names and introduce no focus targets or remote assets', async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    let network = 0;
    page.on('request', () => network++);
    await page.setContent(`<main>${names.map((name, index) => `<button aria-label="${name} action">${decorativeIcon(name, index === 0 ? 'sample" onload="bad <&>' : '')}</button>`).join('')}</main>`);
    for (const name of names) {
      const button = page.getByRole('button', { name: `${name} action`, exact: true });
      assert.equal(await button.count(), 1);
      assert.equal(await button.locator('svg').getAttribute('aria-hidden'), 'true');
    }
    assert.equal(await page.getByRole('img').count(), 0);
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), 'close action');
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), 'menu action');
    assert.equal(network, 0);
    assert.equal(await page.locator('[onload]').count(), 0);
  } finally { await browser.close(); }
});
