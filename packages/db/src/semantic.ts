const families = [
  'iva vat tax taxes impuesto impuestos steuer imposta impots 부가세',
  'oferta ofertas cotizar presupuesto presupuestos cotizacion quote quotation quotes proposal preventivo devis angebot 견적',
  'importe importes cantidad amount amounts montant betrag 금액',
  'incidencia incidencias incident incidents issue issues averia averias tickets störung 사고',
  'plazo tiempo tardamos duracion délai response respond respuesta contestar contestamos atender soon antwort 응답',
  'grave graves critica criticas critical urgent urgente',
  'factura facturas invoice invoices facture rechnung fattura 송장',
  'peticiones consultas llamadas requests limite limit tope',
  'reunion reuniones meetings meeting reunions besprechung riunione 회의',
  'archivo archivos documentos documento file files document documents fichier datei 파일',
  'renovaciones renovacion renewals retencion fidelidad retention',
  'acceder acceden entrar inicio sesion login signin sign connexion zugang 로그인',
  'proveedor proveedores vendor vendors supplier suppliers',
  'reembolso reembolsos devuelven reintegro refund reimbursement reimbursed',
  'tren ferroviario train bahn treno 기차',
  'viaje viajes trip travel voyage reise',
  'revision aprobacion aprobar approve approvals reviewers visto',
  'usuario usuarios user users utilisateur utente benutzer 사용자',
  'cliente clientes customer customers client clients kunde kunden cliente clienti 고객',
  'periodo mensual monthly month mes mensuel monat mese 월간',
  'habilidad habilidades skills skill competence competenze',
];
const norm = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const concepts = new Map(
  families.flatMap((f, i) =>
    norm(f)
      .split(' ')
      .map((w) => [w, i] as const),
  ),
);
const features = (text: string) =>
  new Set((norm(text).match(/[\p{L}\d]+/gu) ?? []).flatMap((w) => (concepts.has(w) ? [concepts.get(w)!] : [])));
export function relevantFact(prompt:string,title:string,excerpt:string){
  const q=norm(prompt), text=norm(title+' '+excerpt);
  if(!/[?？¿]/u.test(prompt)||q.includes(norm(title)))return true;
  const check=(asks:RegExp,has:RegExp)=>!asks.test(q)||has.test(text);
  if(!check(/\b(?:cuanto cuesta|precio|coste|how much|price|costs?|combien coute|preis|quanto costa)\b|가격/u, /[$€£¥₩]|\b(?:eur|usd|gbp|euros?|dollars?|gratis|free|gratuit|precio|tarifa|coste|costo|price|fee|kostenlos|kosten|prezzo|cost)\b|무료/u))return false;
  if(!check(/\b(?:cuant[ao]s|how many|combien de|wie viele|quanti|quante|aforo|capacity)\b|몇\s/u,/\d|\b(?:un[ao]?|dos|tres|cuatro|cinco|seis|siete|eight|one|two|three|four|five|six|seven|varios|muchos|ninguna?)\b/u))return false;
  const day=q.match(/\b(?:lunes|martes|miercoles|jueves|viernes|sabado|domingo|monday|tuesday|wednesday|thursday|friday|saturday|sunday)s?\b/u);
  if(day&&/abiert|cerrad|apertur|open|closed|horario/u.test(q)&&!/(?:horario|abre|cier|abiert|cerrad|open|closed|diario|daily|weekdays|todos los dias)/u.test(text))return false;
  const who=q.match(/\b(?:quien|quienes|who|wer|qui|chi)\s+(\p{L}{4,})/u);
  if(who&&!/^(?:debe|puede|tiene|should|will|would|must|pueden)$/u.test(who[1]!)&&!text.includes(who[1]!.slice(0,4))&&!/\b(?:responsable|encargad[oa]|owner|contact|responsible|manager|leitung)\b/u.test(text))return false;
  return true;
}
export function passage(text: string, terms: string[], prompt: string) {
  const wanted = features(prompt);
  const tokens = terms.map(norm);
  let position = 0,
    best = -1;
  const words = [...text.matchAll(/[\p{L}\p{M}\d]+/gu)]
    .map((m) => ({ offset: m.index, word: norm(m[0]) }))
    .filter(({ word }) => tokens.includes(word) || wanted.has(concepts.get(word) ?? -1));
  let right = 0,
    score = 0;
  const counts = new Map<string, number>();
  const weight = (word: string) => (tokens.includes(word) ? 2 : 1);
  for (const { offset, word } of words) {
    while (right < words.length && words[right]!.offset < offset + 600) {
      const token = words[right++]!.word;
      const count = counts.get(token) ?? 0;
      if (!count) score += weight(token);
      counts.set(token, count + 1);
    }
    if (score > best) {
      best = score;
      position = offset;
    }
    const left = counts.get(word)! - 1;
    if (!left) score -= weight(word);
    counts.set(word, left);
  }
  const start = Math.max(0, position - 150);
  return text.slice(start, start + 800).replace(/\p{Cs}/gu, '');
}

