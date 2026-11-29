// Actual presentation modules, fully synthetic responses; no production requests.
import assert from 'node:assert/strict';
import {readFile, writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {chromium, firefox, webkit} from 'playwright';
import AxeBuilder from '@axe-core/playwright';
const base=process.env.MEMBER_TEST_URL||'http://127.0.0.1:5190';
const files=['balance-duties.ts','analysis-charts.ts','member-leave-statistics.ts','leave-impact-view.ts'];
const hashes=async()=>Object.fromEntries(await Promise.all(files.map(async file=>[file,createHash('sha256').update(await readFile(`src/${file}`)).digest('hex')])));
const report={scope:'Runtime frontend chart families with actual modules and synthetic data; no allocation-engine or native screen-reader certification',started:new Date().toISOString(),source_before:await hashes(),cases:[],errors:[]};
const measure=(hours=8, precise=true)=>({precise,clock_hours:precise?hours:null,calendar_dates:precise?1:null,known_clock_hours:precise?hours:0,known_calendar_dates:precise?1:0,unresolved_record_ids:precise?[]:['unknown-record']});
const timing=(hours=8, precise=true)=>({whole_period:measure(hours,precise),elapsed:measure(hours,precise),future:measure(0,precise),in_progress_calendar_dates:0});
const levels=[{call_level:'1ST_CALL',goal_range:[18,19],allocation_mode:'equal_counts',before:{min:1,max:36,gap:35},after:{min:18,max:19,gap:1},allowed_gap:2,ok_before:false,ok_after:true},{call_level:'3RD_CALL',goal_range:null,allocation_mode:'availability',before:{min:2,max:9,gap:7},after:{min:3,max:8,gap:5},adjusted_gap_before:4,adjusted_gap_after:1,allowed_gap:2,ok_after:true}];
const members=[{person_id:'p1',name:'Fixture A',call_level:'1ST_CALL',unit:'Unit A',before:1,after:18,goal:18,avail_days:30},{person_id:'p2',name:'Fixture B',call_level:'1ST_CALL',unit:'Unit B',before:36,after:19,goal:19,avail_days:30},{person_id:'p3',name:'Fixture C',call_level:'3RD_CALL',unit:'Unit A',before:9,after:8,goal:8,avail_days:15}];
const summary={allocation_mode:'equal_counts',moves:1,swaps:0,cross_unit:0,levels_balanced_before:0,levels_balanced_after:2,weekend_refinement:{swaps:1,levels:[{call_level:'1ST_CALL',before_gap:4,after_gap:2}]},hours_refinement:{swaps:1,levels:[{call_level:'1ST_CALL',before_hour_gap:48,after_hour_gap:16}]},night_refinement:{swaps:1,levels:[{call_level:'1ST_CALL',before_night_gap:3,after_night_gap:1,after_hour_gap:8}]}};
const preview={month:'2026-11',token:'synthetic-token',plan_hash:'synthetic-hash',context_hash:'synthetic-context',summary,levels,members,moves:[]};
let browser;
try{
 for(const [engine,type] of Object.entries({chromium,firefox,webkit})){
  browser=await type.launch();
  for(const width of [390,1440])for(const colorScheme of ['light','dark']){
   const context=await browser.newContext({viewport:{width,height:950},colorScheme});const page=await context.newPage();page.setDefaultTimeout(45000);
   const calls=[];let absent=false;
   page.on('pageerror',error=>report.errors.push(`${engine}: ${error.message}`));
   await page.route('**/__workload-charts',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Workload chart fixture</title><link rel="stylesheet" href="/src/styles.css"><link rel="stylesheet" href="/src/premium-theme.css"><link rel="stylesheet" href="/src/interface-upgrade.css"></head><body><main><h1>Workload charts</h1><button id="open">Open charts</button><div id="fixture"></div></main></body></html>'}));
   await page.route('**/api/**',route=>{
    const req=route.request(),url=new URL(req.url());calls.push({path:url.pathname,method:req.method(),body:req.postData()});
    const json=body=>route.fulfill({status:200,json:body});
    if(url.pathname.endsWith('/balance-duties/status'))return json({month:'2026-11',enabled:true,balanced:false,batches:[],levels:[]});
    const current=absent?{...preview,levels:preview.levels.map((level,index)=>index?level:{...level,goal_range:[18,18],before:{min:1,max:35,gap:34},after:{min:18,max:18,gap:0}}),members:preview.members.map(member=>member.person_id==='p2'?{...member,before:35,after:18,goal:18}:member),summary:{moves:0,swaps:0,cross_unit:0,levels_balanced_before:0,levels_balanced_after:0}}:preview;
    if(url.pathname.endsWith('/balance-duties/preview-jobs'))return json({id:'fixture-job',status:'completed',preview:current});
    if(url.pathname.endsWith('/balance-duties/apply'))return json({...preview,batch_id:'synthetic-applied'});
    if(url.pathname.endsWith('/leave-statistics')){
     const month=url.searchParams.get('month')?Number(url.searchParams.get('month')):null;
     return json({version:1,person_id:'fixture-person',year:2026,month,as_of_local:'2026-11-15T12:00:00',starts_on:month?'2026-11-01':'2026-01-01',ends_on:month?'2026-11-30':'2026-12-31',approved:timing(),pending:timing(0,false),coverage:{status_record_counts:{approved:1,pending:1}},by_type:[],monthly:(month?[month]:Array.from({length:12},(_,i)=>i+1)).map((m,i)=>({month:`2026-${String(m).padStart(2,'0')}`,approved:timing(i===0?8:0,i!==1)}))});
    }
    return route.fulfill({status:500,json:{detail:'Unmocked synthetic request'}});
   });
   await page.goto(base+'/__workload-charts',{waitUntil:'domcontentloaded',timeout:90000});
   await page.evaluate(async()=>{await (await import('/src/balance-duties.ts')).openBalanceDuties('2026-11',()=>{});});
   const dialog=page.getByRole('dialog',{name:'Balance duties',exact:true});
   await dialog.locator('[data-balance-comparison-filter]').waitFor();
   assert.match(await dialog.locator('[data-balance-comparison-population]').innerText(),/3 members.*2 call levels/);
   assert.match(await dialog.locator('[data-balance-level="1ST_CALL"]').innerText(),/2 members in this report/);
   assert.match(await dialog.locator('[data-balance-level="3RD_CALL"]').innerText(),/Not recorded/);
   assert.match(await dialog.locator('[data-balance-level="3RD_CALL"]').innerText(),/bars show raw totals/);
   assert.equal(await dialog.locator('.balance-bar__track[aria-hidden="true"]').count(),4);
   const tracks=await dialog.locator('[data-balance-level="1ST_CALL"] .balance-bar__track').evaluateAll(nodes=>nodes.map(node=>({width:node.getBoundingClientRect().width,goal:node.querySelector('.balance-bar__goal').getAttribute('style')})));
   assert.equal(tracks[0].width,tracks[1].width);assert.equal(tracks[0].goal,tracks[1].goal);
   const smallRange=await dialog.locator('[data-balance-level="1ST_CALL"] .balance-bar__track').nth(1).evaluate(track=>({actual:track.querySelector('.balance-bar__range').getBoundingClientRect().width,expected:track.clientWidth/37}));
   assert.ok(Math.abs(smallRange.actual-smallRange.expected)<1,'Nonzero narrow range keeps its true proportional width, without10px floor');
   assert.equal((await dialog.locator('[data-hours-refinement] tbody tr').innerText()).replace(/\s+/g,' '),'1st Call 48 8');
   assert.match(await dialog.locator('[data-weekend-refinement]').innerText(),/4\s+2/);
   assert.match(await dialog.locator('[data-night-refinement]').innerText(),/3\s+1/);
   assert.deepEqual((await new AxeBuilder({page}).include('dialog[open]').analyze()).violations.filter(v=>['serious','critical'].includes(v.impact)).map(v=>v.id),[]);
   const beforeFilter=calls.length;
   await dialog.locator('[data-balance-comparison-filter]').selectOption('3RD_CALL');
   assert.equal(calls.length,beforeFilter,'Filtering makes no request');
   assert.equal(await dialog.locator('[data-balance-level="1ST_CALL"]').isVisible(),false);
   assert.equal(await dialog.locator('[data-balance-level="3RD_CALL"]').isVisible(),true);
   assert.match(await dialog.locator('[data-balance-comparison-population]').innerText(),/1 member shown/);
   const detail=dialog.locator('[data-balance-members]');assert.equal(await detail.evaluate(el=>el.open),false);
   await page.evaluate(()=>dispatchEvent(new Event('beforeprint')));assert.equal(await detail.evaluate(el=>el.open),true);
   assert.equal(await dialog.locator('[data-balance-member="p1"]').isVisible(),false);
   assert.equal(await dialog.locator('[data-balance-member="p3"]').isVisible(),true);
   await page.emulateMedia({media:'print'});assert.equal(await dialog.locator('[data-balance-member="p3"]').isVisible(),true);
   await page.evaluate(()=>dispatchEvent(new Event('afterprint')));assert.equal(await detail.evaluate(el=>el.open),false);await page.emulateMedia({media:'screen'});
   assert.equal(await dialog.locator('[data-balance-apply]').isDisabled(),true);
   await dialog.locator('[data-balance-reviewed]').check();await dialog.locator('[data-balance-apply]').click();
   await dialog.getByRole('heading',{name:'Before and now, per call level'}).waitFor();
   assert.equal(await dialog.locator('[data-balance-comparison-filter]').inputValue(),'3RD_CALL');
   const apply=calls.filter(call=>call.path.endsWith('/apply'));assert.equal(apply.length,1);assert.deepEqual(JSON.parse(apply[0].body),{month:'2026-11',token:'synthetic-token',plan_hash:'synthetic-hash'});
   await dialog.locator('[data-balance-close]').click();await dialog.waitFor({state:'detached'});
   absent=true;await page.evaluate(async()=>{await (await import('/src/balance-duties.ts')).openBalanceDuties('2026-11',()=>{});});
   await dialog.locator('[data-balance-burden-coverage]').waitFor();assert.match(await dialog.locator('[data-balance-burden-coverage]').innerText(),/Missing comparisons do not mean zero/);
   assert.equal(await dialog.locator('[data-balance-level="1ST_CALL"] .balance-bar__range').nth(1).evaluate(element=>element.getBoundingClientRect().width),2,'Equal endpoints retain a disclosed2px marker');
   await dialog.locator('[data-balance-members] summary').click();assert.match(await dialog.locator('table caption').innerText(),/approach not recorded/);
   await dialog.locator('[data-balance-close]').click();await dialog.waitFor({state:'detached'});
   await page.evaluate(async()=>{
    const charts=await import('/src/analysis-charts.ts'),proposal=await import('/src/proposal-fairness.ts'),ot=await import('/src/leave-impact-view.ts'),review=await import('/src/review-presentation.ts');charts.installDeferredAnalysisCharts(document);
    const entries=[{label:'Period A',total:5,weekend:2},{label:'Period B',total:2,weekend:3}];
    document.querySelector('#fixture').innerHTML=['Monthly 24hr Load','Day of Week Pattern','People Active by Month','Weekend 24hr Duties per Month','5th Call Duties per Month'].map(title=>charts.renderAnalysisBars(entries,title)).join('')+review.unitDistribution([{unit:'Small',count:1},{unit:'Largest',count:100}])+proposal.proposalFairnessReview({allocation_mode:'equal_counts',status:'within_target',changed:1,after:[{call_level:'1ST_CALL',members:2,minimum:6,maximum:7,gap:1}]})+ot.renderOtImpact({status:'not_evaluated',basis:'Synthetic coverage',context_digest:'a'.repeat(64),months:[{month:'2026-11',changed:null,before:{status:'feasible',reasons:[],mandatory_required:8,mandatory_covered:8,requirements:[],reserves:[]},after:{status:'not_evaluated',reasons:[],mandatory_required:null,mandatory_covered:null,requirements:[],reserves:[]}}]});
   });
   assert.equal(await page.locator('figure.analysis-chart').count(),5);assert.equal(await page.locator('figure.analysis-chart table tbody tr').count(),10);
   assert.match(await page.locator('figure.analysis-chart').first().innerText(),/Weekend.*striped/);
   await page.evaluate(()=>dispatchEvent(new Event('beforeprint')));assert.equal(await page.locator('details.chart-data[open]').count(),5);await page.evaluate(()=>dispatchEvent(new Event('afterprint')));assert.equal(await page.locator('details.chart-data[open]').count(),0);
   assert.match(await page.locator('[data-leave-ot-impact] table').innerText(),/After proposed approval\s+Unknown\s+Not recorded\s+Not recorded/);
   await page.emulateMedia({forcedColors:'active'});assert.equal(await page.locator('[data-leave-ot-impact] table').isVisible(),true);await page.emulateMedia({forcedColors:'none'});
   await page.evaluate(async()=>{(await import('/src/member-leave-statistics.ts')).openMemberLeaveStatistics('fixture-person');});
   const stats=page.getByRole('dialog',{name:'Member leave statistics',exact:true});await stats.locator('[name=year]').fill('2026');await stats.getByRole('button',{name:'Read leave statistics',exact:true}).click();
   await stats.locator('[data-stat-period]').waitFor();assert.equal(await stats.locator('meter').count(),11);assert.equal(await stats.locator('table tbody tr').count(),12);assert.match(await stats.locator('table tbody tr').nth(1).innerText(),/Exact total unknown/);
   assert.match(await stats.locator('table tbody tr').first().innerText(),/8 clock hours/);
   const violations=(await new AxeBuilder({page}).include('dialog[open]').analyze()).violations.filter(v=>['serious','critical'].includes(v.impact)).map(v=>v.id);assert.deepEqual(violations,[]);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
   await stats.getByRole('button',{name:'Close statistics',exact:true}).click();
   report.cases.push({engine,width,colorScheme,status:'passed',before_after_shared_scale:true,populations_and_call_filter:true,filter_no_requests:true,guarded_synthetic_apply_once:true,filter_preserved_after_apply:true,weekend_hours_night24h:true,missing_not_zero:true,analysis_five_surfaces:true,exact_tables_and_legends:true,print_disclosure_restored:true,forced_colors_exact_data:true,axe_serious_critical:0,requests:calls.length});
   await context.close();
  }
  await browser.close();browser=null;
 }
 assert.deepEqual(report.errors,[]);report.source_after=await hashes();assert.deepEqual(report.source_after,report.source_before);report.status='passed';
}catch(error){report.status='failed';report.error=String(error);throw error;}
finally{if(browser)await browser.close();report.finished=new Date().toISOString();await writeFile('../docs/allocation-progress/workload-chart-inventory-seventh60.json',JSON.stringify(report,null,2)+'\n');}
console.log(JSON.stringify({status:report.status,cases:report.cases.length}));
