import test from 'node:test';
import assert from 'node:assert/strict';
import { reviewValues, reviewCsv, type ReviewField } from './field-review';

test('Field evidence, OCR corrections, repeated rows and cross-field checks', () => {
  const base: ReviewField = {
    label: 'Net',
    kind: 'amount',
    column: 1,
    minimum: '',
    checked: false,
    correction: '',
  };
  const text = 'Net: 1.025,50 €\nTotal | 920 | 5%\nTotal | 990 | 5%\nDate: 01/02/2026\nMass: 5 kg';
  const fields: ReviewField[] = [
    base,
    { ...base, label: 'Total', minimum: 'Net' },
    { ...base, label: 'Date', kind: 'date' },
    { ...base, label: 'Mass', kind: 'unit' },
    { ...base, label: 'Other' },
  ];
  assert.deepEqual(
    reviewValues(text, fields, true).map((f) => f.issue),
    [null, 'conflict', 'ambiguous', null, 'missing'],
  );
  assert.ok(reviewValues(text, fields, true).every((f) => f.state === 'pending'));
  fields[1]!.checked = true;
  fields[1]!.correction = '999';
  assert.equal(reviewValues(text, fields, true)[1]?.issue, 'rule');
  fields[1]!.correction = '1090.00';
  const row = reviewValues(text, fields, true)[1]!;
  assert.equal(row.state, 'corrected');
  assert.equal(row.evidence[1]?.line, 3);
  assert.equal(
    reviewValues(text, [{ ...base, label: 'Total', column: 2, kind: 'percent' }], false)[0]?.value,
    '5%',
  );
  assert.equal(reviewCsv([['=SUM(A1)', '"']]), `"'=SUM(A1)",""""`);
});

import { caseChange } from './learning';
import { assessReply } from './workflows';
test('Classify corrected answers without calling missing observations failures', () => {
  const first = assessReply('Total 100 EUR', '1090 EUR').pass;
  const second = assessReply('Total 1090 EUR', '1090 EUR').pass;
  assert.equal(caseChange(first, second), 'improved');
  assert.equal(caseChange(second, first), 'regressed');
  assert.equal(caseChange(second, null), 'unknown');
});
import { allocateReferences } from './context-graph';
test('Prefer current notes, remove duplicates and bound reference bytes', () => {
  const a = {
    kind: 'document' as const,
    id: 'a',
    title: 'Cost',
    version: 1,
    source: 'Invoice',
    excerpt: 'Total 1090',
  };
  const b = { ...a, id: 'b', excerpt: 'Total 300' };
  const c = { ...a, id: 'c', excerpt: 'repeat '.repeat(200) };
  const result = allocateReferences([a, b, { ...b, id: 'd' }, c], {
    project: 'p',
    version: 0,
    limit: 300,
    rules: [{ id: 'b', version: 1, mode: 'prefer' }],
  });
  assert.deepEqual(
    result.selected.map((r) => r.id),
    ['b', 'a'],
  );
  assert.equal(result.summary.duplicate, 1);
  assert.equal(result.summary.overflow, 1);
  assert.ok(result.summary.conflict && result.summary.used <= 300);
});

import { compareModels, comparisonKey } from './model-advice';
test('Model guidance compares equivalent observations and treats missing cost as unknown', () => {
  const a = {
    id: 'a',
    config: 'x',
    revision: 1,
    category: 'test',
    project: null,
    language: 'en',
    agent: 'a',
    provider: 'one',
    model: 'a',
    ms: 25,
    state: 'completed',
    input: 12,
    output: 15,
    pass: true,
    requests: 1,
  };
  const b = { ...a, provider: 'two', model: 'b', ms: 5, pass: false };
  const records = [
    a,
    b,
    { ...b, revision: 2, pass: true },
    { ...b, config: 'other', pass: true },
    { ...b, agent: 'other', pass: true },
    { ...a, provider: 'deterministic', model: null },
  ];
  const key = comparisonKey(a);
  assert.equal(compareModels(records, key, 'quality', {}).suggested, 'one/a');
  assert.equal(compareModels(records, key, 'speed', {}).suggested, null);
  assert.equal(compareModels(records, key, 'cost', {}).suggested, null);
  const rates = { 'one/a': { input: '0', output: '2' }, 'two/b': { input: '2', output: '3' } };
  assert.equal(compareModels(records, key, 'cost', rates).suggested, 'one/a');
  assert.equal(compareModels([a, { ...b, output: null }], key, 'cost', rates).suggested, null);
  assert.equal(compareModels([a, { ...b, pass: true }], key, 'quality', {}).suggested, null);
});

