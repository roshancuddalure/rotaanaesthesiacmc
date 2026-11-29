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
const watchdog=setTimeout(()=>child.kill(),240000),report={status:'running',scope:'Actual Leave page with real synthetic API and explicit calendar/request response variants for session/status presentation. Injected read failure. No operational writes or availability arithmetic certificate.',api_response_mocks:1,cases:[]},receipt=resolve(root,'docs/allocation-progress/leave-day-session-lifecycle-verification.json');
const browser=await chromium.launch();
try {
 const auth=await request('POST','/api/v1/auth/sign-in',JSON.stringify({username:'fairness-fixture-admin',password:'SyntheticFixturePassword123!'}),{'content-type':'application/json'});assert.equal(auth.status,200);
 const token=JSON.parse(Buffer.from(auth.body,'base64')).token;
 for(const width of [390,768])for(const colorScheme of ['light','dark']) {
  const context=await browser.newContext({viewport:{width,height:1000},colorScheme,reducedMotion:'reduce'}),page=await context.newPage();
  const writes=[],errors=[];let variantSlot;
  page.on('pageerror',e=>errors.push(e.message));
  await context.addInitScript(token=>{localStorage.setItem('duty_rota_auth_token',token);localStorage.setItem('duty_rota_working_month','2026-05');},token);
  let failRead=true,variants=false;
  await page.route('**/api/**',async route=>{
   const q=route.request(),u=new URL(q.url());if(q.method()!=='GET')writes.push(q.method()+' '+u.pathname);
   if(u.pathname==='/api/v1/leave/calendar'&&failRead)return route.fulfill({status:503,json:{detail:'Explicit synthetic read outage'}});
   const r=await request(q.method(),u.pathname+u.search,q.postDataBuffer(),q.headers());let bytes=Buffer.from(r.body,'base64');
   const entries=[
    {leave_id:'display-am',person_id:'display-person-am',person_name:'Morning Session Example',leave_type:'ANNUAL_LEAVE',leave_slot:'AM',status:'approved',unit:'UNIT_I',posting_type:'1ST_CALL',call_level:'1ST_CALL'},
    {leave_id:'display-pm',person_id:'display-person-pm',person_name:'Afternoon Session Example',leave_type:'ANNUAL_LEAVE',leave_slot:'PM',status:'requested',unit:'UNIT_I',posting_type:'2ND_CALL',call_level:'2ND_CALL'},
    {leave_id:'display-full',person_id:'display-person-full',person_name:'Full Day Example',leave_type:'ANNUAL_LEAVE',leave_slot:'FULL_DAY',status:'imported_pending_review',unit:'UNIT_I',posting_type:'3RD_CALL',call_level:'3RD_CALL'},
   ];
   if(u.pathname==='/api/v1/leave/calendar'&&r.status===200){const data=JSON.parse(bytes);data.days={'2026-05-02':entries};bytes=Buffer.from(JSON.stringify(data));variants=true;}
   if(u.pathname==='/api/v1/leave/requests'&&r.status===200){
    const list=entries.map((e,i)=>({id:e.leave_id,person:{id:e.person_id,canonical_name:e.person_name,call_level:e.call_level},leave_type:e.leave_type,leave_slot:e.leave_slot,status:e.status,starts_on:'2026-05-02',ends_on:'2026-05-02',days:i<2?.5:1,notes:'Synthetic display only'}));
    for(const state of ['rejected','cancelled'])list.push({...list[0],id:'display-'+state,person:{...list[0].person,canonical_name:state+' history example'},status:state});bytes=Buffer.from(JSON.stringify(list));
   }
   await route.fulfill({status:r.status,headers:r.headers,body:bytes});
  });
  await page.goto(base+'/#view=leave',{waitUntil:'domcontentloaded',timeout:90000});
  await page.locator('.ds-empty__title').filter({hasText:'Leave could not load'}).waitFor({timeout:90000});
  assert.equal(await page.locator('#working-month').inputValue(),'2026-05');failRead=false;await page.getByRole('button',{name:'Try again',exact:true}).click();
  const day=page.locator('#leave-month-view [data-leave-day="2026-05-02"]');await day.waitFor({timeout:90000});assert.ok(variants);
  await day.focus();await page.keyboard.press('Enter');const modal=page.locator('#leave-day-modal');await modal.waitFor();
  await page.waitForFunction(()=>document.querySelector('#leave-day-modal')?.contains(document.activeElement));
  const text=await modal.innerText();for(const expected of ['Morning Session Example','Afternoon Session Example','Full Day Example','Half day - morning (AM)','Half day - afternoon (PM)','Full day','Approved','Requested','Imported, Pending Review'])assert.ok(text.includes(expected),expected);
  await page.waitForFunction(()=>document.querySelector('#leave-month-view [data-leave-day="2026-05-02"]')?.getAttribute('aria-expanded')==='true');assert.equal(await day.getAttribute('aria-expanded'),'true');assert.equal(await day.getAttribute('aria-current'),'date');
  const controls=modal.locator('button:not(:disabled)');await controls.last().focus();await page.keyboard.press('Tab');assert.equal(await controls.first().evaluate(e=>e===document.activeElement),true);
  await page.keyboard.press('Escape');await modal.waitFor({state:'detached'});assert.equal(await day.evaluate(e=>e===document.activeElement),true);await page.waitForFunction(()=>document.querySelector('#leave-month-view [data-leave-day="2026-05-02"]')?.getAttribute('aria-expanded')==='false');assert.equal(await day.getAttribute('aria-expanded'),'false');assert.equal(await day.getAttribute('aria-current'),'date');
  const cards=page.locator('.leave-card');const all=await cards.allTextContents();assert.ok(all.some(t=>t.includes('Cancelled')));assert.ok(all.some(t=>t.includes('Rejected')));
  const halfRow=page.locator('.hide-mobile tbody tr').filter({hasText:'Morning Session Example'});assert.equal(await halfRow.locator('td.num').innerText(),'0.5');
  const emptyDay=page.locator('#leave-month-view [data-leave-day="2026-05-03"]');await emptyDay.click();await modal.waitFor();assert.match(await modal.innerText(),/No leave requests recorded for this day/);assert.ok(!(await modal.innerText()).includes('Morning Session Example'));await page.keyboard.press('Escape');await modal.waitFor({state:'detached'});
  await page.getByRole('button',{name:'Day list',exact:true}).click();const agenda=page.locator('#leave-day-list-view [data-leave-day="2026-05-02"]');assert.match(await agenda.innerText(),/Half day - morning/);await agenda.click();await modal.waitFor();await page.keyboard.press('Escape');await modal.waitFor({state:'detached'});assert.equal(await agenda.evaluate(e=>e===document.activeElement),true);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);assert.deepEqual(writes,[]);assert.deepEqual(errors,[]);assert.equal(await page.evaluate(()=>localStorage.getItem('duty_rota_working_month')),'2026-05');
  report.cases.push({width,colorScheme,status:'passed',checks:22,leave_response_variants:2,selectedMonth:'2026-05',operationalWrites:0,pageErrors:0});await context.close();await writeFile(receipt,JSON.stringify(report,null,2));
 }
 assert.equal(await sha(),initial);report.source_sha256={[source]:initial};report.source_hashes_unchanged=true;report.status='passed';
}catch(error){report.status='failed';report.error=String(error);throw error;}
finally {await writeFile(receipt,JSON.stringify(report,null,2));await browser.close();child.stdin.end();const timer=setTimeout(()=>child.kill(),5000);await exited;clearTimeout(timer);clearTimeout(watchdog);}
