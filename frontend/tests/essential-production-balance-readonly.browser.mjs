// Production reviewed preview only: never check review box or Apply.
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {chromium} from 'playwright';
const root=resolve('..'),base='https://rotaanaesthesiacmc-production-a630.up.railway.app';
const output=resolve(root,'docs/allocation-progress/production-essential-30min-balance-browser.json');
const report={started_at:new Date().toISOString(),production:true,response_mocks:0,checks:[],api_posts:[],page_errors:[]};
const check=(value,name)=>{assert.ok(value,name);report.checks.push({name,passed:true});};
const credentials=Object.fromEntries((await readFile(resolve(root,'cred/Login.txt'),'utf8')).split(/\r?\n/).filter(x=>x.includes(':')).map(x=>{let i=x.indexOf(':');return[x.slice(0,i).trim().toLowerCase(),x.slice(i+1).trim()]}));
const browser=await chromium.launch({headless:true});
try {
 const context=await browser.newContext({viewport:{width:1280,height:900}});
 const login=await context.request.post(base+'/api/v1/auth/sign-in',{data:{username:credentials.username,password:credentials.password}});
 check(login.status()===200,'Normal production HTTPS authentication');
 const {token}=await login.json();
 await context.addInitScript(token=>{localStorage.setItem('duty_rota_auth_token',token);localStorage.setItem('duty_rota_working_month','2026-11')},token);
 const page=await context.newPage();
 page.on('pageerror',e=>report.page_errors.push(e.message));
 page.on('request',request=>{if(request.url().startsWith(base+'/api/')&&!['GET','HEAD','OPTIONS'].includes(request.method()))report.api_posts.push({method:request.method(),path:new URL(request.url()).pathname});});
 await page.goto(base+'/#view=rota-template',{waitUntil:'networkidle',timeout:60000});
 await page.locator('.assignment-tools > summary').click({timeout:60000});
 await page.getByRole('button',{name:'Balance duties',exact:true}).click();
 const dialog=page.locator('dialog[open]').filter({has:page.getByRole('heading',{name:'Balance duties',exact:true})});
 await dialog.locator('[data-balance-reviewed]').waitFor({timeout:300000});
 check(await dialog.locator('[data-balance-move]').count()>0,'Actual live Balance preview has reviewed moves');
 check(await dialog.locator('[data-balance-apply]').isDisabled(),'Apply disabled until explicit review');
 check(!await dialog.locator('[data-balance-reviewed]').isChecked(),'Review checkbox remains unchecked');
 check((await dialog.innerText()).includes('November 2026'),'Preview is explicitly for November 2026');
 check(/Availability|pro-rata/i.test(await dialog.innerText()),'Preview explains actual saved availability policy');
 await page.screenshot({path:resolve(root,'Debug/production-essential-balance-desktop.png'),fullPage:true});
 await page.setViewportSize({width:390,height:844});
 await page.screenshot({path:resolve(root,'Debug/production-essential-balance-mobile.png'),fullPage:true});
 check(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Mobile page has no horizontal overflow');
 await dialog.locator('[data-balance-close]').click();
 check(!await dialog.count(),'Preview closes without applying');
 check(report.api_posts.every(x=>x.method==='POST'&&x.path==='/api/v1/balance-duties/preview-jobs'),'Only permitted preview-job API write; no Apply or rota mutation');
 check(report.page_errors.length===0,'No uncaught browser errors');
 report.status='passed';
} catch(error){report.status='failed';report.error=String(error);throw error;}
finally{report.completed_at=new Date().toISOString();await writeFile(output,JSON.stringify(report,null,2));await browser.close();console.log(JSON.stringify({status:report.status,checks:report.checks.length,api_posts:report.api_posts,page_errors:report.page_errors.length}));}
