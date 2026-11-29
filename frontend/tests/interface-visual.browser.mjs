// Reproducible presentation-only component check. Start Vite first, then run:
// MEMBER_TEST_URL=http://127.0.0.1:5178 node tests/interface-visual.browser.mjs
// No application API, credentials or operational records are used.
import { chromium } from 'playwright';
import AxeBuilder from '@axe-core/playwright';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
const base=process.env.MEMBER_TEST_URL || 'http://127.0.0.1:5178';
const screenshots=new URL('../../Debug/',import.meta.url);
const receipt=new URL('../../docs/allocation-progress/interface-component-verification.json',import.meta.url);
await mkdir(screenshots,{recursive:true});
const browser = await chromium.launch({headless:true});
const results=[];
for (const width of [360,390,768,1440]) for (const colorScheme of ['light','dark']) {
 const context=await browser.newContext({viewport:{width,height:1000},colorScheme,reducedMotion:'reduce'});
 const page=await context.newPage(); const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(base+'/component-reference.html');
 await page.locator('#reference-dashboard').waitFor();
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false,`${width}/${colorScheme} page overflow`);
 assert.equal(await page.locator('.fairness-range-chart li').count(),2);
 await page.locator('[data-reference-action="primary"]').click();
 assert.match(await page.locator('[data-reference-result]').innerText(),/completed locally/);
 await page.locator('[data-reference-invalid]').click();
 assert.equal(await page.locator('[name=name]').getAttribute('aria-invalid'),'true');
 await page.locator('[data-reference-dialog]').click();
 await page.locator('dialog[open]').waitFor();
 assert.equal(await page.locator('[data-confirm-action]').isDisabled(),true);
 await page.locator('[data-confirm]').check();
 assert.equal(await page.locator('[data-confirm-action]').isEnabled(),true);
 await page.locator('[data-close]').click();
 assert.equal(await page.locator('dialog[open]').count(),0);
 assert.equal(await page.locator('[data-reference-dialog]').evaluate(element=>element===document.activeElement),true);
 const accessibility=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa','wcag22aa']).analyze();
 await page.screenshot({path:fileURLToPath(new URL(`interface-reference-${width}-${colorScheme}.png`,screenshots)),fullPage:true});
 results.push({width,colorScheme,assertions:8,pageErrors:errors,violations:accessibility.violations.map(v=>({id:v.id,impact:v.impact,nodes:v.nodes.map(n=>n.target)}))});
 await context.close();
}
await browser.close();
await writeFile(receipt,JSON.stringify({created_at:new Date().toISOString(),scope:'Isolated component reference; excludes operational workflow certification',results},null,2));
console.log(JSON.stringify(results));
assert.equal(results.reduce((n,r)=>n+r.violations.length+r.pageErrors.length,0),0);
