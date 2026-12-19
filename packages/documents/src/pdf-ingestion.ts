import { tmpdir } from 'node:os';
import { execFile } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { artifactLimits, pdfLimits, pdfExtractionSchema, type PdfExtraction } from '@overdot/core';

const run = promisify(execFile);
const forbidden = new Set(['/A','/AA','/OpenAction','/Annots','/JS','/JavaScript','/Launch','/URI','/SubmitForm','/ImportData','/GoToR','/GoToE','/EmbeddedFile','/EmbeddedFiles','/Filespec','/AF','/AcroForm','/XFA','/RichMedia','/RichMediaContent','/3D','/Movie','/Sound','/Rendition','/Encrypt','/FDecodeParms','/FFilter']);
const decoder = new TextDecoder('utf-8', { fatal: true });
let inspecting = 0;

function passive(value: unknown) {
  const pending: [unknown, number][] = [[value,0]];
  let visited=0;
  while (pending.length) {
    const [item,depth]=pending.pop()!;
    if (++visited>80_000 || depth>70) return false;
    if (typeof item==='string' && forbidden.has(item)) return false;
    if (item && typeof item==='object') {
      for (const [key,child] of Object.entries(item)) {
        if (forbidden.has(key) || (key==='/F' && ('/Filter' in item || '/Length' in item))) return false;
        pending.push([child,depth+1]);
      }
    }
  }
  return true;
}

export function pdfInspectorPath() {
  const configured=process.env.OVERDOT_QPDF_BINARY;
  if (configured && !/^\/[A-Za-z0-9._/-]+$/u.test(configured)) throw new Error('Invalid configured PDF inspector location.');
  return configured ?? '/usr/bin/qpdf';
}

export async function inspectPdf(bytes: Buffer, signal?: AbortSignal): Promise<PdfExtraction | 'busy' | undefined> {
  if (!bytes.length || bytes.length>artifactLimits.bytes || !/^%PDF-(?:1\.[0-7]|2\.0)[\r\n]/u.test(bytes.subarray(0,12).toString('latin1')) || !/%%EOF\s*$/u.test(bytes.subarray(-128).toString('latin1'))) return undefined;
  if (inspecting>=2) return 'busy';
  inspecting++;
  let scratch:string|undefined;
  try {
    const limit=signal ? AbortSignal.any([signal,AbortSignal.timeout(7000)]) : AbortSignal.timeout(7000);
    scratch=await mkdtemp(tmpdir() + '/overdot-pdf-');
    const input=join(scratch,'source.pdf');
    await writeFile(input,bytes,{flag:'wx',mode:0o600});
    const command=async (binary:string,args:string[],maxBuffer:number) => {
      const {stdout,stderr}=await run('/usr/bin/prlimit',['--as=536870912','--cpu=3','--nofile=64','--fsize=0','--core=0','--',binary,...args],{
        cwd:scratch,env:{PATH:'/usr/bin:/bin',HOME:scratch,LANG:'C.UTF-8',LC_ALL:'C.UTF-8',NODE_ENV:'production'},encoding:'buffer',maxBuffer,signal:limit,killSignal:'SIGKILL',
      });
      if (stderr.length) throw new Error('PDF diagnostics rejected.');
      return decoder.decode(stdout);
    };
    const structure=JSON.parse(await command(pdfInspectorPath(),['--json','--json-key=qpdf','--json-key=pages','--json-key=encrypt','--json-stream-data=none',input],1_250_000)) as {
      version?:number; encrypt?:{encrypted?:boolean}; pages?:{pageposfrom1?:number;images?:unknown[]}[]; qpdf?:[{jsonversion?:number;maxobjectid?:number},unknown];
    };
    const size=structure.pages?.length ?? 0;
    if (structure.version!==2 || structure.encrypt?.encrypted!==false || !Array.isArray(structure.pages) || size<1 || size>pdfLimits.pages || structure.qpdf?.[0]?.jsonversion!==2 || !Number.isInteger(structure.qpdf[0].maxobjectid) || structure.qpdf[0].maxobjectid!>25_000 || !passive(structure.qpdf[1])) return undefined;
    if (structure.pages.some((page,i)=>page.pageposfrom1!==i+1)) return undefined;
    const raw=await command('/usr/bin/pdftotext',['-layout','-enc','UTF-8','-f','1','-l',String(size),input,'-'],pdfLimits.pages*8800);
    const separated=raw.split('\f');
    if (separated.length!==size+1 || separated.at(-1)?.trim()) return undefined;
    const pages=separated.slice(0,size).map((text,index) => ({ number:index+1, text:text.replace(/[\u0000-\u0008\u000b\u000e-\u001f\ufffe\uffff]/gu,'').trim().slice(0,pdfLimits.pageText), imageOnly:!text.trim() && (structure.pages?.[index]?.images?.length ?? 0)>0 }));
    return pdfExtractionSchema.parse({ pageCount:size, status:pages.some(({text})=>text) ? 'text' : 'noText', pages });
  } catch { return undefined; }
  finally { if (scratch) await rm(scratch,{recursive:true,force:true}).catch(()=>undefined); inspecting--; }
}
