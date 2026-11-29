import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import ts from 'typescript';
const source=await readFile(new URL('../src/leave-session-label.ts',import.meta.url),'utf8');
const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext}}).outputText;
const {leaveSessionLabel}=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));
test('full day and supported half-day sessions are explicit without changing their values',()=>{
 assert.equal(leaveSessionLabel('FULL_DAY'),'Full day');
 assert.equal(leaveSessionLabel('AM'),'Half day - morning (AM)');
 assert.equal(leaveSessionLabel('PM'),'Half day - afternoon (PM)');
});
test('unknown and missing sessions are not mislabelled full days',()=>{
 assert.equal(leaveSessionLabel(''),'Session not reported');
 assert.equal(leaveSessionLabel('OTHER_SESSION'),'Other Session');
});