export const embeddingModel = () => process.env.OVERDOT_EMBEDDING_MODEL || 'multilingual-e5-small';
export async function embed(texts: string[], timeout = 1800) {
  const port = Number(process.env.OVERDOT_EMBEDDING_PORT);
  if (!Number.isInteger(port) || port < 1 || port > 65535 || !texts.length) return [];
  const response = await fetch('http://127.0.0.1:' + port + '/v1/embeddings', {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(timeout),
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      model: embeddingModel(),
      input: texts,
    }),
  });
  if (!response.ok || !response.body) return [];
  const reader = response.body.getReader();
  const chunks: Buffer[] = [];
  let size = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > 4_000_000) {
      await reader.cancel();
      return [];
    }
    chunks.push(Buffer.from(value));
  }
  const data = JSON.parse(Buffer.concat(chunks).toString('utf8')).data as { index: number; embedding: number[] }[];
  if (!Array.isArray(data) || data.length !== texts.length) return [];
  const vectors = data
    .sort((a, b) => a.index - b.index)
    .map(({ index, embedding: v }, i) => {
      if (i !== index || !Array.isArray(v) || v.length < 2 || v.length > 4096 || !v.every(Number.isFinite))
        throw Error('Invalid vector');
      const length = Math.hypot(...v);
      if (!length || !Number.isFinite(length)) throw Error('Invalid norm');
      return v.map((x) => x / length);
    });
  const [query, ...rest] = vectors;
  if (!query || rest.some((v) => v.length !== query.length)) return [];
  return vectors;
}
async function embeddings(prompt: string, texts: string[]) {
  const [query, ...rest] = await embed(['query: ' + prompt, ...texts.map((t) => 'passage: ' + t)]);
  if (!query) return [];
  return rest.map((v) => v.reduce((sum, n, i) => sum + n * query[i]!, 0));
}

export async function hybrid<T extends { id: string; body: string; title: string; digest?: string | null }>(
  prompt: string,
  terms: string[],
  lexical: T[],
  recent: T[],
  indexed?: { row: T; excerpt: string; score: number }[],
) {
  const rows = [...new Map([...lexical, ...recent].map((v) => [v.id, v])).values()];
  const query = features(prompt);
  const chunks = rows.flatMap((row) => {
    const snippet = passage(row.body, terms, prompt);
    return [
      ...new Set([
        snippet,
        ...(process.env.OVERDOT_EMBEDDING_PORT && row.body.length > 800
          ? Array.from({ length: Math.ceil(row.body.length / 700) }, (_, i) =>
              row.body.slice(i * 700, i * 700 + 800).replace(/\p{Cs}/gu, ''),
            )
          : []),
      ]),
    ].map((excerpt) => ({ row, excerpt }));
  });
  const batch = chunks.slice(0, 96);
  const scores = indexed
    ? []
    : await embeddings(
        prompt,
        batch.map(({ row, excerpt }) => row.title + ' ' + excerpt),
      ).catch(() => []);
  const minimum = Number(process.env.OVERDOT_EMBEDDING_MINIMUM ?? 0.83);
  const semantic = chunks
    .map(({ row, excerpt }, i) => {
      const words = features(row.title + ' ' + excerpt);
      const shared = [...query].filter((w) => words.has(w)).length;
      const sparse =
        shared >= 2 || (shared === 1 && query.size === 1 && terms.length === 1)
          ? shared / Math.sqrt(query.size * words.size)
          : 0;
      const cosine = scores[i] ?? -1;
      return { row, excerpt, score: Math.max(sparse, cosine >= Math.max(0.5, minimum) ? cosine : 0) };
    })
    .concat(indexed ?? [])
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score);
  const ranked = new Map<string, { row: T; excerpt: string; score: number }>();
  for (const [rank, row] of lexical.entries())
    ranked.set(row.id, { row, excerpt: passage(row.body, terms, prompt), score: 1 / (61 + rank) });
  const seen = new Set<string>();
  for (const { row, excerpt } of semantic) {
    if (seen.has(row.id)) continue;
    const hit = ranked.get(row.id);
    ranked.set(row.id, { row, excerpt: hit?.excerpt ?? excerpt, score: (hit?.score ?? 0) + 1 / (61 + seen.size) });
    seen.add(row.id);
    if (seen.size === 10) break;
  }
  return [...ranked.values()]
    .sort((a, b) => b.score - a.score)
    .filter(({row,excerpt})=>relevantFact(prompt,row.title,excerpt))
    .filter(
      (x, i, all) =>
        all.findIndex((y) => y.row.id === x.row.id || (!!x.row.digest && y.row.digest === x.row.digest)) === i,
    )
    .slice(0, 3)
    .map(({ row, excerpt }) => ({ ...row, excerpt }));
}
