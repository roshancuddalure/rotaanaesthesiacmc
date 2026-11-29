// Real presentation modules; isolated HTML fixture, no application API or production data.
import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {chromium} from 'playwright';
import AxeBuilder from '@axe-core/playwright';
const base=process.env.MEMBER_TEST_URL||'http://127.0.0.1:5190';
const report={scope:'Actual Review presentation and chart print hooks in isolated component fixture; no API calls or workflow certificate',cases:[],checks:[],errors:[]};
const browser=await chromium.launch();
try {
 for(const width of [390,1440])for(const colorScheme of ['light','dark']) {
  const context=await browser.newContext({viewport:{width,height:950},colorScheme});const page=await context.newPage();
  page.on('pageerror',e=>report.errors.push(e.message));
  await page.route('**/__review-print',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Review and chart verification</title><link rel="stylesheet" href="/src/styles.css"><link rel="stylesheet" href="/src/interface-upgrade.css"></head><body><main style="max-width:100%;padding:16px"><h1>Review and chart verification</h1><section id="fixture"></section></main></body></html>'}));
  await page.goto(base+'/__review-print');
  await page.evaluate(async()=>{
   const review=await import('/src/review-presentation.ts');
   const charts=await import('/src/analysis-charts.ts');
   charts.installDeferredAnalysisCharts(document);
   const entries=Array.from({length:41},(_,i)=>({label:`Period ${i}`,total:i,weekend:i%3}));
   document.querySelector('#fixture').innerHTML=review.reviewStatusKey()+review.unitDistribution([{unit:'Small unit',count:1},{unit:'Largest unit',count:100},{unit:'Zero unit',count:0}])+'<h2>Chart data</h2>'+charts.renderAnalysisBars(entries,'Exact print data');
   window.printEvents={before:0,after:0};addEventListener('beforeprint',()=>window.printEvents.before++);addEventListener('afterprint',()=>window.printEvents.after++);
  });
  await page.locator('.review-status-key').waitFor();
  const ratios=await page.locator('.rota-distribution-track').evaluateAll(tracks=>tracks.map(track=>track.querySelector('i').getBoundingClientRect().width/track.getBoundingClientRect().width));
  assert.ok(Math.abs(ratios[0]-.01)<.005);assert.ok(Math.abs(ratios[1]-1)<.005);assert.equal(ratios[2],0);
  assert.equal(await page.locator('.rota-distribution-track[aria-hidden="true"]').count(),3);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
  assert.match(await page.locator('.review-status-key').innerText(),/does not certify every safety check/);
  const violations=(await new AxeBuilder({page}).analyze()).violations.map(x=>({id:x.id,impact:x.impact}));assert.deepEqual(violations,[]);
  const details=page.locator('details.chart-data');assert.equal(await details.evaluate(e=>e.open),false);
  await page.evaluate(()=>dispatchEvent(new Event('beforeprint')));
  assert.equal(await details.evaluate(e=>e.open),true);assert.equal(await page.locator('.chart-data tbody tr').count(),41);
  await page.emulateMedia({media:'print'});assert.equal(await page.locator('.chart-data tbody').isVisible(),true);
  await page.evaluate(()=>dispatchEvent(new Event('afterprint')));assert.equal(await details.evaluate(e=>e.open),false);
  await page.emulateMedia({media:'screen'});
  if(width===390&&colorScheme==='light') {
   const before=await page.evaluate(()=>window.printEvents.before);
   const pdf=await page.pdf({format:'A4',printBackground:true});assert.ok(pdf.length>1000);
   assert.ok(await page.evaluate(previous=>window.printEvents.before>previous,before));
   assert.equal(await details.evaluate(e=>e.open),false,'Real PDF restores closed data disclosure');
   await writeFile('../Debug/frontend-fourth30-chart-print-synthetic.pdf',pdf);
   await details.evaluate(e=>e.open=true);await page.evaluate(()=>dispatchEvent(new Event('beforeprint')));await page.evaluate(()=>dispatchEvent(new Event('afterprint')));assert.equal(await details.evaluate(e=>e.open),true,'Already-open table remains open after printing');
  }
  report.cases.push({width,colorScheme,status:'passed',proportional_bars:true,exact_rows:41,print_table_visible:true,original_disclosure_restored:true,axe_violations:0});await context.close();
 }
 assert.deepEqual(report.errors,[]);report.status='passed';
}catch(error){report.status='failed';report.error=String(error);throw error;}
finally{await browser.close();await writeFile('../docs/allocation-progress/review-chart-print-verification.json',JSON.stringify(report,null,2));}
