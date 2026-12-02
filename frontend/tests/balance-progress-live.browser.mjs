/** Authorized review-only production preview. Never Apply or publish. */
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {readFile,writeFile} from 'node:fs/promises';
const origin='https://rotaanaesthesiacmc-production-a630.up.railway.app';
const report={at:new Date().toISOString(),status:'running',apply_performed:false,snapshots:[]};
const output='../docs/allocation-progress/balance-progress-live.json';
const browser=await chromium.launch();
try {
  const credentials={};
  for(const line of(await readFile('../cred/Login.txt','utf8')).replace(/^\uFEFF/,'').split(/\r?\n/)) {
    const i=line.indexOf(':'); if(i>0)credentials[line.slice(0,i).trim().toLowerCase()]=line.slice(i+1).trim();
  }
  const auth=await browser.newContext();
  const response=await auth.request.post(origin+'/api/v1/auth/sign-in',{data:{username:credentials.username,password:credentials.password}});
  assert.equal(response.status(),200);
  const token=(await response.json()).token, headers={Authorization:'Bearer '+token};
  const call=async(path,data)=>{
    const response=await auth.request[data?'post':'get'](origin+'/api/v1/balance-duties/'+path,{headers,...(data?{data}:{})});
    assert.equal(response.status(),200,`HTTP ${response.status()} at ${path}`);return response.json();
  };
  let job=await call('preview-jobs',{month:'2026-11'});
  if(job.status==='completed') {
    // This is the earlier Codex verification preview documented in the release receipt.
    assert.ok(['36218622-ab28-497a-9dd4-9ff0f7435de9','e0799325-e358-41a1-b287-9ab19aeb23ed','e9747d48-ed53-48c9-b9ac-7abbcd4cc810'].includes(job.id),'Preserve any unfamiliar reviewed preview');
    await call(`preview-jobs/${job.id}/cancel`,{});
    job=await call('preview-jobs',{month:'2026-11'});
  }
  assert.ok(['queued','running'].includes(job.status),'A fresh active preview is required to verify progress');
  report.job_id=job.id;
  const context=await browser.newContext({viewport:{width:1440,height:1000},serviceWorkers:'block'});
  await context.addInitScript(token=>{localStorage.setItem('duty_rota_auth_token',token);localStorage.setItem('duty_rota_working_month','2026-11');},token);
  const page=await context.newPage(), errors=[];page.on('pageerror',e=>errors.push(e.message));
  // Only the reviewed-preview creation/resume endpoints may write. Never allocation Apply.
  await context.route('**/api/**',route=>{
    const request=route.request(),path=new URL(request.url()).pathname;
    if(request.method()==='GET'|| /\/balance-duties\/preview-jobs(?:\/[^/]+\/resume)?$/.test(path))return route.continue();
    return route.abort();
  });
  await page.goto(origin+'/#view=rota-template',{waitUntil:'domcontentloaded'});
  const optional=page.locator('details.assignment-tools');await optional.waitFor({timeout:180000});
  if(!await optional.evaluate(el=>el.open))await optional.locator('summary').click();
  const button=page.locator('[data-balance-duties]');await button.waitFor({timeout:180000});await button.click();
  await page.locator('[data-balance-progress]').waitFor({timeout:60000});
  await page.waitForFunction(()=>document.querySelector('[data-balance-progress] [aria-current="step"]'),null,{timeout:25000});
  report.live_dialog_worker_stage_received=true;
  let initialElapsed=await page.locator('[data-progress-elapsed]').innerText();
  const deadline=Date.now()+15*60*1000;
  while(['queued','running'].includes(job.status)&&Date.now()<deadline) {
    await new Promise(resolve=>setTimeout(resolve,3000));
    job=await call(`preview-jobs/${job.id}`);
    const p=job.progress;
    assert.ok(p && Number.isFinite(p.elapsed_seconds));
    report.snapshots.push({status:job.status,stage:p.stage,elapsed:p.elapsed_seconds,stage_elapsed:p.stage_elapsed_seconds,heartbeat_age:p.heartbeat_age_seconds,updated_at:p.updated_at,estimated_remaining:!!p.remaining});
    await writeFile(output,JSON.stringify(report,null,2));
    if(report.snapshots.length===3) {
      assert.notEqual(await page.locator('[data-progress-elapsed]').innerText(),initialElapsed);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
      report.live_dialog_elapsed_advanced=true;
      assert.ok(await page.locator('[data-balance-progress] [aria-current="step"]').count());
      await page.screenshot({path:'../Debug/balance-progress-live-private.png'});
    }
  }
  assert.equal(job.status,'completed',job.error||'Preview deadline exceeded');
  assert.ok(report.snapshots.length>=3);
  assert.ok(new Set(report.snapshots.map(s=>s.updated_at)).size>=2);
  assert.ok(new Set(report.snapshots.map(s=>s.stage)).size>=2);
  await page.locator('[data-balance-progress]').waitFor({state:'detached',timeout:30000});
  assert.deepEqual(errors,[]);
  report.status='passed';report.observed_stages=[...new Set(report.snapshots.map(s=>s.stage))];report.javascript_errors=errors.length;
  report.proposed_rows=job.preview.moves.length;
  await context.close();await auth.close();
} catch(error) {report.status='failed'; report.error=error.name+': '+error.message;process.exitCode=1;}
finally {await browser.close();await writeFile(output,JSON.stringify(report,null,2));console.log(JSON.stringify({status:report.status,snapshots:report.snapshots.length,error:report.error}));}
