// Frontend-only controlled transport: successful and failed Save responses are explicitly mocked.
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {chromium,firefox,webkit} from 'playwright';
const base=process.env.NATIVE_EDITOR_URL||'http://127.0.0.1:5190';
const receipt=process.env.RECORD_LOCK_RECEIPT||'../docs/allocation-progress/record-save-edit-lock.json';
const paths=['src/member-workspace.ts','src/record-workspace.ts','src/form-validation.ts','src/workspace-load-state.ts'];
const hashes=async()=>Object.fromEntries(await Promise.all(paths.map(async path=>[path,createHash('sha256').update(await readFile(path)).digest('hex')])));
const report={status:'running',started_at:new Date().toISOString(),source_hashes:await hashes(),transport:'Explicit mocked options, review and controlled Save response; no production data or backend writes.',cases:[]};
const save=()=>writeFile(receipt,JSON.stringify(report,null,2)+'\n');await save();
try{for(const engine of (process.env.RECORD_LOCK_ENGINES||'chromium,firefox,webkit').split(',')){
 const browser=await({chromium,firefox,webkit})[engine].launch();
 try{for(const width of (process.env.RECORD_LOCK_WIDTHS||'390,1440').split(',').map(Number))for(const kind of(process.env.RECORD_LOCK_KINDS||'leave,units').split(','))for(const outcome of(process.env.RECORD_LOCK_OUTCOMES||'success,failure').split(',')){
  const page=await browser.newPage({viewport:{width,height:1000},reducedMotion:'reduce'});page.setDefaultTimeout(30000);const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/__record_lock',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Record Save editing fixture</title><link rel="stylesheet" href="/src/styles.css"><link rel="stylesheet" href="/src/premium-theme.css"><link rel="stylesheet" href="/src/interface-upgrade.css"></head><body><button id="open">Open record</button></body></html>'}));
  let arrived,release,submitted;const arrival=new Promise(resolve=>arrived=resolve);
  await page.route('**/api/**',async route=>{const req=route.request(),path=new URL(req.url()).pathname;
   if(path.endsWith('/admin/members'))return route.fulfill({json:[{id:'fixture-member',canonical_name:'Synthetic lock fixture',active_status:'active',call_level:'2ND_CALL'}]});
   if(path.endsWith('/normalization/units'))return route.fulfill({json:[{id:'fixture-unit',name:'Synthetic unit',active_status:'active'}]});
   if(path.includes('/catalog/')){const key=path.split('/').at(-1),values={posting_type:'2ND_CALL',leave_type:'ANNUAL_LEAVE',leave_slot:'FULL_DAY',leave_status:'requested'};return route.fulfill({json:[{key:values[key],label:values[key],active:true}]});}
   if(path.endsWith('/preview'))return route.fulfill({json:{review_token:'controlled-review',after:req.postDataJSON().values,before:null,duties:[],availability:'Isolated preview',ot_impact:{status:'disabled',basis:'Fixture OT integration disabled',context_digest:null,months:[]}}});
   if(path.endsWith('/save')){submitted=req.postDataJSON();arrived();await new Promise(resolve=>release=resolve);return outcome==='success'?route.fulfill({json:{id:'controlled-record',...submitted.values}}):route.fulfill({status:503,json:{detail:'Controlled Save failure'}});}
   throw new Error('Unexpected isolated request '+path);
  });
  await page.goto(base+'/__record_lock');await page.evaluate(kind=>{document.querySelector('#open').onclick=()=>import('/src/record-workspace.ts').then(module=>module.openRecordEditor(kind,'fixture-member',undefined,true,()=>window.savedCount=(window.savedCount||0)+1,{starts_on:'2026-11-01',ends_on:'2026-11-02',unit_id:'fixture-unit'}));},kind);
  await page.locator('#open').focus();await page.keyboard.press('Enter');const dialog=page.locator('dialog[open]'),notes=dialog.locator('[name=notes]');await notes.fill('Precisely reviewed notes');await dialog.getByRole('button',{name:'Review changes',exact:true}).click();await dialog.locator('[data-save]:not(:disabled)').waitFor();await dialog.locator('[data-save]').click();await arrival;
  const locked=await notes.evaluate(field=>field.readOnly||field.disabled);await notes.focus();await page.keyboard.press('End');await page.keyboard.type(' newer text');const during=await notes.inputValue();const selectedDisabled=await dialog.locator('select').evaluateAll(fields=>fields.every(field=>field.disabled));const busy=await dialog.locator('form').getAttribute('aria-busy');release();
  if(outcome==='success')await dialog.waitFor({state:'detached'});else{await dialog.locator('[data-error]').filter({hasText:'Controlled Save failure'}).waitFor();assert.equal(await notes.evaluate(field=>field.disabled||field.readOnly),false,'Editable field state is restored after failure');await notes.fill('Recovery draft remains editable');assert.equal(await notes.inputValue(),'Recovery draft remains editable');page.once('dialog',prompt=>prompt.accept());await dialog.locator('footer [data-close]').click();await dialog.waitFor({state:'detached'});}
  const row={engine,version:browser.version(),width,kind,outcome,locked_during_save:locked,selects_disabled:selectedDisabled,aria_busy:busy,reviewed_notes:submitted.values.notes,notes_during_save:during,saved_callback_count:await page.evaluate(()=>window.savedCount||0),page_errors:errors};report.cases.push(row);await save();
  assert.equal(locked,true,'Save must freeze the reviewed draft while the request is in flight');assert.equal(during,'Precisely reviewed notes','Typing during Save cannot silently create a newer discarded draft');assert.equal(selectedDisabled,true);assert.equal(busy,'true');assert.equal(submitted.values.notes,'Precisely reviewed notes');assert.equal(row.saved_callback_count,outcome==='success'?1:0);assert.deepEqual(errors,[]);await page.close();
 }}finally{await browser.close();}
}report.status='pass';}catch(error){report.status='failed';report.error=String(error.stack||error);throw error;}finally{report.finished_at=new Date().toISOString();report.final_source_hashes=await hashes();report.source_hashes_unchanged=JSON.stringify(report.source_hashes)===JSON.stringify(report.final_source_hashes);await save();}
console.log('Record Save edit locking passed '+report.cases.length+' controlled cases.');
