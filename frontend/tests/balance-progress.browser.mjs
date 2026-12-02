import assert from 'node:assert/strict';
import {chromium, firefox, webkit} from 'playwright';
import AxeBuilder from '@axe-core/playwright';
import {writeFile} from 'node:fs/promises';
const base=process.env.MEMBER_TEST_URL||'http://127.0.0.1:5190';
const results=[];
for(const [name, launcher] of Object.entries({chromium,firefox,webkit})) {
  const browser=await launcher.launch();
  try { for(const width of [390,1440]) {
    const context=await browser.newContext({viewport:{width,height:900}}), page=await context.newPage();
    const errors=[]; page.on('pageerror',e=>errors.push(e.message));
    let gets=0, starts=0, cancelled=false, finish=false;
    const progress={stage:'duty_type_balance',label:'Balancing duty types',detail:'Searching <safe> candidate exchanges',elapsed_seconds:20,stage_elapsed_seconds:10,completed_stages:['prepare_inputs'],stages:[{key:'prepare_inputs',label:'Preparing inputs'},{key:'duty_type_balance',label:'Balancing duty types'},{key:'finalization',label:'Preparing review'}],metrics:{inspections:123},remaining:null,heartbeat_age_seconds:0};
    await page.route('**/__progress',r=>r.fulfill({contentType:'text/html',body:'<html lang="en"><head><title>Balance progress</title><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/src/styles.css"><link rel="stylesheet" href="/src/premium-theme.css"></head><body><main><h1>Balance progress</h1></main></body></html>'}));
    await page.route('**/api/**',async r=>{
      const path=new URL(r.request().url()).pathname;
      let body={enabled:true,batches:[],levels:[]};
      if(path.endsWith('/preview-jobs')){starts++; body={id:'saved-job',status:'queued',progress:{...progress,stage:'queued',label:'Waiting for a worker',detail:'Waiting for a worker',metrics:{},stages:[]}};}
      else if(path.endsWith('/cancel')){cancelled=true;body={status:'cancelled'};}
      else if(path.includes('/preview-jobs/')) {
        gets++;
        if(gets===2)return r.abort('failed');
        body={id:'saved-job',status:finish?'completed':'running',progress,
          ...(finish?{preview:{month:'2026-11',summary:{moves:0,swaps:0},levels:[],members:[],moves:[],token:'mock',plan_hash:'mock'}}:{})};
      }
      return r.fulfill({contentType:'application/json',body:JSON.stringify(body)});
    });
    await page.goto(base+'/__progress');
    const open=()=>page.evaluate(()=>{import('/src/balance-duties.ts').then(m=>{window.previewPromise=m.openBalanceDuties('2026-11',()=>{});});});
    await open();
    const panel=page.locator('[data-balance-progress]'); await panel.waitFor();
    await page.waitForFunction(()=>document.querySelector('[data-progress-heartbeat]')?.textContent.includes('Queued. Waiting for a worker'));
    await page.waitForFunction(()=>document.querySelector('[data-balance-progress]')?.textContent.includes('Searching <safe>'));
    assert.match(await panel.innerText(),/Still estimating/);
    const close=page.locator('[data-balance-close]'); await close.focus();
    const elapsed=await panel.locator('[data-progress-elapsed]').innerText();
    await page.waitForFunction(()=>document.querySelector('[data-progress-heartbeat]')?.textContent.includes('delayed'));
    assert.notEqual(await panel.locator('[data-progress-elapsed]').innerText(),elapsed);
    assert.equal(await close.evaluate(el=>el===document.activeElement),true);
    await page.waitForFunction(()=>document.querySelector('[data-progress-heartbeat]')?.textContent.includes('Worker update'));
    assert.equal(starts,1); // lost poll did not start duplicate work
    progress.remaining={lower_seconds:10,upper_seconds:30,samples:2,basis:'Completed same-month previews; rough estimate.'};
    progress.stage='finalization'; progress.label='Preparing review'; progress.detail='Validating the review'; progress.completed_stages.push('duty_type_balance');
    await page.waitForFunction(()=>document.querySelector('[aria-current="step"]')?.textContent.includes('Preparing review'));
    assert.match(await panel.innerText(),/Based on 2 completed previews/);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    const axe=await new AxeBuilder({page}).include('[data-balance-progress]').analyze();
    assert.deepEqual(axe.violations.filter(v=>['serious','critical'].includes(v.impact)).map(v=>v.id),[]);
    await close.click(); await page.locator('dialog').waitFor({state:'detached'});
    const priorGets=gets; await page.waitForTimeout(1700); assert.equal(gets,priorGets);
    await open(); await panel.waitFor();
    await page.waitForFunction(()=>document.querySelector('[data-balance-progress]')?.textContent.includes('Validating the review'));
    assert.equal(starts,2); // same durable job returned on reopen
    finish=true;
    await page.waitForFunction(()=>!document.querySelector('[data-balance-progress]'));
    assert.equal(await page.locator('[data-balance-apply]').isDisabled(),true);
    assert.equal(cancelled,false); assert.deepEqual(errors,[]);
    await page.locator('[data-balance-close]').click();
    results.push({engine:name,width,status:'passed',lost_poll_recovered:true,focus_preserved:true,elapsed_advanced:true,reopen_completed:true});
    await context.close();
  }} finally { await browser.close(); }
}
await writeFile('../docs/allocation-progress/balance-progress-browser.json',JSON.stringify(results,null,2));
console.log(JSON.stringify({passed:results.length}));
