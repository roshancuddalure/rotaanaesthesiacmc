import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import ts from 'typescript';
const source=await readFile(new URL('../src/review-presentation.ts',import.meta.url),'utf8');
const output=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2021}}).outputText.replace(/import \{ esc \} from '.\/ui';/,`const esc=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));`);
const {reviewState,reportedSafetyCount,reviewStatusKey,unitDistribution}=await import(`data:text/javascript;base64,${Buffer.from(output).toString('base64')}`);
test('review decisions match across row/detail states and do not infer unknown severity',()=>{
 assert.equal(reviewState({accepted:true,severity:'warning'}).label,'Accepted');
 assert.equal(reviewState({severity:'error'}).label,'Hard Blocked');
 assert.equal(reviewState({severity:'warning'}).label,'Needs Review');
 assert.deepEqual(reviewState({severity:'future'}),{label:'Review required',tone:''});
});
test('missing and invalid safety measurements remain distinct from real zero',()=>{
 for(const value of [undefined,null,NaN,Infinity,-1])assert.equal(reportedSafetyCount(value),'Not reported');
 assert.equal(reportedSafetyCount(0),'0');assert.equal(reportedSafetyCount(12),'12');
});
test('distribution uses proportional widths without an eight-percent floor or HTML injection',()=>{
 const html=unitDistribution([{unit:'<img src=x>',count:1},{unit:'Largest',count:100},{unit:'Zero',count:0}]);
 assert.match(html,/width:1%/);assert.match(html,/width:100%/);assert.match(html,/width:0%/);
 assert.doesNotMatch(html,/<img/);assert.match(html,/aria-hidden="true"/);assert.match(html,/not per-person fairness/);
});
test('status key explains accepted, open and excluded independently of colour',()=>{
 const html=reviewStatusKey();assert.match(html,/does not certify every safety check/);assert.match(html,/excluded slot is a separate state/);
});
