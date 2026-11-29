import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import ts from 'typescript';
const source=await readFile(new URL('../src/proposal-fairness.ts',import.meta.url),'utf8');
const compiled=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2021}}).outputText;
const {proposalFairnessReview}=await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`);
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
