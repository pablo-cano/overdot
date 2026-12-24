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

const heading = 'CÓMO LEER SU FACTURA · El importe total de la factura figura al pie de página.';
for (const question of ['¿Cuál es el importe total de la factura?', '¿Cuál es el importe total?', '¿Qué importe total aparece en la factura?']) {
  for (const competing of ['', 'Importe total de la factura anterior 96,70 EUR', 'Subtotal del periodo 96,70 EUR',
    'Importe total a pagar 96,70 EUR', 'Precio de energía 0,15 EUR/kWh']) {
    test(question + ' with heading and ' + competing, async () => {
      const text = [heading, competing, detail, total].join('\n');
      const result = await context([text],question);
      assert.ok(result.excerpt.includes(total));
      assert.ok(result.excerpt.includes(heading));
      assert.ok(result.excerpt.includes(competing));
      assert.ok(result.excerpt.length <= 1500);
      assert.equal(result.fragments?.length, 2);
      assert.equal(result.excerpt, result.fragments.map(f => '[p. 1] ' + text.slice(f.start,f.end)).join('\n[…]\n'));
    });
  }
}

test('multilingual tables with OCR preserve physical page numbers and offsets', async () => {
  const pages = ['Total due', 'Gesamtbetrag', 'Montant total', 'Importo totale'].map((label,i) =>
    '  ' + label + ' — 🧾\n' + 'Article\tRef.\n'.repeat(180) + label + '\t' + (150+i) + ' EUR');
  const result = await context(pages, 'Total due Gesamtbetrag Montant total Importo totale');
  assert.deepEqual(result.ocrPages,[2]);
  assert.ok(result.excerpt.length <= 1500);
  for (const [index,text] of pages.entries()) {
    assert.ok(result.excerpt.includes(text.split('\n').at(-1)!));
    for (const f of result.fragments!.filter(f=>f.page === index+1))
      assert.ok(result.excerpt.includes('[p. ' + f.page + '] ' + text.slice(f.start,f.end)));
  }
});

test('a short Korean query keeps both invoice totals', async () => {
  const result = await context(['합계 15,000원\n' + detail + '\n합계 27,000원'],'합계');
  assert.ok(result.excerpt.includes('합계 15,000원'));
  assert.ok(result.excerpt.includes('합계 27,000원'));
});
