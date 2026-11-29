// Actual built UI and real ASGI/API/SQLite; no API response mocks or listening ports.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {resolve} from 'node:path';
import {writeFile} from 'node:fs/promises';
import {chromium} from 'playwright';
import AxeBuilder from '@axe-core/playwright';
const root=resolve('..'),origin='http://127.0.0.1:5219';
const artifact=process.env.MEMBER_UI_ARTIFACT||'revision20-member-finalisation';
const report={status:'running',http_transport:'real ASGI through stdio',response_mocks:0,listener_ports:0,cases:[]};
const browser=await chromium.launch({headless:true});
try {
 for(const scenario of (process.env.MEMBER_UI_CASES||'members,members_gpu,members_extra,members_coverage,members_coverage_gpu').split(',')) {
  const coverage=scenario.startsWith('members_coverage'),gpu=scenario.endsWith('_gpu');
  const child=spawn(resolve(root,'backend/.venv/Scripts/python.exe'),['-u',resolve(root,'tools/fairness_asgi_fixture_worker.py'),'--case',scenario,...(process.env.MEMBER_UI_CANDIDATE==='1'?['--release-candidate']:[])],{cwd:root,windowsHide:true,stdio:['pipe','pipe','pipe']});
  let sequence=0,stderr='';const pending=new Map();
  child.stderr.on('data',b=>stderr=(stderr+b.toString()).slice(-8000));
  createInterface({input:child.stdout}).on('line',line=>{try{const r=JSON.parse(line);pending.get(r.id)?.resolve(r);pending.delete(r.id);}catch(e){for(const p of pending.values())p.reject(e);pending.clear();}});
  const exited=new Promise(resolve=>child.once('exit',code=>{for(const p of pending.values())p.reject(new Error(`Worker exited ${code}: ${stderr}`));pending.clear();resolve(code);}));
  const request=(method,path,data,headers={})=>new Promise((resolve,reject)=>{const id=++sequence;pending.set(id,{resolve,reject});const body=data===undefined?'':Buffer.isBuffer(data)?data:Buffer.from(JSON.stringify(data));child.stdin.write(JSON.stringify({id,method,path,headers:{...(data===undefined?{}:{'content-type':'application/json'}),...headers},body:Buffer.from(body).toString('base64')})+'\n');});
  const json=async(method,path,data,headers)=>{const r=await request(method,path,data,headers);assert.equal(r.status,200,Buffer.from(r.body,'base64').toString());return JSON.parse(Buffer.from(r.body,'base64').toString());};
  const context=await browser.newContext({viewport:{width:1280,height:1000}}),page=await context.newPage();page.setDefaultTimeout(60000);
  const result={scenario,status:'running',checks:[]};report.cases.push(result);const check=(v,label)=>{assert.ok(v,label);result.checks.push(label);};
  const trace=[],errors=[];page.on('pageerror',e=>errors.push(e.message));
  const timer=setTimeout(()=>child.kill(),300000);
  try {
   await page.route('**/*',async route=>{const u=new URL(route.request().url());if(u.origin!==origin){await route.abort();return;}const r=await request(route.request().method(),u.pathname+u.search,route.request().postDataBuffer()??undefined,route.request().headers());if(u.pathname.startsWith('/api/'))trace.push({method:route.request().method(),path:u.pathname,status:r.status});await route.fulfill({status:r.status,headers:r.headers,body:Buffer.from(r.body,'base64')});});
   const initial=await json('GET','/api/member-fixture/health');check(initial.database==='in_memory_only','disposable local database');
   const auth=await json('POST','/api/v1/auth/sign-in',{username:'member-fixture-admin',password:'SyntheticFixturePassword123!'});
   if(gpu){
    const headers={Authorization:`Bearer ${auth.token}`};
    let job=await json('POST','/api/v1/rota-compute/jobs',{month:'2026-05',engine:'local_gpu'},headers),frames=0;
    for(let step=0;step<50&&['queued','running'].includes(job.status);step++){
     let extra={};if(job.frame){const scores=job.frame.rows.map(row=>row.reduce((a,b)=>a+b,0));let selection=0;for(let i=1;i<scores.length;i++)if(scores[i]<scores[selection]||(scores[i]===scores[selection]&&job.frame.ties[i]<job.frame.ties[selection]))selection=i;extra={selection,token:job.frame.token};frames++;}
     job=await json('POST',`/api/v1/rota-compute/jobs/${job.id}/step`,{revision:job.revision,...extra},headers);
    }
    check(job.status==='completed'&&frames>0&&job.metrics.gpu_frames_verified===frames,'GPU API numeric frames independently scored on CPU and verified by real server (hardware speed not claimed)');
    check(job.fairness_refinement.after[0].gap===(coverage?0:1),'GPU-assisted API final proposal meets expected count gap');
    if(coverage)check(job.proposed===2&&job.unresolved===0&&job.fairness_refinement.coverage_refinement.added===1,'GPU API repairs actual greedy coverage trap');
   }
   await page.addInitScript(token=>{localStorage.setItem('duty_rota_auth_token',token);localStorage.setItem('duty_rota_working_month','2026-05');},auth.token);
   await page.goto(origin+'/#view=rota-template');
   if(scenario!=='members_extra'){
    await page.getByRole('button',{name:'Autoassign members',exact:true}).click();await page.locator('[data-quick]').click();if(!gpu)await page.locator('[data-generate]').click();
    await page.locator('[data-proposal-fairness]').waitFor();
    check(/Selected count target met/.test(await page.locator('[data-proposal-fairness]').innerText()),'actual proposal reports target met');
    check(await page.locator('[data-proposal-fairness] tbody').innerText().then(s=>(coverage?/1\s+1\s+0/:/6\s+7\s+1/).test(s)),'proposal shows expected minimum maximum and gap');
    check((await json('GET','/api/member-fixture/health')).assignment_count===0,'preview performs no assignment writes');
    check(await page.locator('[data-apply]').isDisabled(),'review required before Apply');
   }else{
    check(initial.assignment_count===12,'twelve preserved assignments initially');
    await page.locator('.assignment-tools > summary').click();await page.locator('[data-fill-all]').click();await page.locator('[data-extra-fairness]').waitFor();
    check(/raw gap 11/.test(await page.locator('[data-extra-fairness]').innerText()),'extra preview clearly discloses 12-versus1 gap');
    check((await json('GET','/api/member-fixture/health')).assignment_count===12,'extra preview preserves saved assignments');
    check(await page.locator('[data-extra-apply]').isDisabled(),'extra review required before Apply');
   }
   for(const width of [1280,390]){await page.setViewportSize({width,height:1000});for(const colorScheme of ['light','dark']){await page.emulateMedia({colorScheme});const scan=await new AxeBuilder({page}).include('dialog[open]').analyze();check(!scan.violations.some(v=>['critical','serious'].includes(v.impact)),`no serious/critical accessibility defects ${width}/${colorScheme}`);check(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth&&[...document.querySelectorAll('dialog[open] .mw-content')].every(e=>e.scrollWidth<=e.clientWidth+1)),`no sideways overflow ${width}/${colorScheme}`);await page.screenshot({path:`../docs/allocation-progress/${artifact}-${scenario}-${width}-${colorScheme}.png`,fullPage:true});}}
   await page.setViewportSize({width:1280,height:1000});await page.emulateMedia({colorScheme:'light'});
   if(scenario!=='members_extra'){
    await page.locator('[data-review-confirm]').check();await page.locator('[data-apply]').click();await page.locator('[data-job-state]').filter({hasText:'Applied to draft'}).waitFor();
    const applied=await json('GET','/api/member-fixture/health');check(JSON.stringify(applied.loads)===(coverage?'[1,1]':'[6,7]')&&applied.assignment_count===(coverage?2:13),'actual Apply saves complete schedule with expected equal counts');check(applied.clinical.ok,'independent actual-holder clinical checks pass');if(!coverage)check(!applied.units_restored,'approved cross-unit proposal applied');
    await page.locator('[data-reversal-review]').locator('summary').click();await page.locator('[data-reversal-confirm]').check();await page.locator('[data-revert]').click();await page.locator('[data-job-state]').filter({hasText:'Reversed'}).waitFor();const restored=await json('GET','/api/member-fixture/health');check(restored.assignment_count===0&&restored.units_restored,'generation Undo restores exact assignments and slot units');
   }else{
    await page.locator('[data-extra-reviewed]').check();await page.locator('[data-extra-apply]').click();await page.locator('[data-review-final-balance]').waitFor();
    const applied=await json('GET','/api/member-fixture/health');check(applied.assignment_count===13&&applied.clinical.ok,'extra Apply covers13 with independent clinical safety');
    await page.locator('[data-review-final-balance]').click();await page.locator('[data-balance-reviewed]').waitFor();check(await page.locator('[data-balance-apply]').isDisabled(),'extra handoff opens reviewed Balance proposal without applying');check((await json('GET','/api/member-fixture/health')).assignment_count===13,'Balance handoff preserves actual assignments');
   }
   check(errors.length===0,'no browser runtime errors');result.status='passed';console.log(JSON.stringify({scenario,status:result.status,checks:result.checks.length}));
  }catch(e){result.status='failed';result.error=String(e.message);result.trace=trace;result.page_errors=errors;await writeFile(`../docs/allocation-progress/${artifact}-${scenario}-failure.html`,await page.content());await page.screenshot({path:`../docs/allocation-progress/${artifact}-${scenario}-failure.png`,fullPage:true});throw e;}
  finally{clearTimeout(timer);await context.close();child.stdin.end();const t=setTimeout(()=>child.kill(),5000);await exited;clearTimeout(t);}
 }
 report.status='passed';
}catch(e){report.status='failed';report.error=String(e.message);throw e;}
finally{await browser.close();await writeFile(`../docs/allocation-progress/${artifact}-browser.json`,JSON.stringify(report,null,2));}
console.log(JSON.stringify(report));
