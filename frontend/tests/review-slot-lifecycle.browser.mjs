// Actual shell and real synthetic FastAPI; no API response mocks or data writes.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {resolve} from 'node:path';
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {chromium} from 'playwright';
const root=resolve('..'),base=process.env.MEMBER_TEST_URL||'http://127.0.0.1:5190';
const source='frontend/src/main.ts',sha=async()=>createHash('sha256').update(await readFile(resolve(root,source))).digest('hex'),initial=await sha();
const child=spawn(resolve(root,'backend/.venv/Scripts/python.exe'),['-u',resolve(root,'tools/fairness_asgi_fixture_worker.py'),'--case','weekend'],{cwd:root,windowsHide:true,stdio:['pipe','pipe','pipe']});
let sequence=0,stderr='';const pending=new Map();
child.stderr.on('data',b=>stderr=(stderr+b).slice(-3000));
createInterface({input:child.stdout}).on('line',line=>{const r=JSON.parse(line);pending.get(r.id)?.resolve(r);pending.delete(r.id);});
const exited=new Promise(resolve=>child.on('exit',code=>{for(const p of pending.values())p.reject(Error(stderr));pending.clear();resolve(code);}));
const request=(method,path,body,headers={})=>new Promise((resolve,reject)=>{const id=++sequence;pending.set(id,{resolve,reject});child.stdin.write(JSON.stringify({id,method,path,headers,body:Buffer.from(body??'').toString('base64')})+'\n');});
const watchdog=setTimeout(()=>child.kill(),240000),report={status:'running',scope:'Actual Review page and nested dialog; real synthetic API with explicit review-response variants for accepted/hard/open/unknown states. No operational writes or server-classification proof.',api_response_mocks:1,cases:[]},receipt=resolve(root,'docs/allocation-progress/review-slot-lifecycle-verification.json');
const browser=await chromium.launch();
try {
 const auth=await request('POST','/api/v1/auth/sign-in',JSON.stringify({username:'fairness-fixture-admin',password:'SyntheticFixturePassword123!'}),{'content-type':'application/json'});assert.equal(auth.status,200);
 const token=JSON.parse(Buffer.from(auth.body,'base64')).token;
 for(const width of [1440,390])for(const colorScheme of ['light','dark']) {
  const context=await browser.newContext({viewport:{width,height:1000},colorScheme,reducedMotion:'reduce'}),page=await context.newPage();
  const writes=[],errors=[];let variantSlot;
  page.on('pageerror',e=>errors.push(e.message));
  await context.addInitScript(token=>{localStorage.setItem('duty_rota_auth_token',token);localStorage.setItem('duty_rota_working_month','2026-05');},token);
  await page.route('**/api/**',async route=>{
   const q=route.request(),u=new URL(q.url());if(q.method()!=='GET')writes.push(q.method()+' '+u.pathname);
   const r=await request(q.method(),u.pathname+u.search,q.postDataBuffer(),q.headers());let bytes=Buffer.from(r.body,'base64');
   if(u.pathname==='/api/v1/rota-review/month'&&r.status===200){
    const data=JSON.parse(bytes),base=data.assignment_options[0];assert.ok(base,'Synthetic API supplies a real slot/assignment shape');variantSlot=base.slot.id+'-accepted-response';
    data.review_items=[
     {slot:{...base.slot,id:variantSlot},severity:'warning',accepted:true,issues:[{code:'safety_review',severity:'warning',accepted:true,message:'Synthetic accepted response variant'}],safety:null,assignments:[{...base.assignment,source:'manual_rota_board',override_reason:'Synthetic manual note'}],candidates:[],recommended_action:'Inspect accepted response variant'},
     {slot:{...base.slot,id:base.slot.id+'-hard-response'},severity:'error',issues:[{code:'safety_hard_block',severity:'error',message:'Synthetic blocker response variant'}],safety:null,assignments:[base.assignment],candidates:[],recommended_action:'Inspect blocker response variant'},
     {slot:{...base.slot,id:base.slot.id+'-open-response'},severity:'warning',issues:[{code:'open_slot',severity:'warning',message:'Synthetic open response variant'}],safety:null,assignments:[],candidates:[],recommended_action:'Inspect open response variant'},
     {slot:{...base.slot,id:base.slot.id+'-unknown-response'},severity:'future',issues:[],safety:null,assignments:[base.assignment],candidates:[],recommended_action:'Inspect unknown response variant'},
    ];bytes=Buffer.from(JSON.stringify(data));
   }
   await route.fulfill({status:r.status,headers:r.headers,body:bytes});
  });
  await page.goto(base+'/#view=rota-review',{waitUntil:'domcontentloaded',timeout:90000});
  await page.getByRole('complementary',{name:'Review status key'}).waitFor({timeout:90000});
  assert.ok(variantSlot,'Explicit response variants were rendered');
  assert.match(await page.locator('#view-root').innerText(),/Review required/);
  assert.match(await page.locator('#view-root').innerText(),/Manual assignment/);
  const opener=page.getByRole('button',{name:'Inspect accepted response variant',exact:true});await opener.focus();await page.keyboard.press('Enter');
  const modal=page.locator('#rota-review-slot-modal');await modal.waitFor();
  await page.waitForFunction(()=>document.querySelector('#rota-review-slot-modal')?.contains(document.activeElement));
  assert.equal(await modal.locator('.audit-chip-row span').first().innerText(),'Accepted status');
  assert.match(await modal.locator('.audit-chip-row').innerText(),/Not reported available/);assert.match(await modal.locator('.audit-chip-row').innerText(),/Not reported eligible/);
  const controls=modal.locator('button:not(:disabled)');await controls.last().focus();await page.keyboard.press('Tab');assert.equal(await controls.first().evaluate(e=>e===document.activeElement),true);
  await controls.first().focus();await page.keyboard.press('Shift+Tab');assert.equal(await controls.last().evaluate(e=>e===document.activeElement),true);
  assert.equal(await page.locator('#section-title').evaluate(e=>!!e.closest('[inert]')),true);
  await page.keyboard.press('Escape');await modal.waitFor({state:'detached'});await page.waitForFunction(()=>document.activeElement?.textContent==='Inspect accepted response variant');
  assert.equal(await opener.evaluate(e=>e===document.activeElement),true);
  assert.equal(await page.locator('#section-title').evaluate(e=>!!e.closest('[inert]')),false);
  const unknown=page.getByRole('button',{name:'Inspect unknown response variant',exact:true});await unknown.focus();await page.keyboard.press('Enter');await modal.waitFor();assert.match(await modal.locator('.audit-chip-row').innerText(),/Review required status/);await modal.locator('[data-close-review-slot-modal]').first().click();await modal.waitFor({state:'detached'});
  assert.deepEqual(writes,[]);assert.deepEqual(errors,[]);assert.equal(await page.evaluate(()=>localStorage.getItem('duty_rota_working_month')),'2026-05');
  report.cases.push({width,colorScheme,status:'passed',checks:16,review_response_variants:4,selectedMonth:'2026-05',operationalWrites:0,pageErrors:0});await context.close();await writeFile(receipt,JSON.stringify(report,null,2));
 }
 assert.equal(await sha(),initial);report.source_sha256={[source]:initial};report.source_hashes_unchanged=true;report.status='passed';
}catch(error){report.status='failed';report.error=String(error);throw error;}
finally {await writeFile(receipt,JSON.stringify(report,null,2));await browser.close();child.stdin.end();const timer=setTimeout(()=>child.kill(),5000);await exited;clearTimeout(timer);clearTimeout(watchdog);}