import { blueprint, blueprintExport, portableBlueprint, blueprintSteps } from './blueprint';
test('Portable blueprints contain no copied text, local bindings or activation', () => {
  const first = {
    role: 'Private',
    prompt: 'Read $input',
    review: false,
    manual: false,
    independent: false,
    expect: '',
  };
  const draft = blueprint.parse({
    name: 'Internal',
    description: 'Local only',
    topic: 'documents',
    cap: 3,
    format: 'text',
    steps: [first, { ...first, review: true, source: 1 }],
  });
  const portable = portableBlueprint(draft);
  assert.doesNotMatch(JSON.stringify(portable), /Private|Internal|Read|Local/);
  assert.equal(blueprintExport.safeParse({ ...portable, activate: true }).success, false);
  assert.equal(
    blueprintExport.safeParse({ ...portable, steps: [{ ...portable.steps[0], source: 1 }, portable.steps[1]] })
      .success,
    false,
  );
  assert.match(blueprintSteps(draft, ['a', 'b'], 'new value')![0]!.prompt, /new value/);
});

test('Typed blueprint inputs reject missing fields, invalid dates and nested expansion',()=>{
 const first={role:'Check',prompt:'Check $input and $value1',expect:'',manual:false,independent:false,review:false};
 const template=blueprint.parse({name:'Reviews',description:'Review the record',topic:'documents',format:'text',cap:4,parameters:[{type:'date',required:true}],steps:[first,{...first,when:'total',otherwise:'Check date $value1'}]});
 assert.equal(blueprintSteps(template,['a','b'],'x',[]),undefined);
 assert.equal(blueprintSteps(template,['a','b'],'x',['2026-02-29']),undefined);
 const result=blueprintSteps(template,['a','b'],'$value1',['2028-02-29']);
 assert.match(result![0]!.prompt,/\$value1 and 2028-02-29/);
 assert.equal(result![1]!.otherwise,'Check date 2028-02-29');
 assert.doesNotMatch(JSON.stringify(portableBlueprint(template)),/Check|total|2028/);
});

import {progressSignal,repeatedFailure} from './progress-signal';
import type {TaskSnapshot} from './contracts';
test('progress warnings distinguish human review, retries, silence and confirmed loops',()=>{
  const event:TaskSnapshot['events'][number]={id:1,kind:'started',attemptNumber:1,createdAt:new Date(0).toISOString(),failure:null};
  const events=[event];
  assert.equal(progressSignal({events,state:'running'},119999),undefined);
  assert.equal(progressSignal({events,state:'running'},120000),'quiet');
  assert.equal(progressSignal({events,state:'waiting_dependencies'},300000),'dependency');
  assert.equal(progressSignal({events,state:'awaiting_approval'},360000),undefined);
  assert.equal(progressSignal({events:[{...event,kind:'failed',failure:'no_progress'}],state:'failed'},100),'stopped');
  assert.equal(repeatedFailure(['execution_error'],'execution_error'),true);
  assert.equal(repeatedFailure(['interrupted'],'interrupted'),false);
});

import { acceptsResult } from './verification';
test('typed acceptance and independent decisions fail closed',()=>{
 const rule='@json {"required":["id"],"dates":["date"],"sum":{"parts":["net","tax"],"total":"gross"},"sources":"refs"}';
 const data={id:1,date:'2024-02-29',net:100,tax:21,gross:121,refs:['p. 1']};
 assert.ok(acceptsResult(JSON.stringify(data),rule));
 for(const change of [{gross:120},{date:'2023-02-29'},{id:null},{refs:[]},{tax:'21'}])assert.ok(!acceptsResult(JSON.stringify({...data,...change}),rule));
 const review=JSON.stringify({verdict:'accept',reason:'Recalculated',evidence:['1']});
 assert.ok(!acceptsResult(review,'@review'));
 assert.ok(acceptsResult(review,'@review',true));
 assert.ok(!acceptsResult(review.replace('accept','correct'),'@review',true));
 assert.ok(!acceptsResult('accept','@review',true));
 assert.ok(!acceptsResult('12 EUR','@exact 2 EUR'));
});

