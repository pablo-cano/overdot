import { maxTaskAttempts, artifactMedia, idSchema, isStillImage, pdfPageSchema, wavSamples } from '@overdot/core';
import { webConfig } from '@overdot/core/config';
import { normalizeImage } from '@overdot/documents';
import { filesFor } from '@/server/files';
import { apiError, json, withWorkspace } from '@/server/http';

type Params = { params: Promise<{ fileId: string }> };
let activeImagePreviews=0;

function media(bytes:Uint8Array,mime:'image/jpeg'|'audio/wav'){
  return new Response(Uint8Array.from(bytes),{headers:{'Content-Type':mime,'Content-Length':String(bytes.byteLength),
    'Cache-Control':'private, no-store','Content-Security-Policy':"sandbox; default-src 'none'",'X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin'},
  });
}

export function GET(request: Request, { params }: Params) {
  return withWorkspace(request, async (_, ownerId) => {
    const id = idSchema.safeParse((await params).fileId);
    if (!id.success) return apiError('notFound');
    const files=filesFor(ownerId);
    const query=new URL(request.url).searchParams;
    if (query.has('evidence')) {
      const subject = idSchema.safeParse(query.get('evidence'));
      const number = Number(query.get('attempt'));
      if (!subject.success || (query.has('attempt') && (!Number.isInteger(number) || number < 1 || number > maxTaskAttempts)))
        return apiError('invalid');
      const result = await files.evidence(id.data, { lane: number ? 'task' : 'turn', id: subject.data, number });
      return result ? json(result) : apiError('notFound');
    }
    const raw=query.get('page');
    if (query.get('preview')==='1' && raw!==null) {
      const number=pdfPageSchema.safeParse(/^\d{1,2}$/u.test(raw)?Number(raw):0);
      if (!number.success) return apiError('invalid');
      const page=await files.pdfPage(id.data,number.data);
      return page?json({content:page.text||null,page:page.number,pages:page.pages,imageOnly:page.imageOnly,ocrLanguage:page.ocrLanguage}):apiError('notFound');
    }
    const file = await files.read(id.data);
    if (!file) return apiError('notFound');
    if (query.get('preview') === '1') return json({ content: file.excerpt });
    if(query.get('media')==='1'){
      if(file.metadata.format==='wav'&&wavSamples(file.bytes))return media(file.bytes,'audio/wav');
      if(!isStillImage(file.metadata.format))return apiError('notFound');
      if(activeImagePreviews>=2)return apiError('busy');
      activeImagePreviews++;
      try{const jpg=await normalizeImage(file.metadata.format,file.bytes);return jpg?media(jpg,'image/jpeg'):apiError('invalid');}
      finally{activeImagePreviews--;}
    }
    const type = artifactMedia[file.metadata.format];
    return new Response(Uint8Array.from(file.bytes), { headers: {
      'Content-Type': type.mime, 'Content-Length': String(file.metadata.bytes),
      'Content-Disposition': `attachment; filename="overdot-${file.metadata.id}.${type.extension}"; filename*=UTF-8''${encodeURIComponent(file.metadata.filename).replace(/['()*]/gu, (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`)}`,
      'Cache-Control': 'private, no-store', 'Content-Security-Policy': "sandbox; default-src 'none'", 'X-Content-Type-Options': 'nosniff',
    } });
  });
}

export function DELETE(request: Request, { params }: Params) {
  if (request.headers.get('origin') !== webConfig().origin) return apiError('forbidden');
  return withWorkspace(request, async (_, ownerId) => {
    const id = idSchema.safeParse((await params).fileId);
    if (!id.success || !await filesFor(ownerId).remove(id.data)) return apiError('notFound');
    return json({ id: id.data });
  });
}
