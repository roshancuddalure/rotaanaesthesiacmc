import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';
import { chromium, firefox, webkit } from 'playwright';

const source = await readFile(new URL('../src/interface-experience.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2021 } }).outputText;
const moduleUrl = `data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`;

test('table density is keyboard operable, persistent, rerender-safe and presentation only', async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.route('http://interface.test/', route => route.fulfill({ contentType: 'text/html', body: '<main id="app"><div id="view-root"><form><label for="person">Name</label><input id="person" required value="Untouched draft"><label for="marked">Existing required</label><input id="marked" required></form><table><tbody><tr><td>Saved assignment</td></tr></tbody></table></div></main>' }));
    await page.goto('http://interface.test/');
    await page.evaluate(async url => {
      const module = await import(url);
      window.disposeExperience = module.installInterfaceExperience(document);
      window.sameInstaller = window.disposeExperience === module.installInterfaceExperience(document);
    }, moduleUrl);
    assert.equal(await page.evaluate(() => window.sameInstaller), true);
    assert.equal(await page.locator('[data-interface-display]').count(), 1);
    assert.equal(await page.locator('[data-required-indicator]').count(), 1);
    const compact = page.getByRole('button', { name: 'Compact', exact: true });
    await compact.focus(); await page.keyboard.press('Enter');
    assert.equal(await compact.getAttribute('aria-pressed'), 'true');
    assert.equal(await page.locator('html').getAttribute('data-table-density'), 'compact');
    assert.equal(await page.evaluate(() => localStorage.getItem('duty_rota_table_density')), 'compact');
    assert.equal(await page.locator('#person').inputValue(), 'Untouched draft');
    assert.equal(await page.locator('td').innerText(), 'Saved assignment');
    assert.match(await page.locator('[data-density-status]').innerText(), /assignments are unchanged/);
    await page.evaluate(() => {
      document.getElementById('view-root').innerHTML = '<h2>Next page</h2><table><tbody><tr><td>Another unchanged row</td></tr></tbody></table>';
    });
    await page.waitForFunction(() => document.querySelectorAll('[data-interface-display]').length === 1);
    assert.equal(await page.getByRole('button', { name: 'Compact', exact: true }).getAttribute('aria-pressed'), 'true');
    await page.evaluate(() => { document.getElementById('view-root').innerHTML = '<p>No table on this page.</p>'; });
    await page.waitForFunction(() => !document.querySelector('[data-interface-display]'));
    await page.evaluate(() => window.disposeExperience());
    assert.equal(await page.locator('[data-interface-display]').count(), 0);
  } finally { await browser.close(); }
});

test('blocked storage does not block controls or mutate form values', async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.setContent('<div id="view-root"><input value="Draft"><table><tbody><tr><td>Unchanged</td></tr></tbody></table></div>');
    await page.evaluate(async url => { (await import(url)).installInterfaceExperience(document); }, moduleUrl);
    await page.getByRole('button', { name: 'Compact', exact: true }).click();
    assert.equal(await page.locator('html').getAttribute('data-table-density'), 'compact');
    assert.equal(await page.locator('input').inputValue(), 'Draft');
  } finally { await browser.close(); }
});

test('required indicators support wrapped editor labels without changing optional, read-only or hidden fields', async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.setContent('<div id="view-root"><form><label>Member name<input name="member" required value="Saved draft"></label><label>Session<select name="session" required><option>AM</option></select></label><label>Notes (optional)<textarea name="notes">Untouched</textarea></label><label>Recorded ID<input name="identity" readonly value="fixed"></label><label>Internal<input type="hidden" required value="internal"></label><label>Existing required<input name="marked" required></label></form></div>');
    await page.evaluate(async url => { window.disposeExperience = (await import(url)).installInterfaceExperience(document); }, moduleUrl);
    assert.equal(await page.locator('[data-required-indicator]').count(), 2);
    assert.match(await page.locator('label').filter({has: page.locator('[name="member"]')}).innerText(), /Member name.*required/);
    assert.match(await page.locator('label').filter({has: page.locator('[name="session"]')}).innerText(), /Session[\s\S]*required/);
    assert.equal(await page.locator('[name="member"]').inputValue(), 'Saved draft');
    assert.equal(await page.locator('[name="session"]').inputValue(), 'AM');
    assert.equal(await page.locator('[name="notes"]').inputValue(), 'Untouched');
    assert.equal(await page.locator('[name="identity"]').getAttribute('readonly'), '');
    assert.equal(await page.locator('label').filter({has: page.locator('[name="identity"]')}).locator('[data-required-indicator]').count(), 0);
    assert.deepEqual(await page.locator('[data-required-indicator]').evaluateAll(nodes => nodes.map(node => node.getAttribute('aria-hidden'))), ['true', 'true']);
    await page.evaluate(() => document.querySelector('form').append(document.createElement('span')));
    await page.waitForTimeout(50);
    assert.equal(await page.locator('[data-required-indicator]').count(), 2);
    await page.evaluate(() => window.disposeExperience());
    assert.equal(await page.locator('[data-required-indicator]').count(), 0);
  } finally { await browser.close(); }
});


test('actual read-only and required label states follow asynchronous form changes in three engines without changing drafts', async () => {
  for (const engine of [chromium, firefox, webkit]) {
    const browser = await engine.launch({ headless: true });
    try {
      const page = await browser.newPage();
      let requests = 0;
      page.on('request', () => requests++);
      await page.setContent('<form><label>Notes<textarea name="notes">Private draft</textarea></label><label>Saved ID (read only)<input name="identity" readonly value="unchanged"></label><label>Server validated<input name="server" value="not inferred optional"></label><label>Hidden<input type="hidden" readonly required></label></form>');
      await page.evaluate(async url => { window.disposeExperience = (await import(url)).installInterfaceExperience(document); }, moduleUrl);
      assert.equal(await page.locator('[data-readonly-indicator]').count(), 0, 'Existing literal read-only label is retained without duplication');
      await page.locator('[name=notes]').evaluate(field => { field.readOnly = true; field.required = true; });
      await page.waitForFunction(() => document.querySelectorAll('[data-readonly-indicator]').length === 1 && document.querySelectorAll('[data-required-indicator]').length === 1);
      assert.equal(await page.locator('[name=notes]').inputValue(), 'Private draft');
      assert.match(await page.locator('label').first().innerText(), /Notes.*required.*read only/);
      assert.equal(await page.locator('[name=server]').locator('..').innerText(), 'Server validated');
      assert.equal(await page.locator('[data-readonly-indicator]').getAttribute('aria-hidden'), 'true');
      await page.locator('[name=notes]').evaluate(field => { field.readOnly = false; field.required = false; });
      await page.waitForFunction(() => !document.querySelector('[data-readonly-indicator]') && !document.querySelector('[data-required-indicator]'));
      await page.locator('[name=notes]').fill('A newer draft');
      assert.equal(await page.locator('[name=notes]').inputValue(), 'A newer draft');
      await page.evaluate(() => window.disposeExperience());
      assert.equal(await page.locator('[name=identity]').inputValue(), 'unchanged');
      assert.equal(requests, 0, 'Presentation state sends no API requests');
    } finally { await browser.close(); }
  }
});
