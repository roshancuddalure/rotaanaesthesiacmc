// Production CSS regression in representative component markup. No API or institute data.
import { chromium, firefox, webkit } from 'playwright';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import ts from 'typescript';
const root = resolve('..');
const files = ['styles.css', 'premium-theme.css', 'interface-upgrade.css', 'mobile-filter-panel.css', 'ot-calendar.css', 'rota-table-context.css'].map(f => 'frontend/src/' + f);
const report = { started_at: new Date().toISOString(), status: 'running', scope: 'Actual shared production CSS with representative mobile workspace, person dialog and long data table markup. Three engines; responsive portrait/landscape/short viewport simulation and injected safe-area variables. Not physical device, actual virtual keyboard, native zoom or full operational workflow certification.', source_hashes: {}, cases: [], api_requests: 0 };
const save = () => writeFile(resolve(root,'docs/frontend-upgrade/responsive-workspace-verification.json'),JSON.stringify(report,null,2));
await save();
const sha = b => createHash('sha256').update(b).digest('hex');
let css = '';
for (const path of files) { const bytes = await readFile(resolve(root, path)); report.source_hashes[path] = sha(bytes); css += '\n' + bytes; }
const html = `<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><style>${css}</style></head><body><main id="view-root"><section class="panel"><h1>Responsive workspace</h1><div class="table-scroll" role="region" aria-label="Duty table" tabindex="0"><table style="min-width:1400px"><thead><tr><th>Doctor</th><th>Duty</th></tr></thead><tbody>${Array.from({length:40},(_,i)=>`<tr><td>Test doctor ${i}</td><td>Duty ${i}</td></tr>`).join('')}</tbody></table></div></section></main><dialog class="member-workspace" id="editor"><header class="mw-header"><h2>Member details</h2><button type="button" id="close">Close</button></header><div class="mw-layout"><nav class="mw-rail"><button>Details</button><button>Postings</button></nav><form><section class="mw-content">${Array.from({length:12},(_,i)=>`<label>Field ${i}<input name="field${i}" value="Preserved ${i}"></label>`).join('')}<label>Notes<textarea name="notes">Preserved draft</textarea></label></section><footer class="mw-footer"><button type="button" class="primary">Save</button><button type="button">Cancel</button></footer></form></div></dialog></body></html>`;
try {
  for (const [name, type] of [['chromium',chromium],['firefox',firefox],['webkit',webkit]]) {
    const browser = await type.launch({headless:true});
    try {
      for (const theme of ['light','dark']) {
        const context = await browser.newContext({ viewport:{width:390,height:844}, hasTouch:true, colorScheme:theme, reducedMotion:'reduce' });
        const page = await context.newPage(); page.setDefaultTimeout(15000); await page.setContent(html);
        const helper = await readFile(resolve(root,'frontend/src/viewport-field-visibility.ts'),'utf8');
        await page.addScriptTag({content:ts.transpileModule(helper,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ES2022}}).outputText.replace('export function','function')+';installViewportFieldVisibility();'});
        await page.evaluate(theme => { document.documentElement.dataset.theme = theme; },theme);
        // Keyboard scrolling remains scoped to the wide table rather than moving the page.
        await page.locator('.table-scroll').focus(); await page.keyboard.press('ArrowRight');
        await page.waitForFunction(()=>document.querySelector('.table-scroll').scrollLeft>0,{},{timeout:10000});
        assert.equal(await page.evaluate(()=>scrollX),0);
        await page.evaluate(()=>document.querySelector('#editor').showModal());
        await page.locator('input[name="field0"]').fill('Preserved edited draft');
        for (const viewport of [{width:390,height:844},{width:768,height:1024},{width:844,height:390},{width:390,height:320},{width:320,height:568}]) {
          await page.setViewportSize(viewport);
          const geometry = await page.evaluate(()=>{
            const d=document.querySelector('#editor'),f=d.querySelector('.mw-footer'),b=d.getBoundingClientRect(),r=f.getBoundingClientRect();
            return {dialog:{x:b.x,y:b.y,width:b.width,height:b.height,right:b.right,bottom:b.bottom},footer:{top:r.top,bottom:r.bottom},parents:[...d.querySelectorAll('.mw-header,.mw-layout,.mw-rail,form,.mw-content,.mw-footer')].map(e=>{const s=getComputedStyle(e),r=e.getBoundingClientRect();return{class:e.className,top:r.top,height:r.height,min:s.minHeight,flex:s.flex,overflow:s.overflow,display:s.display};}),width:innerWidth,height:innerHeight,overflow:document.documentElement.scrollWidth>innerWidth+1,coarse:matchMedia('(pointer:coarse)').matches};
          });
          report.current_geometry = {browser:name,theme,viewport,geometry};
          assert(!geometry.overflow,'no document horizontal overflow');
          assert(geometry.dialog.x>=-1&&geometry.dialog.y>=-1,'dialog origin inside viewport');
          assert(geometry.dialog.right<=viewport.width+1&&geometry.dialog.bottom<=viewport.height+1,'dialog bounded');
          // Existing short-height workspaces intentionally scroll as a whole;
          // actions must remain reachable, rather than requiring a pinned footer.
          await page.locator('.mw-footer').evaluate(e=>e.scrollIntoView({block:'end'}));
          const reachableFooter = await page.locator('.mw-footer').evaluate(e=>{const r=e.getBoundingClientRect();return r.bottom<=innerHeight+1&&r.top>=0;});
          assert(reachableFooter,'footer reachable inside resized viewport');
          assert.equal(await page.locator('input[name="field0"]').inputValue(),'Preserved edited draft');
          assert.equal(await page.locator('textarea').inputValue(),'Preserved draft');
          await page.locator('textarea').focus();
          await page.waitForTimeout(50);
          const visible = await page.locator('textarea').evaluate(e=>{const r=e.getBoundingClientRect(),p=e.closest('.mw-content').getBoundingClientRect();return Math.min(r.bottom,p.bottom,innerHeight)-Math.max(r.top,p.top,0)>=32;});
          assert(visible,'focused final field remains reachable in scroll body');
          if (geometry.coarse) {
            const targets=await page.locator('#editor button,#editor input,#editor textarea').evaluateAll(es=>es.map(e=>({name:e.tagName,height:e.getBoundingClientRect().height})));
            for(const target of targets) assert(target.height>=43.9,'44px coarse target '+target.name);
          }
          report.cases.push({browser:name,theme,viewport,geometry,checks:9,status:'passed'}); await save();
        }
        await page.locator('#editor').evaluate(e=>e.close());
        // Synthetic safe-area values test CSS plumbing; desktop browsers expose real insets as zero.
        await page.setViewportSize({width:390,height:844});
        await page.evaluate(()=>{document.documentElement.style.setProperty('--safe-area-left','31px');document.documentElement.style.setProperty('--safe-area-right','29px');document.documentElement.style.setProperty('--safe-area-top','27px');document.documentElement.style.setProperty('--safe-area-bottom','25px');document.body.insertAdjacentHTML('beforeend','<div class="modal-backdrop"><section class="person-modal"><header class="person-modal-header"><h3>Details</h3><button class="modal-close" aria-label="Close details">×</button></header><section class="person-modal-body"><p>Long details</p></section></section></div>');});
        const safe=await page.locator('.person-modal-body').evaluate(e=>{const s=getComputedStyle(e),b=e.closest('.person-modal').getBoundingClientRect();return{left:parseFloat(s.paddingLeft),right:parseFloat(s.paddingRight),bottom:parseFloat(s.paddingBottom),height:b.height,width:b.width,top:parseFloat(getComputedStyle(e.previousElementSibling).paddingTop),bounds:{x:b.x,y:b.y,right:b.right,bottom:b.bottom}};});
        report.current_safe = safe;
        assert(safe.left>=31&&safe.right>=29&&safe.bottom>=25&&safe.top>=27);
        assert(Math.abs(safe.height-844)<=1&&safe.width<=390);
        assert(safe.bounds.x>=-1&&safe.bounds.y>=-1&&safe.bounds.right<=391&&safe.bounds.bottom<=845,'person dialog inside injected safe-area viewport');
        report.cases.push({browser:name,theme,scenario:'injected-safe-insets-person-dialog',safe,checks:6,status:'passed'}); await save();
        await context.close();
      }
    } finally {await browser.close();}
  }
  report.status='passed';
} catch(error) {report.status='failed';report.error=error.stack;process.exitCode=1;}
for(const path of files) if(sha(await readFile(resolve(root,path)))!==report.source_hashes[path]) {report.status='source_changed_during_run';process.exitCode=1;}
report.finished_at=new Date().toISOString();await writeFile(resolve(root,'docs/frontend-upgrade/responsive-workspace-verification.json'),JSON.stringify(report,null,2));
console.log(JSON.stringify({status:report.status,cases:report.cases.length,checks:report.cases.reduce((s,c)=>s+c.checks,0)}));
