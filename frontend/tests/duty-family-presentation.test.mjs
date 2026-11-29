import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import ts from 'typescript';
const compile=s=>ts.transpileModule(s,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const url=s=>'data:text/javascript;base64,'+Buffer.from(compile(s)).toString('base64');
const uiUrl=url(await readFile(new URL('../src/ui.ts',import.meta.url),'utf8'));
const source=await readFile(new URL('../src/duty-family-presentation.ts',import.meta.url),'utf8');
const family=await import(url(source.replace('"./ui"',JSON.stringify(uiUrl))));
test('all current duty dictionary entries have their exact stated presentation family',async()=>{
 const dictionary=await readFile(new URL('../../backend/app/domain/duty_types.py',import.meta.url),'utf8');
 const entries=[...dictionary.matchAll(/duty_type\("([A-Z0-9_]+)", "[^"]+", "([a-z_]+)"/g)];
 assert.equal(entries.length,51);
 for(const [,code,group]of entries)assert.equal(family.dutyFamily(code),group,code);
 assert.equal(family.dutyFamily('MAIN_SHIFT'),'shift');
 assert.equal(family.dutyFamily('RC_PAC_SR'),'pac');
});
test('unknown codes never inherit a guessed family or unsafe markup',()=>{
 for(const code of ['MAIN_FUTURE','constructor','__proto__','main_1st_24hr',null])assert.equal(family.dutyFamily(code),null);
 assert.equal(family.dutyFamilyLabel('FUTURE_<script>'),'<span class="duty-family-label" data-duty-family="unknown">FUTURE_&lt;script&gt;</span>');
 assert.match(family.dutyFamilyLabel('PAC','Returned <PAC> label'),/Returned &lt;PAC&gt; label/);
});
test('legend is stable, unique, filtered and explicitly independent of safety',()=>{
 const forward=['PAC','RC_PAC_SR','MAIN_1ST_24HR'], reverse=forward.toReversed?.()??[...forward].reverse();
 assert.equal(family.dutyFamilyKey(forward),family.dutyFamilyKey(reverse));
 const html=family.dutyFamilyKey(forward);
 assert.equal((html.match(/<li>/g)||[]).length,2);
 assert.match(html,/do not indicate eligibility, assignment or safety/);
 assert.equal(family.dutyFamilyKey(['FUTURE']), '');
 assert.equal((family.dutyFamilyKey().match(/<li>/g)||[]).length,14);
});
