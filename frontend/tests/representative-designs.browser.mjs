// Current illustrative design artifact; explicitly not preimplementation approval.
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const source=await readFile('../docs/frontend-upgrade/representative-designs.html');
const report={status:'running',scope:'Illustrative Overview/Review/Profile designs created after implementation, no institute data or historical approval claim',sha256:createHash('sha256').update(source).digest('hex'),cases:[]};
await mkdir('../Debug/representative-designs',{recursive:true});
const browser=await chromium.launch();
try{
 for(const width of [390,1440])for(const colorScheme of ['light','dark']){
  const page=await browser.newPage({viewport:{width,height:1000},colorScheme});
  await page.route('**/*',route=>route.fulfill({contentType:'text/html',body:source}));
  await page.goto('http://designs.test/');
  assert.equal(await page.locator('main > section').count(),3);
  assert.match(await page.locator('.notice').innerText(),/created after implementation/);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
  await page.screenshot({path:`../Debug/representative-designs/${width}-${colorScheme}.png`,fullPage:true});
  report.cases.push({width,colorScheme,representativeScreens:3,overflow:false});await page.close();
 }
 report.status='passed';
}catch(error){report.status='failed';report.error=String(error);throw error;}
finally{await browser.close();await writeFile('../docs/frontend-upgrade/representative-designs-verification.json',JSON.stringify(report,null,2));}