import {chooseObservedModel} from './model-advice';
test('observed routing needs comparable pairs, preserves quality, respects pricing and manual mode',()=>{
 const rows=['1','2','3'].flatMap(caseId=>['a','b'].map(model=>({model,caseId,pass:true,tokens:5,ms:model==='b'?20:40})));
 const route=(mode:'manual'|'speed'|'quality'|'cost'|'balanced',samples=rows)=>chooseObservedModel('a',{mode,candidate:'b'},samples).model;
 assert.equal(route('speed'),'b');
 assert.equal(route('manual'),'a');
 assert.equal(route('cost'),'a');
 assert.equal(route('balanced'),'a');
 assert.equal(route('speed',rows.slice(1)),'a');
 assert.equal(chooseObservedModel('a',{mode:'balanced',candidate:'b',currentRate:2,candidateRate:1},rows).model,'b');
 rows[1]!.pass=false;
 assert.equal(route('speed'),'a');
});

import { portableCase, studioTool } from './studio-tools';
test('Portable criteria validate before import and never attach provenance or execute', () => {
  const sample = {category:'Receipt',prompt:'Read amount',evidence:'Invoice line',expected:'@exact 23 EUR'};
  const valid = (patch:object) => portableCase.safeParse({version:1,sample:{...sample,...patch}}).success;
  assert.ok(valid({}));
  for(const expected of ['@review','@json {}','@regex (a+)+','@trial {"calls":[]}'])assert.ok(!valid({expected}));
  assert.ok(!valid({skill:crypto.randomUUID()}));
  assert.ok(assessReply('23 EUR','@regex ^[0-9][0-9] EUR$').pass);
  assert.ok(!assessReply('23 EUR.','@exact 23 EUR').pass);
  assert.ok(assessReply('{"total":23}','@json {"equals":{"total":23}}').pass);
  const item=()=>({id:crypto.randomUUID(),revision:1});
  const run={action:'runCases',agent:crypto.randomUUID(),id:crypto.randomUUID(),cases:Array.from({length:12},item),confirm:true};
  assert.ok(studioTool.safeParse(run).success);
  for(const patch of [{requestCap:0},{requestCap:49},{parallelism:5},{cases:[...run.cases,item()]}])assert.ok(!studioTool.safeParse({...run,...patch}).success);
});

import {matchesStep,type Condition} from './conditions';

test('Invoice paths, unknown inputs and unchanged legacy matching',()=>{
  const status:Condition={mode:'and',rules:[{type:'text',path:'',op:'equals',value:'VALIDATED'}]};
  assert.equal(matchesStep({condition:status},'NOT VALIDATED'),false);
  assert.equal(matchesStep({when:'validated'},'NOT VALIDATED'),true);
  assert.equal(matchesStep({condition:status},'VALIDATED',true),undefined);
  const condition:Condition={mode:'and',rules:[
    {type:'number',path:'bill.amount',op:'greaterThan',value:'0'},
    {type:'boolean',path:'ok',op:'booleanEquals',value:'true'},
  ]};
  for(const input of ['{}','{','{"bill":{"amount":null},"ok":true}','{"bill":{"amount":"2"},"ok":true}'])
    assert.equal(matchesStep({condition},input),undefined);
  assert.equal(matchesStep({condition},'{"bill":{"amount":2},"ok":true}'),true);
  assert.equal(matchesStep({condition},'{"bill":{"amount":2},"ok":false}'),false);
  assert.equal(matchesStep({condition:{...condition,mode:'or'}},'{"bill":{"amount":2},"ok":false}'),true);
});

import {reviewedPackage,inspectPackage} from './blueprint';
test('Portable instructions keep conditions and strip bindings, reject tampering',async()=>{
  const step={role:'Editor',prompt:'Compare $input',expect:'',review:false,manual:false,independent:false};
  const item=await reviewedPackage({name:'Review',description:'Reconcile',topic:'documents',cap:6,format:'text',
    steps:[step,{...step,when:'confirmed',skill:{id:crypto.randomUUID(),version:3}}]},crypto.randomUUID(),2);
  const info=await inspectPackage(JSON.parse(JSON.stringify(item)));
  assert.equal(info.local.steps[1]?.skill,undefined);
  assert.equal(info.requirements[1],3);
  assert.equal(info.local.steps[1]?.when,'confirmed');
  item.payload.definition.cap=48;
  await assert.rejects(inspectPackage(item));
});

