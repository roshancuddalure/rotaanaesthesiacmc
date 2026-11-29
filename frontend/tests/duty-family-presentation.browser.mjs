// Actual presentation modules and stylesheet, isolated fixture; no clinical writes or API.
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {chromium,firefox,webkit} from 'playwright';
import AxeBuilder from '@axe-core/playwright';
import ts from 'typescript';
const base=process.env.MEMBER_TEST_URL||'http://127.0.0.1:5190';
const receipt=process.env.DUTY_FAMILY_RECEIPT||'../docs/frontend-upgrade/sixth60-duty-family-verification.json';
const engines=(process.env.DUTY_FAMILY_ENGINES||'chromium,firefox,webkit').split(',');
const files=['ui.ts','duty-family-presentation.ts','duty-family-presentation.css'];
const hashes=async()=>Object.fromEntries(await Promise.all(files.map(async file=>[file,createHash('sha256').update(await readFile(new URL('../src/'+file,import.meta.url))).digest('hex')])));
const report={scope:'Actual label/family modules in isolated component fixture, not a whole-app workflow certificate',cases:[],errors:[],apiRequests:[],sourceBefore:await hashes()};
// Serve the real files through browser routes; no Vite startup or external server is required.
const assets=new Map();
for(const file of ['ui.ts','duty-family-presentation.ts']){
 const source=await readFile(new URL('../src/'+file,import.meta.url),'utf8');
 assets.set('/src/'+file,{contentType:'text/javascript',body:ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText.replaceAll('"./ui"','"/src/ui.ts"')});
}
for(const file of ['styles.css','duty-family-presentation.css'])assets.set('/src/'+file,{contentType:'text/css',body:await readFile(new URL('../src/'+file,import.meta.url),'utf8')});
try{
 for(const [engine,type]of Object.entries({chromium,firefox,webkit})){
  if(!engines.includes(engine))continue;
  console.log('Starting '+engine);
  const browser=await type.launch();
  try{for(const width of [390,1440])for(const colorScheme of ['light','dark']){
   const context=await browser.newContext({viewport:{width,height:950},colorScheme});const page=await context.newPage();
   page.on('pageerror',e=>report.errors.push(e.message));
   page.on('request',r=>{if(new URL(r.url()).pathname.startsWith('/api/'))report.apiRequests.push(r.url());});
   await page.route('**/src/**',route=>{
    const asset=assets.get(new URL(route.request().url()).pathname);
    return asset?route.fulfill(asset):route.abort();
   });
   await page.route('**/__duty-families',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><html lang="en"><head><title>Duty family presentation</title><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/src/styles.css"><link rel="stylesheet" href="/src/duty-family-presentation.css"></head><body><main style="padding:16px;max-width:100%"><h1>Duty family presentation</h1><div id="fixture"></div></main></body></html>'}));
   await page.goto(base+'/__duty-families',{waitUntil:'domcontentloaded',timeout:60000});
   await page.evaluate(async()=>{
    const f=await import('/src/duty-family-presentation.ts'),u=await import('/src/ui.ts');
    document.querySelector('#fixture').innerHTML=f.dutyFamilyKey()+'<h2>Duty labels retain family identity</h2><div data-labels>'+['MAIN_1ST_24HR','MAIN_SHIFT','RC_PAC_SR','CHAD','RUHSA','FUTURE_<script>'].map(c=>'<p>'+f.dutyFamilyLabel(c)+'</p>').join('')+'</div><h2>Call levels</h2><ul>'+['1ST_CALL','CO_4TH_CALL','5TH_CALL','FUTURE_<level>'].map(c=>'<li>'+u.esc(u.callLevelDisplayLabel(c))+'</li>').join('')+'</ul><p class="status-pill error" data-safety>Hard Blocked</p>';
   });
   await page.locator('.duty-family-key').waitFor();
   assert.equal(await page.locator('.duty-family-key li').count(),14);
   assert.match(await page.locator('.duty-family-key').innerText(),/do not indicate eligibility, assignment or safety/);
   assert.equal(await page.locator('[data-labels] [data-duty-family="shift"]').innerText(),'MAIN_SHIFT');
   assert.equal(await page.locator('[data-labels] [data-duty-family="pac"]').innerText(),'RC_PAC_SR');
   assert.equal(await page.locator('[data-labels] [data-duty-family="unknown"]').innerText(),'FUTURE_<script>');
   assert.equal(await page.locator('script').count(),0);
   assert.match(await page.locator('main').innerText(),/Co 4th Call/);
   const accents=await page.locator('.duty-family-key .duty-family-label').evaluateAll(es=>es.map(e=>getComputedStyle(e,'::before').backgroundColor));
   assert.equal(new Set(accents).size,14);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
   assert.equal(await page.locator('[data-safety]').innerText(),'Hard Blocked');
   const violations=(await new AxeBuilder({page}).analyze()).violations.map(v=>({id:v.id,impact:v.impact}));assert.deepEqual(violations,[]);
   report.cases.push({engine,width,colorScheme,status:'passed',labelledFamilies:14,uniqueAccents:14,unknownEscaped:true,noOverflow:true,axeViolations:0});
   await writeFile(receipt,JSON.stringify({...report,status:'running'},null,2));
   console.log('Passed '+engine+' '+width+' '+colorScheme);
   await context.close();
  }}finally{await browser.close();}
 }
 assert.deepEqual(report.errors,[]);assert.deepEqual(report.apiRequests,[]);report.sourceAfter=await hashes();assert.deepEqual(report.sourceBefore,report.sourceAfter);report.status='passed';
}catch(e){report.status='failed';report.error=String(e);throw e;}
finally{await writeFile(receipt,JSON.stringify(report,null,2));}
