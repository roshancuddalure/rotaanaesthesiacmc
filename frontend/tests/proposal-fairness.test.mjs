import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import ts from 'typescript';
const source=await readFile(new URL('../src/proposal-fairness.ts',import.meta.url),'utf8');
const compiled=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2021}}).outputText;
const uiSource=await readFile(new URL('../src/ui.ts',import.meta.url),'utf8');
const uiCompiled=ts.transpileModule(uiSource,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2021}}).outputText;
const uiUrl='data:text/javascript;base64,'+Buffer.from(uiCompiled).toString('base64');
const rewritten=compiled.replaceAll('"./ui"',JSON.stringify(uiUrl));
const {proposalFairnessReview}=await import(`data:text/javascript;base64,${Buffer.from(rewritten).toString('base64')}`);
const value=()=>({allocation_mode:'equal_counts',status:'review_needed',changed:3,
 after:[{call_level:'4TH_CALL',members:4,minimum:1,maximum:12,gap:11,adjusted_gap:0.5}],warnings:[]});

test('large raw gap is visible and never presented as a completed equal-count target',()=>{
 const html=proposalFairnessReview(value());
 assert.match(html,/Further balance review needed/);
 assert.match(html,/data-label="Minimum">1</);
 assert.match(html,/data-label="Maximum">12</);
 assert.match(html,/data-label="Raw gap">11</);
 assert.doesNotMatch(html,/Selected count target met/);
});
test('availability explains unequal raw counts and reports the adjusted gap separately',()=>{
 const html=proposalFairnessReview({...value(),allocation_mode:'availability',status:'within_target'});
 assert.match(html,/Availability-based allocation/);
 assert.match(html,/raw duty counts can differ by more than two/);
 assert.match(html,/Adjusted gap">0.5</);
 assert.match(html,/Choose Equal counts in Admin settings/);
});
test('server warnings and call labels cannot inject markup into the review',()=>{
 const data=value(); data.after[0].call_level='<img src=x onerror=alert(1)>';data.warnings=['<script>bad()</script>'];
 const html=proposalFairnessReview(data);
 assert.doesNotMatch(html,/<script>|<img/);
 assert.match(html,/&lt;script&gt;/);
 assert.equal(proposalFairnessReview(), '');
});

test('proposal graphics disclose their scope and retain exact accessible data',()=>{
 const html=proposalFairnessReview(value());
 assert.match(html,/Proposed plan · not saved/);
 assert.match(html,/Largest raw count gap<\/dt><dd>11</);
 assert.match(html,/1–12/);
 assert.match(html,/4 people · gap 11/);
 assert.match(html,/saved-rota comparison is not included/);
 assert.match(html,/not every person's distribution/);
});

test('missing or invalid fairness measurements are never shown as zero',()=>{
 const empty=proposalFairnessReview({...value(),after:[]});
 assert.match(empty,/Largest raw count gap<\/dt><dd>Not reported</);
 assert.match(empty,/No call-level fairness measurements/);
 const data=value(); data.after[0].maximum=NaN;
 const html=proposalFairnessReview(data);
 assert.doesNotMatch(html,/width:(?:NaN|Infinity)/);
 assert.match(html,/People in reported levels<\/dt><dd>Not reported</);
 const partial=value(); partial.after.push({call_level:'1ST_CALL',members:2,minimum:1,maximum:4,gap:NaN});
 assert.match(proposalFairnessReview(partial),/Largest raw count gap<\/dt><dd>Not reported</);
 const missingMembers=value(); missingMembers.after[0].members=NaN;
 assert.doesNotMatch(proposalFairnessReview(missingMembers),/left:100%;width:1100%/);
});


test('unknown policies are not labelled equal-count or certified within target',()=>{
 const html=proposalFairnessReview({...value(),allocation_mode:'future_policy',status:'within_target'});
 assert.match(html,/Allocation policy not reported/);
 assert.match(html,/Check the saved Admin setting/);
 assert.doesNotMatch(html,/Equal-count allocation|Server reports the selected count target met/);
});

test('inconsistent or negative counts retain source values without a summary success claim',()=>{
 for(const row of [
  {members:4,minimum:1,maximum:12,gap:1},
  {members:-1,minimum:1,maximum:2,gap:1},
  {members:4,minimum:-1,maximum:2,gap:3},
  {members:0,minimum:0,maximum:0,gap:0},
 ]) {
  const data={...value(),status:'within_target',after:[{call_level:'4TH_CALL',...row}]};
  const html=proposalFairnessReview(data);
  assert.match(html,/measurements are missing or inconsistent/);
  assert.match(html,/Largest raw count gap<\/dt><dd>Not reported/);
  assert.doesNotMatch(html,/Server reports the selected count target met/);
  assert.doesNotMatch(html,/<i style=/);
 }
});

test('equal-count target badge cannot contradict a reported raw gap above two',()=>{
 const html=proposalFairnessReview({...value(),status:'within_target'});
 assert.doesNotMatch(html,/Server reports the selected count target met/);
 assert.match(html,/Raw gap\">11</);
 const valid=proposalFairnessReview({...value(),status:'within_target',after:[{call_level:'4TH_CALL',members:4,minimum:10,maximum:12,gap:2}]});
 assert.match(valid,/Server reports the selected count target met in this draft/);
});
