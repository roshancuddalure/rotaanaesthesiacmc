// Normal production HTTPS/auth; selections are deliberately never saved.
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {chromium} from 'playwright';
const root=resolve('..'),base='https://rotaanaesthesiacmc-production-a630.up.railway.app';
const output=resolve(root,'docs/allocation-progress/production-essential-30min-browser.json');
const report={started_at:new Date().toISOString(),production:true,response_mocks:0,checks:[],unexpected_mutations:[],page_errors:[]};
const check=(value,name)=>{assert.ok(value,name);report.checks.push({name,passed:true});};
const credentials=Object.fromEntries((await readFile(resolve(root,'cred/Login.txt'),'utf8')).split(/\r?\n/).filter(x=>x.includes(':')).map(x=>{let i=x.indexOf(':');return[x.slice(0,i).trim().toLowerCase(),x.slice(i+1).trim()]}));
const browser=await chromium.launch({headless:true});
try {
 const context=await browser.newContext({viewport:{width:1280,height:900}});
 const login=await context.request.post(base+'/api/v1/auth/sign-in',{data:{username:credentials.username,password:credentials.password}});
 check(login.status()===200,'Normal HTTPS authentication');
 const {token}=await login.json(),headers={Authorization:`Bearer ${token}`};
 const before=await(await context.request.get(base+'/api/v1/admin/limits?month=2026-11',{headers})).json();
 const saved=before.limits.fairness_rules.allocation_mode;
 check(['availability','equal_counts'].includes(saved),'Saved production policy is recognized');
 await context.addInitScript(token=>{localStorage.setItem('duty_rota_auth_token',token);localStorage.setItem('duty_rota_working_month','2026-11')},token);
 const page=await context.newPage();
 page.on('pageerror',error=>report.page_errors.push(error.message));
 page.on('request',request=>{if(request.url().startsWith(base+'/api/')&&!['GET','HEAD','OPTIONS'].includes(request.method()))report.unexpected_mutations.push({method:request.method(),path:new URL(request.url()).pathname});});
 await page.goto(base+'/#view=limits',{waitUntil:'networkidle'});
 const choice=page.locator('[data-limit-choice="fairness_rules.allocation_mode"]');
 await choice.waitFor({timeout:60000});
 check(await choice.inputValue()===saved,'Real admin form displays saved policy');
 await choice.selectOption('equal_counts');
 check(await choice.inputValue()==='equal_counts','Equal-count switch selection works without saving');
 await page.screenshot({path:resolve(root,'Debug/production-essential-equal-desktop.png'),fullPage:true});
 await choice.selectOption('availability');
 check(await choice.inputValue()==='availability','Availability switch selection works without saving');
 await page.setViewportSize({width:390,height:844});
 await page.screenshot({path:resolve(root,'Debug/production-essential-availability-mobile.png'),fullPage:true});
 check(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Mobile page has no horizontal overflow');
 await page.reload({waitUntil:'networkidle'});
 await choice.waitFor({timeout:60000});
 check(await choice.inputValue()===saved,'Reload restores persisted policy; unsaved selection did not persist');
 const after=await(await context.request.get(base+'/api/v1/admin/limits?month=2026-11',{headers})).json();
 check(JSON.stringify(before.limits)===JSON.stringify(after.limits),'Production limits unchanged across UI switch test');
 check(report.unexpected_mutations.length===0,'Browser performed no API mutations');
 check(report.page_errors.length===0,'No uncaught browser errors');
 report.status='passed';report.saved_allocation_mode=saved;
} catch(error){report.status='failed';report.error=String(error);throw error;}
finally{report.completed_at=new Date().toISOString();await writeFile(output,JSON.stringify(report,null,2));await browser.close();console.log(JSON.stringify({status:report.status,checks:report.checks.length,unexpected_mutations:report.unexpected_mutations.length,page_errors:report.page_errors.length}));}
