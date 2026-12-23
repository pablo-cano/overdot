import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { attachedContext } from './artifacts';

async function context(texts:string[], prompt:string) {
  const pages=texts.map((text,i)=>({id:'doc',number:i+1,text,ocrLanguage:i===1?'es':null}));
  const query={from:()=>query,leftJoin:()=>query,where:()=>Object.assign([{id:'doc',format:'pdf',filename:'sample.pdf'}],{orderBy:()=>pages})};
  const [result]=await attachedContext({select:()=>query} as unknown as Parameters<typeof attachedContext>[0],'owner',{projectId:'project'},['doc'],prompt);
  assert.ok(result);
  return result;
}

const detail=Array.from({length:42},(_,i)=>'Suministro '+(i+1)+' · Energía activa y potencia contratada.').join('\n');
const total='Importe total a pagar 123,45 EUR';
for(const end of [true,false]) for(const question of ['¿Cuál es el importe total de la factura?','¿Cuál es el importe total?','¿Qué importe total aparece en la factura?']){
  test(question+' end='+end,async()=>{
    const result=await context([['FACTURA DE ELECTRICIDAD',...(end?[detail,total]:[total,detail])].join('\n')],question);
    assert.ok(result?.excerpt.includes(total));
    assert.ok(result.excerpt.length<=1500);
  });
}
test('keep page metadata and bound the entire excerpt',async()=>{
  const result=await context(['Subtotal 1.200,50','Report\n'+detail+'\nFinal balance 2,304.10','',detail,detail,detail],'final balance');
  assert.ok(result?.excerpt.includes('Final balance 2,304.10'));
  assert.deepEqual(result.ocrPages,[2]);
  assert.deepEqual(result.unreadable,[3]);
  assert.deepEqual(result.omitted,[6]);
  assert.ok(result.excerpt.length<=1500);
});
