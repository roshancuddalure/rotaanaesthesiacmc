import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import ts from 'typescript';
const compile=source=>ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const url=source=>'data:text/javascript;base64,'+Buffer.from(compile(source)).toString('base64');
const uiSource=await readFile(new URL('../src/ui.ts',import.meta.url),'utf8');
const uiUrl=url(uiSource),ui=await import(uiUrl);
const load=async path=>import(url((await readFile(new URL(path,import.meta.url),'utf8')).replace('"./ui"',JSON.stringify(uiUrl))));
const proposal=await load('../src/proposal-fairness.ts');
const ot=await load('../src/ot-calendar-model.ts');
const known={'1ST_CALL':'1st Call','2ND_CALL':'2nd Call','3RD_CALL':'3rd Call','4TH_CALL':'4th Call','CO_4TH_CALL':'Co 4th Call','5TH_CALL':'5th Call','CO_1ST_CALL':'Co 1st Call'};
test('seven known levels use the same canonical presentation in shared UI and OT labels',()=>{
 for(const [code,label]of Object.entries(known)){
  assert.equal(ui.callLevelDisplayLabel(code),label);
  assert.equal(ui.codeLabel(code),label);
  assert.equal(ot.levelLabel(code),label);
 }
});
test('unknown, alias and prototype-shaped stored codes remain exact in the call formatter',()=>{
 for(const code of ['FUTURE_CALL_LEVEL','constructor','toString','1ST_CALL_PG_2025','DM_PDF','1st_call',' <future> '])assert.equal(ui.callLevelDisplayLabel(code),code);
 assert.equal(ui.callLevelDisplayLabel(null),'Unassigned');
 assert.equal(ui.callLevelDisplayLabel(undefined,'Not reported'),'Not reported');
 assert.equal(ui.callLevelDisplayLabel('','No call level'),'No call level');
});
test('proposal labels share canonical wording and escape unknown returned codes',()=>{
 const payload=Object.freeze({allocation_mode:'equal_counts',status:'within_target',changed:0,after:[{call_level:'CO_4TH_CALL',members:2,minimum:1,maximum:2,gap:1},{call_level:'FUTURE_<script>',members:2,minimum:1,maximum:2,gap:1}]});
 const before=JSON.stringify(payload),html=proposal.proposalFairnessReview(payload);
 assert.match(html,/Co 4th Call/);assert.doesNotMatch(html,/CO 4TH CALL/);
 assert.match(html,/FUTURE_&lt;script&gt;/);assert.doesNotMatch(html,/<script>/);
 assert.equal(JSON.stringify(payload),before);
});
test('candidate modules remain syntactically valid TypeScript',async()=>{
 for(const file of ['ui','main','member-workspace','member-profile','proposal-fairness','extra-duty','ot-calendar-model','rota-rules','rota-intelligence']){
  const source=await readFile(new URL(`../src/${file}.ts`,import.meta.url),'utf8');
  const result=ts.transpileModule(source,{reportDiagnostics:true,compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}});
  assert.deepEqual(result.diagnostics?.filter(d=>d.category===ts.DiagnosticCategory.Error).map(d=>d.messageText),[],file);
 }
});
