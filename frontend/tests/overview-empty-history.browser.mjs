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
const watchdog=setTimeout(()=>child.kill(),240000),report={status:'running',scope:'Actual Overview shell with real synthetic FastAPI and empty historical analysis. No API response mocks. Emulated Chromium viewports, not physical devices.',api_response_mocks:0,cases:[]},receipt=resolve(root,'docs/allocation-progress/overview-empty-history-verification.json');
const browser=await chromium.launch();
try {
 const auth=await request('POST','/api/v1/auth/sign-in',JSON.stringify({username:'fairness-fixture-admin',password:'SyntheticFixturePassword123!'}),{'content-type':'application/json'});assert.equal(auth.status,200);
 const token=JSON.parse(Buffer.from(auth.body,'base64')).token;
 for(const width of [1440,390])for(const colorScheme of ['light','dark']) {
  const context=await browser.newContext({viewport:{width,height:1000},colorScheme,reducedMotion:'reduce'}),page=await context.newPage();
  const writes=[],errors=[];let actualMonths;
  page.on('pageerror',e=>errors.push(e.message));
  await context.addInitScript(token=>{localStorage.setItem('duty_rota_auth_token',token);localStorage.setItem('duty_rota_working_month','2026-05');},token);
  await page.route('**/api/**',async route=>{const q=route.request(),u=new URL(q.url());if(q.method()!=='GET')writes.push(q.method()+' '+u.pathname);const r=await request(q.method(),u.pathname+u.search,q.postDataBuffer(),q.headers());if(u.pathname==='/api/v1/analysis/dashboard')actualMonths=JSON.parse(Buffer.from(r.body,'base64')).months;await route.fulfill({status:r.status,headers:r.headers,body:Buffer.from(r.body,'base64')});});
  await page.goto(base+'/#view=overview',{waitUntil:'domcontentloaded',timeout:90000});const hero=page.locator('#view-root .board-hero');await hero.waitFor({timeout:90000});
  assert.deepEqual(actualMonths,[],'Real fixture must return empty historical data');
  assert.match(await hero.innerText(),/No analysed months available/);
  assert.match(await hero.innerText(),/No historical duty analysis is available/);
  assert.match(await hero.innerText(),/zero values below do not confirm that the selected month has no scheduled duties/);
  assert.match(await page.locator('.overview-month').innerText(),/May 2026/);
  assert.equal(await page.evaluate(()=>localStorage.getItem('duty_rota_working_month')),'2026-05');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
  assert.ok(await page.locator('[data-view-shortcut="rota-review"]').count()>0,'Review destination remains available from Overview');
  assert.deepEqual(writes,[]);assert.deepEqual(errors,[]);
  report.cases.push({width,colorScheme,status:'passed',checks:10,historicalMonths:0,selectedMonth:'2026-05',operationalWrites:0,pageErrors:0});await context.close();await writeFile(receipt,JSON.stringify(report,null,2));
 }
 assert.equal(await sha(),initial);report.source_sha256={[source]:initial};report.source_hashes_unchanged=true;report.status='passed';
}catch(error){report.status='failed';report.error=String(error);throw error;}
finally {await writeFile(receipt,JSON.stringify(report,null,2));await browser.close();child.stdin.end();const timer=setTimeout(()=>child.kill(),5000);await exited;clearTimeout(timer);clearTimeout(watchdog);}
