import assert from 'node:assert/strict';
import {chromium, firefox, webkit} from 'playwright';
import AxeBuilder from '@axe-core/playwright';
import {writeFile} from 'node:fs/promises';

const results=[];
for(const [engine,launcher] of Object.entries({chromium,firefox,webkit})) {
  const browser=await launcher.launch({headless:true});
  try {for(const width of [390,1440]) {
    const context=await browser.newContext({viewport:{width,height:900}});
    const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
    await page.route('**/__execution',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><html lang="en"><head><title>Planning execution</title><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/src/styles.css"><link rel="stylesheet" href="/src/premium-theme.css"></head><body><main class="panel"><h1>Planning execution</h1><div id="host"></div></main></body></html>'}));
    await page.goto('http://127.0.0.1:5190/__execution');
    await page.evaluate(async()=>{
      const {planningExecutionHtml}=await import('/src/planning-execution.ts');
      const report={version:1,workload:'balance',engine:'server_cpu',gpu_used:false,browser_preference_applied:false,elapsed_ms:1250,stage_ms:{load_context:250,duty_type_balance:1000},reason:'No validated GPU acceleration <script>bad()</script>',timing_scope:'Server planning only; excludes browser, network and final Apply verification.'};
      document.querySelector('#host').innerHTML=planningExecutionHtml(report);
      if(planningExecutionHtml(undefined)!=='')throw Error('Missing timings must not be invented');
    });
    assert.match(await page.locator('summary').innerText(),/server CPU.*1.25 s/);
    await page.locator('summary').click();
    assert.equal(await page.locator('#host script').count(),0);
    assert.match(await page.locator('#host').innerText(),/excludes browser, network/);
    assert.match(await page.locator('dl').innerText(),/duty type balance/);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    const axe=await new AxeBuilder({page}).include('main').analyze();
    assert.deepEqual(axe.violations.filter(v=>['serious','critical'].includes(v.impact)).map(v=>v.id),[]);
    assert.deepEqual(errors,[]);
    results.push({engine,width,engineHonest:true,noFakeMissingTimings:true,escaped:true,scopeExplained:true,axeSerious:0});
    await context.close();
  }}finally{await browser.close();}
}
await writeFile('../Debug/planning-execution-browser.json',JSON.stringify(results,null,2));console.log(JSON.stringify({passed:results.length}));
