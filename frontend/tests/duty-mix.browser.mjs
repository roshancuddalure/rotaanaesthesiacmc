import assert from 'node:assert/strict';
import {chromium, firefox, webkit} from 'playwright';
import AxeBuilder from '@axe-core/playwright';
import {writeFile} from 'node:fs/promises';
const results=[];
const base=process.env.MEMBER_TEST_URL||'http://127.0.0.1:5190';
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
    await page.goto(base+'/__mix');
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
    assert.deepEqual(errors,[]);
    // Rounds rule: exceptions, used-up types and the call-level limits are explained.
    const rounds={...mix,rule:'rounds',duty_counts_preserved:false,total_count_fairness_preserved:true,personal_count_changes:[{person_id:'a',before:5,after:6}],first_turn_misses_before:3,first_turn_misses_after:2,worst_type_disparity_before:2,worst_type_disparity_after:1,type_coverage:[{call_level:'2ND_CALL',duty_type:'MAIN',eligible_members:2,assigned:3,zero_before:1,zero_after:0,minimum_before:0,maximum_before:3,minimum_after:1,maximum_after:2,first_turn_capacity_upper_bound:2}],optimal:false,limit_reached:false,people_outside_rounds_before:2,people_outside_rounds_after:2,round_exceptions_before:2,round_exceptions_after:1,supply_limited_after:1,level_bounds:[{call_level:'2ND_CALL',minutes_gap_before:960,minutes_gap_after:480,minutes_gap_bound:960,weekend_gap_before:1,weekend_gap_after:2,weekend_gap_bound:2,night_gap_before:0,night_gap_after:0,night_gap_bound:2,holiday_gap_before:0,holiday_gap_after:0,holiday_gap_bound:2,is_24hr_gap_before:0,is_24hr_gap_after:0,is_24hr_gap_bound:2}],
      people:[{...mix.people[0],total_before:5,missing_types:['MAIN'],type_diagnostics:[{duty_type:'MAIN',held:0,structural_opportunities:3,fixed_rest_blocked:3,reason_code:'fixed_rest_or_overlap',message:'All opportunities are blocked by rest with fixed duties.',observed_refusals:{post_24hr_rest:1}}],rounds_before:2,rounds_after:1,round_exception:'MAIN: 2 held; 3 reassignable MAIN duties were open to them. Those exchanges are blocked by rest.',round_note:null},{...mix.people[1],rounds_before:1,rounds_after:1,round_exception:null,round_note:'RC: 1 held. Every one they could take is held by someone with no more than one more of it, so the type is used up for this round.'}]};
    const roundsPreview={...preview,summary:{...preview.summary,duty_mix_refinement:rounds}};
    await context.close();
    const roundsContext=await browser.newContext({viewport:{width,height:900}});
    const roundsPage=await roundsContext.newPage();roundsPage.on('pageerror',e=>errors.push(e.message));
    await roundsPage.route('**/__mix',r=>r.fulfill({contentType:'text/html',body:'<html lang="en"><head><title>Mix review</title><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/src/styles.css"><link rel="stylesheet" href="/src/premium-theme.css"></head><body><main><h1>Mix review</h1></main></body></html>'}));
    await roundsPage.route('**/api/**',r=>{const p=new URL(r.request().url()).pathname;let body=[];if(p.endsWith('/status'))body={enabled:true,levels:[],batches:[]};if(p.endsWith('/preview-jobs'))body={id:'mock2',status:'completed',preview:roundsPreview};return r.fulfill({contentType:'application/json',body:JSON.stringify(body)});});
    await roundsPage.goto(base+'/__mix');
    await roundsPage.evaluate(async()=>{const m=await import('/src/balance-duties.ts');await m.openBalanceDuties('2026-11',()=>{});});
    const roundsSection=roundsPage.locator('[data-duty-mix-refinement]');await roundsSection.waitFor();
    const roundsText=await roundsSection.innerText();
    assert.match(roundsText,/Duty-type rounds/);assert.match(roundsText,/Unreceived eligible person\/type pairs: 3/);assert.match(roundsText,/Personal totals may change/);assert.match(roundsText,/Exceptions to the rounds rule: 2 → 1/);assert.match(roundsText,/aggregate supply constraint/);
    for(const summary of await roundsSection.locator('summary').all())await summary.click();
    assert.equal(await roundsSection.locator('[data-round-exception]').count(),1);assert.match(await roundsSection.innerText(),/blocked by rest with fixed duties/);assert.match(await roundsSection.innerText(),/Duty distribution among eligible people/);
    assert.match(await roundsSection.locator('tbody').last().innerText(),/Exception: MAIN: 2 held/);
    assert.match(await roundsSection.innerText(),/16 → 8 \(limit 16\)/);
    assert.equal(await roundsPage.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    const roundsAxe=await new AxeBuilder({page:roundsPage}).include('[data-duty-mix-refinement]').analyze();assert.deepEqual(roundsAxe.violations.filter(v=>['serious','critical'].includes(v.impact)).map(v=>v.id),[]);
    assert.deepEqual(errors,[]);results.push({engine,width,search:true,escapedNames:true,reviewGate:true,noPageOverflow:true,axeSerious:0,roundsRule:true});await roundsContext.close();
  }} finally {await browser.close();}
}
await writeFile('../docs/allocation-progress/duty-mix-browser.json',JSON.stringify(results,null,2));console.log(JSON.stringify({passed:results.length}));
