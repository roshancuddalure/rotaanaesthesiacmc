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
const browser=await chromium.launch();const report={scope:'Calendar colour/status key and proposal edge states against synthetic FastAPI; no operational writes',cases:[]};
try {
 const auth=await request('POST','/api/v1/auth/sign-in',JSON.stringify({username:'fairness-fixture-admin',password:'SyntheticFixturePassword123!'}),{'content-type':'application/json'});assert.equal(auth.status,200);
 const token=JSON.parse(Buffer.from(auth.body,'base64')).token;
 for(const width of [1440,390]) for(const colorScheme of ['light','dark']) {
  const context=await browser.newContext({viewport:{width,height:1000},colorScheme});
  await context.addInitScript(token=>{localStorage.setItem('duty_rota_auth_token',token);localStorage.setItem('duty_rota_working_month','2026-05');},token);
  const page=await context.newPage();let injected=false;const writes=[];
  await page.route('**/api/**',async route=>{
   const r=route.request(),url=new URL(r.url());
   if(r.method()!=='GET')writes.push(url.pathname);
   if(injected&&url.pathname==='/api/v1/analysis/dashboard') {await route.fulfill({status:503,contentType:'application/json',body:'{"detail":"Injected analysis outage"}'});return;}
   const response=await request(r.method(),url.pathname+url.search,r.postDataBuffer(),r.headers());
   await route.fulfill({status:response.status,headers:response.headers,body:Buffer.from(response.body,'base64')});
  });
  await page.goto(base+'/#view=rota-template',{waitUntil:'domcontentloaded',timeout:90000});
  const key=page.getByRole('complementary',{name:'Rota calendar colour key'});
  await key.waitFor({timeout:90000});
  assert.equal(await key.locator('li').count(),5);
  assert.match(await key.innerText(),/Day colours show status/);
  const cards=page.locator('.rota-day-card');
  assert.ok(await cards.count()>0,'Actual synthetic generated slots render calendar days');
  for(const card of await cards.all()) {
   const label=await card.getAttribute('aria-label');
   assert.match(label,/No generated slots|Open slots; no flagged review|All slots have assignments|Needs review|Contains a hard block/);
   assert.ok((await card.locator('.rota-day-state').innerText()).length>0);
  }
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
  const edgeStates=await page.evaluate(async()=>{
   const {proposalFairnessReview}=await import('/src/proposal-fairness.ts');
   const host=document.createElement('section');host.id='fairness-edge-check';document.querySelector('#view-root').append(host);
   const row={call_level:'4TH_CALL',members:4,minimum:1,maximum:12,gap:11};
   host.innerHTML=proposalFairnessReview({allocation_mode:'equal_counts',status:'within_target',after:[row],changed:0});
   const contradictionBlocked=!host.textContent.includes('Server reports the selected count target met');
   host.innerHTML=proposalFairnessReview({allocation_mode:'unknown',status:'within_target',after:[row],changed:0});
   const unknownExplicit=host.textContent.includes('Allocation policy not reported');
   host.innerHTML=proposalFairnessReview({allocation_mode:'equal_counts',status:'within_target',after:[{...row,gap:1}],changed:0});
   const inconsistentExplicit=host.textContent.includes('measurements are missing or inconsistent');
   const noBadPlot=!host.querySelector('.fairness-range-track i');
   host.remove();return{contradictionBlocked,unknownExplicit,inconsistentExplicit,noBadPlot};
  });
  assert.deepEqual(Object.values(edgeStates),[true,true,true,true]);
  assert.deepEqual(writes,[],'Presentation must not mutate operational data');
  report.cases.push({width,colorScheme,checks:9,status:'passed',fairness_edge_states:edgeStates});await context.close();
 }
 report.status='passed';
} catch(error) {report.status='failed';report.error=String(error);throw error;}
finally {
 await writeFile(resolve(root,'docs/allocation-progress/frontend-third30-calendar-fairness.json'),JSON.stringify(report,null,2));
 await browser.close();child.stdin.end();const timer=setTimeout(()=>child.kill(),5000);await exited;clearTimeout(timer);clearTimeout(watchdog);
}
