// Operational shell against real synthetic FastAPI; isolated DOM edge cases are
// labelled separately and never substitute for the operational workflows.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {resolve} from 'node:path';
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {chromium,firefox,webkit} from 'playwright';
const root=resolve('..'),base=process.env.SHELL_TEST_URL||'http://127.0.0.1:5195';
const owned=['frontend/src/shell-accessibility.ts','frontend/tests/shell-overlay-operational.browser.mjs'];
const hashes=async()=>Object.fromEntries(await Promise.all(owned.map(async p=>[p,createHash('sha256').update(await readFile(resolve(root,p))).digest('hex')])));
const initial=await hashes();
const child=spawn(resolve(root,'backend/.venv/Scripts/python.exe'),['-u',resolve(root,'tools/fairness_asgi_fixture_worker.py'),'--case','weekend'],{cwd:root,windowsHide:true,stdio:['pipe','pipe','pipe']});
let sequence=0,stderr='';const pending=new Map();
child.stderr.on('data',b=>stderr=(stderr+b).slice(-3000));
createInterface({input:child.stdout}).on('line',line=>{const response=JSON.parse(line);pending.get(response.id)?.resolve(response);pending.delete(response.id);});
const exited=new Promise(resolve=>child.on('exit',code=>{for(const p of pending.values())p.reject(Error(stderr));pending.clear();resolve(code);}));
const request=(method,path,body,headers={})=>new Promise((resolve,reject)=>{const id=++sequence;pending.set(id,{resolve,reject});child.stdin.write(JSON.stringify({id,method,path,headers,body:Buffer.from(body??'').toString('base64')})+'\n');});
const watchdog=setTimeout(()=>child.kill(),600000),report={status:'running',scope:'Real operational shell, synthetic FastAPI RAM database, no API response mocks or operational writes; desktop engines with emulated viewports, not physical-device certification.',operational:[],isolated_dom_edges:[]};
const receipt=resolve(root,'docs/allocation-progress/shell-overlay-operational.json');
const focused=async locator=>assert.equal(await locator.evaluate(n=>n===document.activeElement),true,await locator.evaluate(n=>JSON.stringify({expected:n.id||n.tagName,active:document.activeElement?.id||document.activeElement?.tagName})));
const trap=async(page,root)=>{
 const items=root.locator('button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled)');
 const visible=[];for(let i=0;i<await items.count();i++)if(await items.nth(i).isVisible())visible.push(items.nth(i));
 await visible.at(-1).focus();await page.keyboard.press('Tab');await focused(visible[0]);
 await page.keyboard.press('Shift+Tab');await focused(visible.at(-1));
};
try {
 const auth=await request('POST','/api/v1/auth/sign-in',JSON.stringify({username:'fairness-fixture-admin',password:'SyntheticFixturePassword123!'}),{'content-type':'application/json'});assert.equal(auth.status,200);
 const token=JSON.parse(Buffer.from(auth.body,'base64')).token;
 for(const [engine,kind] of Object.entries({chromium,firefox,webkit})) {
  const browser=await kind.launch();
  try {for(const width of [390,1440]) {
   report.current={engine,width,phase:'startup'};await writeFile(receipt,JSON.stringify(report,null,2));
   const context=await browser.newContext({viewport:{width,height:1000},reducedMotion:'reduce',colorScheme:width===390?'light':'dark'}),page=await context.newPage();page.setDefaultTimeout(30000);
   const writes=[],errors=[];page.on('pageerror',e=>errors.push(e.message));
   await context.addInitScript(token=>{localStorage.setItem('duty_rota_auth_token',token);localStorage.setItem('duty_rota_working_month','2026-05');},token);
   await page.route('**/api/**',async route=>{const q=route.request(),u=new URL(q.url());if(q.method()!=='GET')writes.push(q.method()+' '+u.pathname);const r=await request(q.method(),u.pathname+u.search,q.postDataBuffer(),q.headers());await route.fulfill({status:r.status,headers:r.headers,body:Buffer.from(r.body,'base64')});});
   await page.goto(base+'/#view=overview',{waitUntil:'domcontentloaded',timeout:90000});await page.locator('#view-root .board-hero').waitFor({timeout:90000});
   report.current.phase='operational keyboard lifecycle';
   if(width===390) {
    const opener=page.locator('#sidebar-toggle'),drawer=page.locator('.sidebar');
    await opener.focus();await page.keyboard.press('Enter');await page.waitForFunction(()=>document.querySelector('.sidebar')?.getAttribute('aria-modal')==='true');
    assert.equal(await drawer.evaluate(n=>n.contains(document.activeElement)),true);assert.equal(await page.locator('.content').evaluate(n=>n.inert),true);await trap(page,drawer);
    await page.keyboard.press('Escape');await page.waitForFunction(()=>!document.querySelector('.sidebar')?.classList.contains('open'));await focused(opener);assert.equal(await page.locator('.content').evaluate(n=>n.inert),false);
    const more=page.locator('#mobile-more');await more.focus();await page.keyboard.press('Enter');const sheet=page.locator('#mobile-more-menu');await sheet.waitFor();await page.waitForFunction(()=>document.querySelector('#mobile-more-menu')?.contains(document.activeElement));await trap(page,sheet);assert.equal(await page.locator('#app').evaluate(n=>n.inert),true);
    await page.keyboard.press('Escape');await sheet.waitFor({state:'detached'});await focused(more);assert.equal(await page.locator('#app').evaluate(n=>n.inert),false);
   }
   const account=page.locator('#account-menu-button');await account.focus();await page.keyboard.press('Enter');await page.locator('#profile').focus();await page.keyboard.press('Enter');
   const profile=page.locator('#profile-modal');await profile.waitFor();await page.waitForFunction(()=>document.querySelector('#profile-modal')?.contains(document.activeElement));await trap(page,profile);
   assert.equal(await page.locator('#app').evaluate(n=>n.inert),true);await page.keyboard.press('Escape');await profile.waitFor({state:'detached'});await focused(account);assert.equal(await page.locator('#app').evaluate(n=>n.inert),false);
   assert.equal(await page.evaluate(()=>localStorage.getItem('duty_rota_working_month')),'2026-05');assert.deepEqual(writes,[]);assert.deepEqual(errors,[]);
   report.operational.push({engine,width,scheme:width===390?'light':'dark',profile:{tabWrap:true,reverseWrap:true,escapeDismiss:true,openerFocus:true,backgroundInertRestored:true},mobile:width===390?{drawer:true,moreSheet:true,tabWrap:true,reverseWrap:true,escapeDismiss:true,openerFocus:true,backgroundInertRestored:true}:null,operationalWrites:0,pageErrors:0,monthPreserved:true});
   // Explicit isolated overlays exercise unusual focusability without changing
   // application state or adding a new operational action.
   report.current.phase='isolated DOM focusability edges';
   await account.focus();await page.evaluate(()=>document.body.insertAdjacentHTML('beforeend','<div class="modal-backdrop" id="focus-edge"><section role="dialog" aria-modal="true" aria-label="Focus edge"><button style="visibility:hidden">Hidden</button><fieldset disabled><button>Disabled by fieldset</button></fieldset><button tabindex="-2">Negative stop</button><button id="edge-first">First</button><button id="edge-last">Last</button></section></div>'));
   await page.waitForFunction(()=>document.activeElement?.id==='edge-first');await page.locator('#edge-last').focus();await page.keyboard.press('Tab');await focused(page.locator('#edge-first'));await page.keyboard.press('Shift+Tab');await focused(page.locator('#edge-last'));
   await page.evaluate(()=>document.querySelector('#focus-edge').remove());await focused(account);
   await page.evaluate(()=>document.body.insertAdjacentHTML('beforeend','<div class="modal-backdrop" id="empty-edge"><section role="dialog" aria-modal="true" aria-label="Read-only information"><p>Loading information</p></section></div>'));
   const empty=page.locator('#empty-edge [role=dialog]');await page.waitForFunction(()=>document.querySelector('#empty-edge [role=dialog]')===document.activeElement);await page.keyboard.press('Tab');await focused(empty);await page.keyboard.press('Shift+Tab');await focused(empty);
   await empty.evaluate(n=>n.insertAdjacentHTML('beforeend','<button id="loaded-first">Loaded first</button><button id="loaded-last">Loaded last</button>'));await page.keyboard.press('Shift+Tab');await focused(page.locator('#loaded-last'));await page.keyboard.press('Tab');await focused(page.locator('#loaded-first'));
   await page.evaluate(()=>document.querySelector('#empty-edge').remove());await focused(account);
   report.isolated_dom_edges.push({engine,width,hiddenAndDisabledAndNegativeTabindexExcluded:true,noControlsDialogReceivesFocus:true,emptyDialogContainsTab:true,asyncControlsEnterFocusSequence:true,openerRestored:true});await context.close();await writeFile(receipt,JSON.stringify(report,null,2));
  }}finally{await browser.close();}
 }
 assert.deepEqual(await hashes(),initial);report.source_sha256=initial;report.status='passed';
}catch(error){report.status='failed';report.error=String(error);throw error;}
finally {await writeFile(receipt,JSON.stringify(report,null,2));child.stdin.end();const timer=setTimeout(()=>child.kill(),5000);await exited;clearTimeout(timer);clearTimeout(watchdog);}
