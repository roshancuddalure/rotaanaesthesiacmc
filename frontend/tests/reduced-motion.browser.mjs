// Actual shared CSS preference regression; no server, API or institute data.
import { chromium, firefox, webkit } from 'playwright';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
const root = resolve('..');
const files = ['styles.css', 'premium-theme.css', 'interface-upgrade.css', 'mobile-filter-panel.css', 'ot-calendar.css', 'rota-table-context.css'].map(f => 'frontend/src/' + f);
const report = { scope: 'Actual shared CSS in isolated fixture. Universal reduced-motion rules and runtime preference transitions; not native-device, screen-reader or all-workflow certification.', started_at: new Date().toISOString(), status: 'running', source_hashes: {}, cases: [], api_requests: 0 };
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
let css = '';
for (const path of files) { const bytes = await readFile(resolve(root, path)); report.source_hashes[path] = sha(bytes); css += '\n' + bytes; }
const samples = ['spinner', 'skeleton', 'modal-backdrop', 'person-modal', 'toast', 'unit-assignment-highlight', 'balance-spinner', 'rr-switch__thumb', 'limits-switch__thumb', 'panel', 'primary', 'motion-probe'];
const html = `<!doctype html><html><head><style>.motion-probe{animation:spin 20s linear infinite;transition:transform 20s}.motion-probe::before,.motion-probe::after{content:'probe';animation:spin 20s linear infinite;transition:transform 20s}</style><style>${css}</style></head><body>${samples.map((c, i) => `<div id="sample${i}" class="${c}">Motion sample ${i}</div>`).join('')}</body></html>`;
try {
  for (const [name, type] of [['chromium', chromium], ['firefox', firefox], ['webkit', webkit]]) {
    const browser = await type.launch({ headless: true });
    try {
      const page = await browser.newPage(); await page.setContent(html);
      const read = () => page.evaluate(() => [...document.querySelectorAll('[id^="sample"]')].flatMap(e => ['', '::before', '::after'].map(p => { const s = getComputedStyle(e, p); return { id: e.id, pseudo: p, animation: s.animationName, animationDuration: s.animationDuration, transitionDuration: s.transitionDuration, scrollBehavior: s.scrollBehavior }; })));
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      assert((await read()).some(x => x.animation !== 'none' && parseFloat(x.animationDuration) > 0.1), 'negative control: ordinary preference retains actual motion');
      for (const iteration of [1, 2]) {
        await page.emulateMedia({ reducedMotion: 'reduce' }); const reduced = await read();
        for (const x of reduced) { assert.equal(x.animation, 'none', `${name} ${x.id}${x.pseudo} animation`); assert(x.transitionDuration.split(',').every(v => parseFloat(v) === 0), `${name} ${x.id}${x.pseudo} transition`); assert.equal(x.scrollBehavior, 'auto'); }
        report.cases.push({ browser: name, version: browser.version(), preference: 'reduce', iteration, elements: samples.length, pseudo_inclusive_samples: reduced.length, assertions: reduced.length * 3, ordinary_motion_negative_control: true });
        await page.emulateMedia({ reducedMotion: 'no-preference' }); assert((await read()).some(x => x.animation !== 'none' && parseFloat(x.animationDuration) > 0.1), 'motion restored when preference removed');
      }
    } finally { await browser.close(); }
  }
  report.status = 'passed';
} catch (error) { report.status = 'failed'; report.error = error.stack; process.exitCode = 1; }
for (const path of files) if (sha(await readFile(resolve(root, path))) !== report.source_hashes[path]) { report.status = 'source_changed_during_run'; process.exitCode = 1; }
report.finished_at = new Date().toISOString(); await writeFile(resolve(root, 'docs/frontend-upgrade/reduced-motion-verification.json'), JSON.stringify(report, null, 2));
console.log(JSON.stringify({ status: report.status, cases: report.cases.length, assertions: report.cases.reduce((s, c) => s + c.assertions, 0) }));