test('Structured amounts, currencies, enumerations and bounded line items',()=>{
  const rule='@json {"types":{"total":"number"},"ranges":{"total":[0,121]},"enums":{"status":["paid","due"]},"currencies":["unit"],"rows":{"field":"lines","required":["id","net"]}}';
  const base={total:120.99,unit:'EUR',status:'paid',lines:[{id:1,net:100}]};
  assert.ok(acceptsResult(JSON.stringify(base),rule));
  for(const delta of [{unit:'XYZ'},{lines:[]},{lines:[{net:0}]},{total:122},{total:'11'},{status:'ok'}])
    assert.equal(acceptsResult(JSON.stringify({...base,...delta}),rule),false);
  assert.equal(acceptsResult('{}','@json {"types":{}}'),false);
});

test('Synthetic label benchmark checks contradictory and ambiguous evidence',()=>{
  const cases=[
    ['electricity','Total','Total: 1.090,50 €','1.090,50 €',null],
    ['gas','Total','Total: −43,20 EUR','−43,20 EUR',null],
    ['order','Net','Net | 19.99 USD | 2','19.99 USD',null],
    ['contract','Date','Date: 2028-02-29','2028-02-29',null],
    ['support','Ticket','Ticket: A17','A17',null],
    ['ledger','Total','Total: ($240.00)','($240.00)',null],
    ['report','Total','Prior: 10\nTotal: 20\nTotal: 20','20',null],
    ['multilingual','금액','금액：₩12000','₩12000',null],
    ['OCR','Total','Total: 1O90','1O90','ambiguous'],
    ['conflict','Total','Total: 100\nTotal: 101','','conflict'],
    ['missing','Total','Tax: 100','','missing'],
    ['currency','Total','Total: USD 42 EUR','USD 42 EUR','ambiguous'],
  ] as const;
  for(const [name,label,text,value,issue] of cases){
    const row=reviewValues(text,[{label,kind:label==='Date'?'date':label==='Ticket'?'text':'amount',column:1,minimum:'',checked:false,correction:''}],name==='OCR')[0]!;
    assert.deepEqual([row.value,row.issue],[value,issue],name);
    if(issue)assert.equal(row.state,'pending');
  }
});

import {validReviewAmounts} from './field-review';
test('Minimums survive grouped amounts, pasted corrections and explicit currencies',()=>{
  const base:ReviewField={label:'Base',kind:'amount',column:1,minimum:'',checked:true,correction:''};
  for(const sep of [' ', '\u00a0', '\u202f', '.']){
    const number=(n:number)=>[n,'000','000,00 €'].join(sep);
    for(const n of [1,2,3])for(const correction of ['',number(n)]){
      const fields=reviewValues('Base: '+number(2)+'\nTotal: '+number(correction?3:n),
        [base,{...base,label:'Total',minimum:'Base',correction}],false);
      assert.equal(fields[1]?.issue,n<2?'rule':null);
      assert.equal(validReviewAmounts(fields),n>=2);
    }
  }
  for(const unit of ['EUR','USD','₩']){
    const rows=reviewValues('Base: 99 €\nTotal: 100 '+unit,[base,{...base,label:'Total',minimum:'Base'}],false);
    assert.equal(rows[1]?.issue,unit==='EUR'?null:'rule');
  }
});

import {buildProcess,inspectRoute,type Brief} from './factory';
test('Work orders isolate the expected result and pause before a proposed repair',()=>{
  const b:Brief={name:'Tax',topic:'software',goal:'Check tax',target:'121',roles:['Read','Compare','Review'],
    inspect:'Trace',confirm:'Explain',repair:'Correct',report:'Report'};
  const process=buildProcess(b)!;
  assert.ok(process);
  const [first,second,last]=process.steps;
  assert.ok(!first!.prompt.includes('121'));
  assert.ok(second!.review && last!.review);
  for(const [sample,result] of [['{"result":121}','primary'],['{"result":79}','otherwise'],['{"result":"121"}','blocked'],['{}','blocked']] as const)
    assert.equal(inspectRoute(second!,sample,first!),result);
  for(const target of ['','1e20','--1','Infinity'])assert.equal(buildProcess({...b,target}),undefined);
});

import {starterCases} from './factory';
test('Sample replies check the route independently of approval and execution',()=>{
  const plan=buildProcess({name:'Test',goal:'Check',target:'57',topic:'documents',
    inspect:'Read',repair:'Fix',confirm:'Explain',report:'Report',roles:['A','B','C']})!;
  const [first,step]=plan.steps;
  const cases=starterCases(step!);
  assert.deepEqual(cases.map(c=>inspectRoute(step!,c.reply,first!)),['primary','otherwise','blocked']);
  assert.equal(inspectRoute({...step!,otherwise:undefined},cases[1]!.reply,first!),'stopped');
  assert.equal(inspectRoute(step!,cases[0]!.reply,{...first!,expect:'@exact 57'}),'blocked');
});

