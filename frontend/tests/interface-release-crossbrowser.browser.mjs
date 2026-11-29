// Isolated real FastAPI/RAM fixture, static production assets, no institute data.
// Run from frontend: node tests/interface-release-crossbrowser.browser.mjs
import { chromium, firefox, webkit } from 'playwright';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { readFile, writeFile, mkdir, readdir, cp } from 'node:fs/promises';
import { resolve, extname } from 'node:path';
import { createHash } from 'node:crypto';
import { performance } from 'node:perf_hooks';
const root=resolve('..'), output=resolve(root,'Debug/frontend-crossbrowser-release');
await mkdir(output,{recursive:true});
const visualBaseline=resolve(root,process.env.VISUAL_BASELINE_DIR||'Debug/frontend-visual-regression-baseline');await mkdir(visualBaseline,{recursive:true});
const candidate=process.env.CROSSBROWSER_CANDIDATE||'Debug/frontend-matrix-resume-snapshot/dist';
const frozen=resolve(root,'Debug/crossbrowser-frozen-'+Date.now());await cp(resolve(root,candidate),frozen,{recursive:true});
const views=(process.env.CROSSBROWSER_VIEWS||'overview,members,rota-template').split(',');
const widths=(process.env.CROSSBROWSER_WIDTHS||'390,1440').split(',').map(Number);
const schemes=(process.env.CROSSBROWSER_SCHEMES||'light,dark').split(',');
const repetitions=Number(process.env.CROSSBROWSER_REPETITIONS||3);
const report={started_at:new Date().toISOString(),status:'running',fixture:'real FastAPI TestClient with in-memory SQLite',physical_devices:false,source_hashes:{},browsers:[],cases:[],performance:[],limitations:['Desktop Firefox/WebKit/Chromium automation and touch viewport emulation do not prove physical iOS/Android behaviour.','Pixel checks establish frozen candidate repeatability, not owner-approved aesthetics.','Performance compares local unthrottled static builds under concurrent workload; no universal SLA.']};
const sha=b=>createHash('sha256').update(b).digest('hex');
report.candidate_input=candidate;report.frozen_candidate=frozen;
for(const dir of ['frontend/src',candidate]){const walk=async p=>{for(const e of await readdir(resolve(root,p),{withFileTypes:true})){const f=p+'/'+e.name;if(e.isDirectory())await walk(f);else report.source_hashes[f]=sha(await readFile(resolve(root,f)));}};await walk(dir);}
const save=()=>writeFile(resolve(root,process.env.CROSSBROWSER_RECEIPT||'docs/frontend-upgrade/crossbrowser-performance.json'),JSON.stringify(report,null,2));
const child=spawn(resolve(root,'backend/.venv/Scripts/python.exe'),['-u',resolve(root,'tools/fairness_asgi_fixture_worker.py'),'--case','weekend'],{cwd:root,windowsHide:true,stdio:['pipe','pipe','pipe']});
let seq=0,stderr='';const pending=new Map();child.stderr.on('data',d=>stderr=(stderr+d).slice(-2000));
createInterface({input:child.stdout}).on('line',line=>{try{const x=JSON.parse(line);pending.get(x.id)?.resolve(x);pending.delete(x.id);}catch{report.fixture_stdout=(report.fixture_stdout||[]).concat(line.slice(0,200)).slice(-8);}});
child.on('exit',code=>{for(const p of pending.values())p.reject(Error('Fixture exited '+code+': '+stderr));});
function api(method,path,body,headers={}){return new Promise((resolve,reject)=>{const id=++seq;const timer=setTimeout(()=>{pending.delete(id);reject(Error('Fixture timeout '+path+' '+stderr));},180000);pending.set(id,{resolve:x=>{clearTimeout(timer);resolve(x);},reject});child.stdin.write(JSON.stringify({id,method,path,body:Buffer.from(body||'').toString('base64'),headers})+'\n');});}
const mime={'.js':'text/javascript','.css':'text/css','.html':'text/html','.svg':'image/svg+xml','.png':'image/png','.wasm':'application/wasm'};
async function ready(page){await page.waitForFunction(()=>{const r=document.querySelector('#view-root');return r&&r.textContent.trim().length>100&&!r.querySelector('.skeleton,[aria-busy="true"]');},null,{timeout:30000});await page.evaluate(()=>document.fonts.ready);await page.waitForTimeout(120);}
async function stableCapture(page,filename){let first,second;for(let attempt=1;attempt<=4;attempt++){first=await page.screenshot({animations:'disabled'});await page.waitForTimeout(150);second=await page.screenshot({animations:'disabled'});if(first.equals(second)){await writeFile(resolve(output,filename),second);return{bytes:second,same:true,attempts:attempt};}await page.waitForTimeout(250);}await writeFile(resolve(output,filename),first);await writeFile(resolve(output,'unstable-second-'+filename),second);return{bytes:first,same:false,attempts:4};}
const servers=[];
for(const [port,path] of [[5198,'Debug/ui-baseline-frontend/frontend/dist'],[5199,frozen]]){const dir=resolve(root,path);const s=createServer(async(req,res)=>{try{let file=resolve(dir,'.'+decodeURIComponent(new URL(req.url,'http://localhost').pathname));if(!file.startsWith(dir))throw Error('path');let data;try{data=await readFile(file);}catch{file=resolve(dir,'index.html');data=await readFile(file);}res.setHeader('Content-Type',mime[extname(file)]||'application/octet-stream');res.setHeader('Cache-Control','no-store');res.end(data);}catch{res.statusCode=404;res.end();}});await new Promise(r=>s.listen(port,'127.0.0.1',r));servers.push(s);}
let browser;
try{
 const auth=await api('POST','/api/v1/auth/sign-in',JSON.stringify({username:'fairness-fixture-admin',password:'SyntheticFixturePassword123!'}),{'content-type':'application/json'});
 if(auth.status!==200)throw Error('Fixture sign-in '+auth.status);const token=JSON.parse(Buffer.from(auth.body,'base64')).token;
 async function pageFor(b,width=1440,scheme='light'){const context=await b.newContext({viewport:{width,height:1000},colorScheme:scheme,reducedMotion:'reduce'});await context.addInitScript(token=>{localStorage.setItem('duty_rota_auth_token',token);localStorage.setItem('duty_rota_working_month','2026-05');},token);const page=await context.newPage();page.setDefaultTimeout(15000);await page.route('**/api/**',async route=>{const r=route.request(),u=new URL(r.url());try{const x=await api(r.method(),u.pathname+u.search,r.postDataBuffer(),r.headers());await route.fulfill({status:x.status,headers:x.headers,body:Buffer.from(x.body,'base64')});}catch{await route.abort();}});return{page,context};}
 browser=await chromium.launch({headless:true,timeout:30000});
 for(let repetition=0;repetition<repetitions;repetition++)for(const [label,port] of repetition%2?[['candidate',5199],['baseline',5198]]:[['baseline',5198],['candidate',5199]]){const{page,context}=await pageFor(browser);const t=performance.now();await page.goto('http://127.0.0.1:'+port);await page.locator('.board-hero').waitFor();await page.waitForLoadState('networkidle');await ready(page);const load=performance.now()-t;const t2=performance.now();await page.evaluate(()=>document.querySelector('[data-view="members"]').click());await page.waitForFunction(()=>document.querySelector('#section-title')?.textContent?.toLowerCase().includes('member'));await page.waitForLoadState('networkidle');await ready(page);report.performance.push({label,repetition,load_ms:load,members_navigation_ms:performance.now()-t2});await context.close();await save();console.log('performance',label,repetition,Math.round(load));}
 await browser.close();browser=undefined;
 for(const[name,type]of[['chromium',chromium],['firefox',firefox],['webkit',webkit]]){
  try{browser=await type.launch({headless:true,timeout:20000});}catch(e){report.browsers.push({name,status:'unavailable',error:e.message.split('\n')[0]});await save();continue;}
  report.browsers.push({name,status:'launched',version:browser.version()});
  for(const width of widths)for(const scheme of schemes){const{page,context}=await pageFor(browser,width,scheme);const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto('http://127.0.0.1:5199');await page.locator('.board-hero').waitFor();await page.waitForLoadState('networkidle');
   for(const view of views){await page.evaluate(v=>document.querySelector('[data-view="'+v+'"]').click(),view);await page.waitForLoadState('networkidle');await ready(page);const m=await page.evaluate(()=>({overflow:document.documentElement.scrollWidth>innerWidth+1,heading:document.querySelector('#section-title')?.textContent,loading:!!document.querySelector('#view-root [aria-busy="true"]'),text:document.querySelector('#view-root')?.textContent?.trim().length||0}));
    const filename=`${name}-${width}-${scheme}-${view}.png`;const capture=await stableCapture(page,filename);const a=capture.bytes;const same=capture.same;let baseline;try{baseline=await readFile(resolve(visualBaseline,filename));}catch{}const initialized=!baseline||process.env.UPDATE_VISUAL_BASELINE==='1';if(initialized){await writeFile(resolve(visualBaseline,filename),a);baseline=a;}const visualEqual=a.equals(baseline);report.cases.push({browser:name,width,scheme,view,...m,pixel_repeat_equal:same,capture_stability_attempts:capture.attempts,visual_baseline_initialized:initialized,visual_baseline_equal:visualEqual,png_sha256:sha(a),page_errors:[...errors],screenshot:'Debug/frontend-crossbrowser-release/'+filename});console.log(name,width,scheme,view,'overflow',m.overflow,'pixelStable',same,'baselineEqual',visualEqual);await save();}
   // Browser-layout reflow at 200% and 400% equivalent CSS viewport, plus text doubling.
   if(width===1440&&scheme==='light')for(const factor of[2,4]){await page.setViewportSize({width:Math.floor(1440/factor),height:1000});await page.evaluate(()=>document.querySelector('[data-view="members"]').click());await page.waitForLoadState('networkidle');await ready(page);const m=await page.evaluate(()=>({overflow:document.documentElement.scrollWidth>innerWidth+1,actionCount:[...document.querySelectorAll('#view-root button')].filter(e=>e.getBoundingClientRect().width>0).length}));report.cases.push({browser:name,type:'zoom-equivalent-reflow',factor,...m});await page.screenshot({path:resolve(output,`${name}-zoom-${factor}.png`),animations:'disabled'});}
   await context.close();}
  await browser.close();browser=undefined;await save();}
 report.performance_summary={};for(const label of['baseline','candidate']){const rows=report.performance.filter(x=>x.label===label);const stat=k=>{const a=rows.map(x=>x[k]).sort((a,b)=>a-b);return{n:a.length,min:a[0],median:a[1],max:a.at(-1)};};report.performance_summary[label]={load_ms:stat('load_ms'),members_navigation_ms:stat('members_navigation_ms')};}
 report.status=report.browsers.some(x=>x.status!=='launched')||report.cases.some(x=>x.overflow||x.loading||x.page_errors?.length||x.pixel_repeat_equal===false||x.visual_baseline_equal===false)?'findings':'passed';
}catch(e){report.status='failed';report.error=e.stack;report.fixture_stderr=stderr;report.failure_pages=[];for(const c of browser?.contexts()||[])for(const p of c.pages()){report.failure_pages.push({url:p.url(),text:(await p.locator('body').innerText().catch(()=>'' )).slice(0,3500)});await p.screenshot({path:resolve(output,'failure.png')}).catch(()=>{});}console.error(e);}finally{await browser?.close();child.kill();for(const s of servers)s.close();report.finished_at=new Date().toISOString();await save();}
console.log(JSON.stringify({status:report.status,browsers:report.browsers,cases:report.cases.length,performance:report.performance_summary}));
if(report.status!=='passed')process.exitCode=1;
