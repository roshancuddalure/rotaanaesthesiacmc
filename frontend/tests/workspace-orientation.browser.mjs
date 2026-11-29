import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {chromium} from 'playwright';
const base=process.env.MEMBER_TEST_URL||'http://127.0.0.1:5178';
const browser=await chromium.launch();
const report={scope:'Actual frontend modules on isolated editor fixture; no API mocks or clinical claims',cases:[],writes:0};
try {
 for(const width of [1440,390]) for(const colorScheme of ['light','dark']) {
  const context=await browser.newContext({viewport:{width,height:900},colorScheme});
  const page=await context.newPage();let checks=0;
  const check=(value,name)=>{assert.ok(value,name);checks++;};
  page.on('request',r=>{if(!['GET','HEAD','OPTIONS'].includes(r.method()))report.writes++;});
  await page.route('**/__orientation',r=>r.fulfill({contentType:'text/html',body:`<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Editor verification</title><link rel="stylesheet" href="/src/styles.css"><link rel="stylesheet" href="/src/premium-theme.css"><link rel="stylesheet" href="/src/interface-upgrade.css"></head><body><main><h1 id="section-title">Members</h1><section id="view-root"><div class="table-scroll"><table><caption>Monthly allocation</caption><thead><tr><th>Name</th><th>Duties</th></tr></thead><tbody><tr><td>Sample person</td><td>4</td></tr></tbody></table></div></section><dialog aria-labelledby="editor-title"><header><h2 id="editor-title">Edit posting</h2></header><label for="draft">Notes</label><input id="draft" required value="Unsaved notes"><button type="button" id="close">Close</button></dialog></main></body></html>`}));
  await page.goto(base+'/__orientation');
  await page.evaluate(async()=>{
   const {installInterfaceExperience}=await import('/src/interface-experience.ts');
   const {installWorkspaceOrientation}=await import('/src/workspace-orientation.ts');
   installInterfaceExperience(document);installWorkspaceOrientation(document);
   document.querySelector('dialog').showModal();
  });
  await page.locator('[data-workspace-breadcrumb]').waitFor();
  check((await page.locator('[data-workspace-breadcrumb]').textContent())==='Members / Edit posting','Context breadcrumb reflects section and editor');
  check(await page.locator('[data-workspace-breadcrumb] a').count()===0,'Breadcrumb cannot navigate away from unsaved draft');
  check(await page.locator('#draft').inputValue()==='Unsaved notes','Unsaved notes preserved');
  check(await page.locator('[data-required-indicator]').count()===1,'Required indicator follows native field');
  await page.evaluate(()=>document.querySelector('dialog').close());
  const compact=page.locator('button[data-table-density="compact"]');
  await compact.focus();await page.keyboard.press('Enter');
  check(await compact.getAttribute('aria-pressed')==='true','Keyboard density selection works');
  check(await page.locator('#draft').inputValue()==='Unsaved notes','Density does not alter unsaved form');
  const region=page.locator('.table-scroll');
  check(await region.getAttribute('tabindex')==='0','Table scroll region keyboard reachable');
  check(await region.getAttribute('aria-label')==='Monthly allocation','Table region labelled from caption');
  check(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'No page overflow');
  report.cases.push({width,colorScheme,checks});await context.close();
 }
 assert.equal(report.writes,0);report.status='passed';
} finally {
 await browser.close();
 await writeFile('../docs/allocation-progress/workspace-orientation-verification.json',JSON.stringify(report,null,2));
 console.log(JSON.stringify(report));
}