import {scenarioFile} from './factory';
test('Test files carry sample replies only and bound every row',()=>{
  const row={reply:'{"amount":42}',expected:'primary'};
  const valid=(cases:unknown[])=>scenarioFile.safeParse({version:1,cases}).success;
  assert.ok(valid([row]));
  for(const rows of [[],Array(13).fill(row),[{...row,reply:' '}],[{...row,reply:'a'.repeat(4001)}],
    [{...row,expected:'authorize'}],[{...row,agent:'someone'}]])assert.equal(valid(rows),false);
});

import {comparePlans} from './factory';
test('The draft comparison highlights changing approval and spend controls',()=>{
  const base=buildProcess({name:'Test',goal:'Check',target:'57',topic:'documents',
    inspect:'Read',repair:'Fix',confirm:'Explain',report:'Report',roles:['A','B','C']})!;
  const draft=structuredClone(base);
  assert.deepEqual(comparePlans(base,draft),[]);
  draft.cap++;
  draft.steps[1]!.review=false;
  draft.steps[2]!.prompt='Rewrite';
  assert.deepEqual(comparePlans(base,draft).map(c=>[c.key,c.risk]),[['cap',true],['review',true],['prompt',false]]);
});

import {suggestAgents} from './factory';
test('Suggest an independent reviewer without losing a required skill',()=>{
  const step={role:'Check',prompt:'Compare',expect:'',review:true,manual:false,independent:false};
  const steps=[step,{...step,independent:true}];
  assert.deepEqual(suggestAgents(steps,[['a'],['a','b']]),['a','b']);
  assert.equal(suggestAgents(steps,[['a'],['a']]),undefined);
  assert.equal(suggestAgents(steps,[[],['a']]),undefined);
});

test('Resolve adjacent currency cells and split thousands before saving or reusing an amount',()=>{
  const base:ReviewField={label:'Base',kind:'amount',column:1,minimum:'',checked:true,correction:''};
  const total={...base,label:'Total',minimum:'Base'};
  for(const gap of ['  ','   ','|',';','\t']){
    const text='Base: 100'+gap+'EUR\nTotal: 121'+gap+'USD';
    const rows=reviewValues(text,[base,total],false);
    assert.equal(rows[0]?.issue,'ambiguous');
    assert.equal(validReviewAmounts(rows.map(r=>({...r,issue:null,amountReviewed:undefined}))),false);
    assert.equal(reviewValues(text,[{...base,correction:'100 EUR'},{...total,correction:'121 USD'}],false)[1]?.issue,'rule');
    assert.equal(validReviewAmounts(reviewValues(text.replace('USD','EUR'),[{...base,correction:'100 EUR'},{...total,correction:'121 EUR'}],false)),true);
  }
  assert.equal(reviewValues('Base: 1    200 EUR\nTotal: 400 EUR',[base,total],false)[0]?.issue,'ambiguous');
  assert.equal(validReviewAmounts(reviewValues('Base: Item | 123 EUR | 5%',[{...base,column:2}],false)),true);
});

import {portableId} from './factory';
test('Saved package identity survives reloads and separates independent copies',async()=>{
  const id=crypto.randomUUID();
  const result=await portableId(id);
  assert.notEqual(result,id);
  assert.equal(await portableId(id),result);
  assert.notEqual(await portableId(crypto.randomUUID()),result);
});

test('Try a second reviewer when the first one prevents a legal assignment',()=>{
  const read={role:'Read',prompt:'Read',expect:'',review:false,manual:false,independent:false};
  const check={...read,review:true,independent:true};
  for(const last of [['a','c'],['c','a']]){
    const choice=suggestAgents([read,check,check],[['a','b'],['a','b'],last])!;
    assert.equal(choice[2],'c');
    assert.equal(new Set(choice).size,3);
  }
  assert.equal(suggestAgents([read,check,check],[['a','b'],['a','b'],['a','b']]),undefined);
});

import {numericReply} from './factory';
test('The simulator serializes decimals and leading zeroes exactly as the route lab',()=>{
  assert.equal(numericReply('000121.00'),'{"result":121}');
  assert.equal(numericReply('-000.75'),'{"result":-0.75}');
  for(const value of ['','1.0000000000000001','9007199254740992','null','12e3'])
    assert.equal(numericReply(value),undefined);
});
