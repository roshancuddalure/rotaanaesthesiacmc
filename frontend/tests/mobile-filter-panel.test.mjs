import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';
import { chromium } from 'playwright';

const source = await readFile(new URL('../src/mobile-filter-panel.ts', import.meta.url), 'utf8');
const css = await readFile(new URL('../src/mobile-filter-panel.css', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 } }).outputText;
const moduleUrl = `data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`;

test('mobile filter disclosure retains real controls, drafts, listeners and keyboard operation across resize', async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await page.setContent('<main id="view-root"><section class="unit-board-filters"><div class="unit-board-filters__controls"><label>Find member<input value="Unchanged draft"></label><label>Campus<select><option>Main</option><option selected>Peripheral</option></select></label><button>Clear unit filters</button></div><p role="status">42 postings</p></section><section class="mapping-filters"><p role="alert">Mappings need attention</p><div class="segmented"><button>All mappings</button></div><label>Search mappings<input id="mapping-search" value="Keep this too"></label></section><div class="rota-review-filters"><button aria-pressed="true">Warnings 3</button><button>All</button></div></main>');
    await page.addStyleTag({ content: css });
    await page.evaluate(async url => {
      window.originalInput = document.querySelector('input');
      window.originalSelect = document.querySelector('select');
      window.originalButton = document.querySelector('button');
      window.clicked = 0;
      window.originalButton.addEventListener('click', () => window.clicked++);
      const module = await import(url);
      window.disposeMobile = module.installMobileFilterPanels(document);
      window.sameInstaller = window.disposeMobile === module.installMobileFilterPanels(document);
    }, moduleUrl);
    assert.equal(await page.evaluate(() => window.sameInstaller), true);
    assert.equal(await page.locator('details[data-mobile-filter-panel]').count(), 3);
    assert.equal(await page.getByRole('status').isVisible(), true, 'result count remains outside collapsed filters');
    assert.equal(await page.getByRole('alert').isVisible(), true, 'mapping errors stay visible');
    assert.equal(await page.locator('#mapping-search').isVisible(), true, 'mapping search stays immediately available');
    const summary = page.locator('summary').filter({ hasText: 'Filter unit postings' });
    await summary.focus();
    await page.keyboard.press('Enter');
    await page.locator('input').first().fill('Edited draft');
    await page.getByRole('button', { name: 'Clear unit filters' }).click();
    assert.equal(await page.evaluate(() => window.clicked), 1);
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.waitForFunction(() => !document.querySelector('details[data-mobile-filter-panel]'));
    assert.equal(await page.evaluate(() => document.querySelector('input') === window.originalInput && document.querySelector('select') === window.originalSelect && document.querySelector('button') === window.originalButton), true);
    assert.equal(await page.locator('input').first().inputValue(), 'Edited draft');
    assert.equal(await page.locator('select').inputValue(), 'Peripheral');
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForFunction(() => document.querySelectorAll('details[data-mobile-filter-panel]').length === 3);
    assert.equal(await page.locator('details').first().getAttribute('open'), '', 'expanded preference survives viewport changes');
    await page.getByRole('button', { name: 'Clear unit filters' }).click();
    assert.equal(await page.evaluate(() => window.clicked), 2, 'original listener survives both moves');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false);
    await page.evaluate(() => window.disposeMobile());
    assert.equal(await page.locator('details').count(), 0);
    assert.equal(await page.locator('input').first().inputValue(), 'Edited draft');
  } finally { await browser.close(); }
});

test('rerendered mobile filters remain accessible and focus restoration opens a disclosure', async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 360, height: 800 } });
    await page.setContent('<main id="view-root"></main>');
    await page.evaluate(async url => { window.disposeMobile = (await import(url)).installMobileFilterPanels(document); }, moduleUrl);
    await page.evaluate(() => {
      document.querySelector('main').innerHTML = '<div class="rota-review-filters"><button aria-pressed="true">Warnings 3</button><button>All</button></div>';
      document.querySelector('button').focus();
    });
    await page.waitForFunction(() => document.querySelector('details')?.open === true);
    assert.equal(await page.getByRole('button', { name: 'Warnings 3' }).getAttribute('aria-pressed'), 'true');
    assert.equal(await page.getByRole('button', { name: 'Warnings 3' }).evaluate(el => el === document.activeElement), true);
    await page.evaluate(() => { document.querySelector('main').innerHTML = '<div class="rota-review-filters"><button>All new</button></div>'; });
    await page.waitForFunction(() => document.querySelectorAll('details').length === 1);
    assert.equal(await page.locator('summary').innerText(), 'Filter review items');
    await page.evaluate(() => window.disposeMobile());
    assert.equal(await page.getByRole('button', { name: 'All new' }).isVisible(), true);
  } finally { await browser.close(); }
});
