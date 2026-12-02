import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {chromium} from 'playwright';
import AxeBuilder from '@axe-core/playwright';

const base='http://127.0.0.1:5187',api='http://127.0.0.1:8037';
const endpoint='/api/v1/admin/ot-calendar-settings';
const report={workflows:[],viewports:[],errors:[]};
const browser=await chromium.launch({headless:true});
try {
  assert.equal((await fetch(api+'/__fixture/reset',{method:'POST'})).status,200);
  const context=await browser.newContext({viewport:{width:1440,height:1000}}),page=await context.newPage();
  page.on('pageerror',e=>report.errors.push(e.message));
  page.on('dialog',dialog=>dialog.accept());
  await page.route('**/__ot-switch',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><html lang="en"><head><title>OT settings test</title><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/src/styles.css"></head><body><main id="host" style="padding:16px"></main></body></html>'}));
  await page.route('**/api/**',async r=>{const u=new URL(r.request().url());const response=await r.fetch({url:api+u.pathname+u.search});await r.fulfill({response});});
  await page.goto(base+'/__ot-switch');
  const render=()=>page.evaluate(async()=>{(await import('/src/services/api.ts')).setAuthToken('isolated-ot-fixture');await(await import('/src/ot-calendar.ts')).renderOtCalendar(document.querySelector('#host'));});
  await render();
  await page.getByRole('button',{name:'Disable Unit OT Calendar',exact:true}).click();
  await page.getByRole('button',{name:'Enable Unit OT Calendar',exact:true}).waitFor();
  assert.equal(await page.getByLabel('Unit',{exact:true}).count(),0);
  await render();
  await page.getByRole('button',{name:'Enable Unit OT Calendar',exact:true}).waitFor();
  report.workflows.push('Disable persists; switch remains accessible after reload');
  await page.getByRole('button',{name:'Enable Unit OT Calendar',exact:true}).click();
  await page.getByLabel('Unit',{exact:true}).waitFor();
  report.workflows.push('Enable restores actual unit calendar editor');
  for(const width of [1440,390,320]) {
    await page.setViewportSize({width,height:1000});
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
    const a11y=await new AxeBuilder({page}).include('[aria-label="OT calendar settings"]').analyze();
    assert.deepEqual(a11y.violations,[]);
    report.viewports.push({width,overflow:false,violations:0});
  }
  // Another administrator changes the setting; the old page cannot overwrite it.
  const previous=await(await fetch(api+endpoint)).json();
  assert.equal((await fetch(api+endpoint,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({enabled:false,base_revision:previous.revision})})).status,200);
  await page.getByRole('button',{name:'Disable Unit OT Calendar',exact:true}).click();
  await page.getByRole('button',{name:'Reload setting',exact:true}).waitFor();
  await page.getByRole('button',{name:'Reload setting',exact:true}).click();
  await page.getByRole('button',{name:'Enable Unit OT Calendar',exact:true}).waitFor();
  report.workflows.push('Stale setting rejected; explicit reload recovers');
  let writes=0;
  await page.route('**'+endpoint,async route=>{
    if(route.request().method()==='PUT'){
      writes++;const u=new URL(route.request().url());await route.fetch({url:api+u.pathname});await route.abort('failed');
    }else await route.fallback();
  });
  await page.getByRole('button',{name:'Enable Unit OT Calendar',exact:true}).click();
  await page.getByRole('button',{name:'Reload setting',exact:true}).waitFor();
  assert.equal(writes,1);
  await page.getByRole('button',{name:'Reload setting',exact:true}).click();
  await page.getByRole('button',{name:'Disable Unit OT Calendar',exact:true}).waitFor();
  assert.equal(writes,1);
  report.workflows.push('Lost save response never retries mutation; readback confirms durable state');
  assert.deepEqual(report.errors,[]);
  await context.close();
  report.status='PASS';
} finally {
  await browser.close();
  await writeFile(new URL('../../docs/allocation-progress/ot-admin-switch-browser.json',import.meta.url),JSON.stringify(report,null,2));
}
console.log(JSON.stringify(report));
