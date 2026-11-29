// Explicit analysis-failure injection; other endpoints use real synthetic FastAPI.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {resolve} from 'node:path';
import {writeFile} from 'node:fs/promises';
import {chromium} from 'playwright';
const root=resolve('..'),base=process.env.MEMBER_TEST_URL||'http://127.0.0.1:5190';
const child=spawn(resolve(root,'backend/.venv/Scripts/python.exe'),['-u',resolve(root,'tools/fairness_asgi_fixture_worker.py'),'--case','weekend'],{cwd:root,windowsHide:true,stdio:['pipe','pipe','pipe']});
let sequence=0;const pending=new Map();let stderr='';
child.stderr.on('data',b=>stderr=(stderr+b).slice(-3000));
createInterface({input:child.stdout}).on('line',line=>{const response=JSON.parse(line);pending.get(response.id)?.resolve(response);pending.delete(response.id);});
const exited=new Promise(resolve=>child.on('exit',code=>{for(const p of pending.values())p.reject(Error(stderr));pending.clear();resolve(code);}));
const request=(method,path,body,headers={})=>new Promise((resolve,reject)=>{const id=++sequence;pending.set(id,{resolve,reject});child.stdin.write(JSON.stringify({id,method,path,headers,body:Buffer.from(body??'').toString('base64')})+'\n');});
const watchdog=setTimeout(()=>child.kill(),240000);
const browser=await chromium.launch();const report={scope:'Injected analysis503 recovery, other requests real synthetic API; no operational writes',cases:[]};
try {
 const auth=await request('POST','/api/v1/auth/sign-in',JSON.stringify({username:'fairness-fixture-admin',password:'SyntheticFixturePassword123!'}),{'content-type':'application/json'});assert.equal(auth.status,200);
 const token=JSON.parse(Buffer.from(auth.body,'base64')).token;
 for(const width of [1440,390]) {
  const context=await browser.newContext({viewport:{width,height:1000}});
  await context.addInitScript(token=>{localStorage.setItem('duty_rota_auth_token',token);localStorage.setItem('duty_rota_working_month','2026-05');},token);
  const page=await context.newPage();let injected=true;const writes=[];
  await page.route('**/api/**',async route=>{
   const r=route.request(),url=new URL(r.url());
   if(r.method()!=='GET')writes.push(url.pathname);
   if(injected&&url.pathname==='/api/v1/analysis/dashboard') {await route.fulfill({status:503,contentType:'application/json',body:'{"detail":"Injected analysis outage"}'});return;}
   const response=await request(r.method(),url.pathname+url.search,r.postDataBuffer(),r.headers());
   await route.fulfill({status:response.status,headers:response.headers,body:Buffer.from(response.body,'base64')});
  });
  await page.goto(base+'/#view=overview',{waitUntil:'domcontentloaded',timeout:90000});
  await page.locator('.ds-empty__title').filter({hasText:'Duty analysis could not load'}).waitFor({timeout:90000});
  assert.equal(await page.locator('.overview-month').count(),1,'Working-month context survives error');
  assert.match(await page.locator('.overview-month').innerText(),/May 2026/);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
  injected=false;
  await page.getByRole('button',{name:'Try again',exact:true}).click();
  await page.locator('#view-root .board-hero').waitFor({timeout:60000});
  assert.equal(await page.evaluate(()=>localStorage.getItem('duty_rota_working_month')),'2026-05');
  assert.deepEqual(writes,[],'Read retry cannot mutate rota');
  report.cases.push({width,checks:6,status:'passed'});await context.close();
 }
 report.status='passed';
} catch(error) {report.status='failed';report.error=String(error);throw error;}
finally {
 await writeFile(resolve(root,'docs/allocation-progress/interface-error-recovery.json'),JSON.stringify(report,null,2));
 await browser.close();child.stdin.end();const timer=setTimeout(()=>child.kill(),5000);await exited;clearTimeout(timer);clearTimeout(watchdog);
}
