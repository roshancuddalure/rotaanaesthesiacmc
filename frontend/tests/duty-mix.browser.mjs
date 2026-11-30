import assert from 'node:assert/strict';
import {chromium, firefox, webkit} from 'playwright';
import AxeBuilder from '@axe-core/playwright';
import {writeFile} from 'node:fs/promises';
const results=[];
for(const [engine,launcher] of Object.entries({chromium,firefox,webkit})) {
  const browser=await launcher.launch({headless:true});
  try { for(const width of [390,1440]) {
    const context=await browser.newContext({viewport:{width,height:900}});
    const page=await context.newPage(), errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    const mix={status:'proposal_refinement',swaps:1,cycles:0,trials:3,trial_limit:256,inspections:10,inspection_limit:30000,limit_reached:true,refusals:{rest:1},before_score:12,after_score:4,duty_counts_preserved:true,extra_credits_preserved:true,profile_counts_preserved:true,limitations:['Bounded search; further safe improvements may exist.'],people:[{person_id:'a',person:'Dr Example <safe>',call_level:'2ND_CALL',total:6,before:{CAESAR:4,MAIN:1,RC:1},after:{CAESAR:3,MAIN:2,RC:1},targets:{CAESAR:2,MAIN:2,RC:2},eligible_types:['CAESAR','MAIN','RC']},{person_id:'b',person:'Dr Other',call_level:'2ND_CALL',total:6,before:{CAESAR:1,MAIN:4,RC:1},after:{CAESAR:2,MAIN:3,RC:1},targets:{CAESAR:2,MAIN:2,RC:2},eligible_types:['CAESAR','MAIN','RC']}]};
    const preview={month:'2026-11',token:'mock',plan_hash:'mock',context_hash:'mock',summary:{moves:0,swaps:1,cross_unit:0,levels_balanced_before:1,levels_balanced_after:1,duty_mix_refinement:mix},levels:[],moves:[],members:[]};
    await page.route('**/__mix',r=>r.fulfill({contentType:'text/html',body:'<html lang="en"><head><title>Mix review</title><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/src/styles.css"><link rel="stylesheet" href="/src/premium-theme.css"></head><body><main><h1>Mix review</h1></main></body></html>'}));
    await page.route('**/api/**',r=>{const p=new URL(r.request().url()).pathname;let body=[];if(p.endsWith('/status'))body={enabled:true,levels:[],batches:[]};if(p.endsWith('/preview-jobs'))body={id:'mock',status:'completed',preview};return r.fulfill({contentType:'application/json',body:JSON.stringify(body)});});
    await page.goto('http://127.0.0.1:5190/__mix');
    await page.evaluate(async()=>{const m=await import('/src/balance-duties.ts');await m.openBalanceDuties('2026-11',()=>{});});
    const section=page.locator('[data-duty-mix-refinement]');await section.waitFor();
    assert.match(await section.innerText(),/12.00 to 4.00/);assert.match(await section.innerText(),/reached its limit/);
    await section.locator('summary').click();assert.equal(await section.locator('[data-duty-mix-person]:visible').count(),2);
    assert.match(await section.locator('tbody').innerText(),/Dr Example <safe>/);
    await section.locator('input').fill('example');assert.equal(await section.locator('[data-duty-mix-person]:visible').count(),1);
    await section.locator('input').fill('none');assert.equal(await section.locator('[data-duty-mix-person]:visible').count(),0);
    await section.locator('input').fill('CAESAR');assert.equal(await section.locator('[data-duty-mix-person]:visible').count(),2);
    assert.equal(await page.locator('[data-balance-apply]').isDisabled(),true);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    const axe=await new AxeBuilder({page}).include('[data-duty-mix-refinement]').analyze();assert.deepEqual(axe.violations.filter(v=>['serious','critical'].includes(v.impact)).map(v=>v.id),[]);
    assert.deepEqual(errors,[]);results.push({engine,width,search:true,escapedNames:true,reviewGate:true,noPageOverflow:true,axeSerious:0});await context.close();
  }} finally {await browser.close();}
}
await writeFile('../docs/allocation-progress/duty-mix-browser.json',JSON.stringify(results,null,2));console.log(JSON.stringify({passed:results.length}));
