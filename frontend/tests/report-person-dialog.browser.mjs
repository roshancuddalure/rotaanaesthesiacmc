import assert from 'node:assert/strict';
import {chromium,firefox,webkit} from 'playwright';
import {readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
const root=resolve('..'),expected=JSON.parse(await readFile(resolve(root,'Debug/person-dialog-expected.json'),'utf8'));
const report={status:'running',cases:[]};let lastPage;let step='';
try{for(const[name,engine]of Object.entries({chromium,firefox,webkit}).filter(([name])=>!process.env.DIALOG_BROWSER||process.env.DIALOG_BROWSER===name)){
 const browser=await engine.launch();try{for(const width of[390,1440]){
  const context=await browser.newContext({viewport:{width,height:900}}),page=await context.newPage(),errors=[],requests=[];lastPage=page;page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(/^https?:/.test(r.url()))requests.push(r.url())});
  await page.goto('file:///'+resolve(root,'Debug/person-dialog-fixture.html').replaceAll('\\','/'));
  const person=expected.people.find(p=>p.total>10),duties=expected.register.filter(r=>r.assignment_id&&r.person_id===person.person_id);
  const button=page.locator(`[data-report-person="${person.person_id}"]`).first();await button.click();const dialog=page.locator('dialog[open]');await dialog.waitFor();
  assert.equal(await dialog.locator('h2').textContent(),person.name);
  assert((await dialog.locator('[data-context]').textContent()).includes(expected.month));
  assert((await dialog.locator('[data-tally]').textContent()).includes('Totals reconciled'));
  assert((await dialog.locator('[data-metrics]').innerText()).includes(String(person.total)));
  const peers=expected.people.slice(0,-1).filter(p=>p.call_level===person.call_level),rank=1+peers.filter(p=>p.total>person.total).length;
  assert((await dialog.locator('[data-ranking]').textContent()).includes(`rank ${rank} of ${peers.length}`));
  await dialog.locator('[data-kind]').selectOption('weekend');assert((await dialog.locator('[data-page]').textContent()).includes(`of ${person.weekend} duties`));
  await dialog.locator('[data-kind]').selectOption('all');await dialog.locator('[data-size]').selectOption('100');assert.equal(await dialog.locator('tbody tr').count(),duties.length);
  await dialog.locator('[data-search]').fill(duties[0].date);assert.equal(await dialog.locator('tbody tr').count(),duties.filter(r=>r.date===duties[0].date).length);
  step=name+' no-match';await page.locator('dialog[open] [data-search]').fill('no-such-duty-xyz');assert((await page.locator('dialog[open] tbody').textContent()).includes('No matching duties'));
  step=name+' clear-search';await page.locator('dialog[open] [data-search]').fill('');await dialog.locator('[data-size]').selectOption('10');await dialog.locator('[data-next]').click();assert((await dialog.locator('[data-page]').textContent()).includes('Page 2'));
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
  await dialog.locator('[data-search]').fill('active search text');await page.keyboard.press('Escape');assert.equal(await page.locator('dialog').evaluate(e=>e.open),false);assert.equal(await button.evaluate(e=>document.activeElement===e),true);
  await button.focus();await page.keyboard.press('Enter');assert.equal(await dialog.isVisible(),true);await dialog.getByRole('button',{name:'Close individual duty statistics'}).click();
  const evil=expected.people.find(p=>p.name.includes('<script>'));
  await page.locator(`[data-report-person="${evil.person_id}"]`).first().click();assert.equal(await dialog.locator('h2').textContent(),evil.name);assert.equal(await dialog.locator('script').count(),0);await page.keyboard.press('Escape');
  await page.goto('file:///'+resolve(root,'Debug/person-dialog-identity.html').replaceAll('\\','/'));
  const identityButtons=page.locator('[data-report-person]');await identityButtons.nth(0).click();const originalID=await identityButtons.nth(0).getAttribute('data-report-person');assert((await page.locator('[data-page]').textContent()).includes('of '+expected.people.find(p=>p.person_id===originalID).total+' duties'));await page.keyboard.press('Escape');
  await identityButtons.nth(1).click();assert((await page.locator('[data-page]').textContent()).includes('of 0 duties'));assert.equal(await page.locator('dialog tbody tr').count(),1);await page.keyboard.press('Escape');
  assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);report.cases.push({browser:name,width,search:true,weekend_tally:true,rank:true,pagination:true,keyboard:true,identity:true,offline:true});await context.close();
 }}finally{await browser.close()}
}report.status='passed'}catch(e){report.status='failed';report.error=e.stack;report.step=step;report.diagnostic=lastPage&&!lastPage.isClosed()?await lastPage.evaluate(()=>({dialogs:[...document.querySelectorAll('dialog')].map(e=>({open:e.open,html:e.outerHTML.slice(0,500)})),active:document.activeElement?.outerHTML.slice(0,200)})).catch(()=>null):null;process.exitCode=1}finally{await writeFile(resolve(root,'docs/frontend-upgrade/report-person-dialog-browser.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report))}
