import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { estimateUSD, remaining } from './cost';

const usage = {calls:1,inputTokens:1000,cachedInputTokens:250,outputTokens:100,reasoningTokens:null};
const rates = {input:'2',cached:'0,40',output:'10'};
test('use the smaller remaining allowance',()=>assert.equal(remaining([{limit:4,used:1},{limit:10,used:8}]),2));
test('exhausted budget',()=>assert.equal(remaining([{limit:1,used:2}]),0));
test('uncapped budget',()=>assert.equal(remaining([{limit:null,used:2}]),null));
test('cached cost',()=>assert.equal(estimateUSD(usage,1,rates),0.0026));
test('multiple calls',()=>assert.equal(estimateUSD({...usage,calls:2},2,rates),null));
test('unknown tokens',()=>assert.equal(estimateUSD({...usage,inputTokens:null},1,rates),null));
test('invalid cache',()=>assert.equal(estimateUSD({...usage,cachedInputTokens:1001},1,rates),null));
test('flat rate',()=>assert.equal(estimateUSD({...usage,cachedInputTokens:null},1,rates),0.003));
