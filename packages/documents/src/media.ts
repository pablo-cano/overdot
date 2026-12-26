import { tmpdir } from 'node:os';
import { execFile } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { artifactLimits, mediaLimits, pdfLimits, wavSamples, type Locale, type StillImageFormat } from '@overdot/core';

const run=promisify(execFile);
const decoder=new TextDecoder('utf-8',{fatal:true});
const invalidText=/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/gu;
export const cleanExtract=(text:string,max:number)=>text.replace(invalidText,'').trim().slice(0,max);

function singlePng(data:Buffer){
  if(!data.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) return false;
  let offset=8;
  for(let n=0;n<8192&&offset+12<=data.length;n++){
    const size=data.readUInt32BE(offset),kind=data.toString('ascii',offset+4,offset+8);
    if(size>data.length-offset-12 || (n===0&&kind!=='IHDR') || ['acTL','fcTL','fdAT'].includes(kind)) return false;
    offset+=size+12;
    if(kind==='IEND') return !size&&offset===data.length;
  }
  return false;
}

export async function normalizeImage(format:StillImageFormat, bytes:Uint8Array) {
  const data=Buffer.from(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  if(!data.length || data.length>artifactLimits.bytes || (format==='png'?!singlePng(data):data[0]!==255||data[1]!==216||data[2]!==255||data.at(-2)!==255||data.at(-1)!==217)) return undefined;
  try {
    const {default:sharp}=await import('sharp');
    const source=sharp(data,{limitInputPixels:mediaLimits.imagePixels,failOn:'warning',pages:1});
    const info=await source.metadata();
    if(info.format!==format || !info.width || !info.height || info.width>mediaLimits.imageSide || info.height>mediaLimits.imageSide || (info.pages??1)!==1) return undefined;
    const output=await source.rotate().resize({width:1400,height:1400,fit:'inside',withoutEnlargement:true}).flatten({background:'white'}).jpeg({quality:78,progressive:false}).timeout({seconds:3}).toBuffer();
    if(output.length<=mediaLimits.visualBytes) return output;
  } catch { return undefined; }
}

export const inspectWave=(bytes:Uint8Array)=>wavSamples(bytes)!==undefined;

function path(value:string|undefined,fallback:string) {
  if(value&&!/^\/[A-Za-z0-9._/-]+$/u.test(value)) throw new Error('Review OCR tool location.');
  return value??fallback;
}

export async function recognizePages(bytes:Uint8Array,format:'pdf'|StillImageFormat,pages:number[],language:Locale, signal:AbortSignal) {
  if(!pages.length || pages.length>mediaLimits.ocrPages || pages.some((page)=>!Number.isInteger(page)||page<1||page>pdfLimits.pages)) throw new Error('OCR page budget exceeded.');
  const directory=await mkdtemp(tmpdir() + '/overdot-ocr-');
  const execute=async (binary:string,args:string[],maxBuffer:number,fileSize:number) => (await run('/usr/bin/prlimit',[
    '--as=536870912','--cpu=6','--nofile=64',`--fsize=${fileSize}`,'--core=0','--',binary,...args,
  ],{cwd:directory,env:{PATH:'/usr/bin:/bin',HOME:directory,LC_ALL:'C.UTF-8',OMP_THREAD_LIMIT:'1',NODE_ENV:'production',
    ...(process.env.OVERDOT_OCR_LIBRARY_PATH?{LD_LIBRARY_PATH:path(process.env.OVERDOT_OCR_LIBRARY_PATH,'')}:{}),
  },encoding:'buffer',maxBuffer,signal,killSignal:'SIGKILL'})).stdout;
  try {
    const input=join(directory,format==='pdf'?'source.pdf':'source.jpg');
    const image=format==='pdf'?null:await normalizeImage(format,bytes);
    if(format!=='pdf'&&!image) throw new Error('OCR image rejected.');
    await writeFile(input,image??bytes,{flag:'wx',mode:0o600});
    const result: {number:number;text:string}[]=[];
    for(const number of pages){
      signal.throwIfAborted();
      const target=join(directory,`page-${number}`);
      if(format==='pdf') await execute('/usr/bin/pdftoppm',['-f',String(number),'-l',String(number),'-scale-to','2100','-gray','-singlefile',input,target],4096,6_000_000);
      const trained=path(process.env.OVERDOT_OCR_DATA,'/usr/share/tesseract-ocr/5/tessdata');
      const read=async(lang:string)=>cleanExtract(decoder.decode(await execute(path(process.env.OVERDOT_OCR_BINARY,'/usr/bin/tesseract'),
        [format==='pdf'?`${target}.pgm`:input,'stdout','--tessdata-dir',trained,'-l',lang,'--psm','6'],32_000,0)),pdfLimits.pageText);
      let text=await read({en:'eng',es:'spa',fr:'fra',it:'ita',de:'deu',ko:'kor'}[language]);
      if(format==="pdf"&&language==="ko"&&/^.{1,48}$/u.test(text)&&/[가-힣]/u.test(text)){
        const original=text;
        try{
          await execute('/usr/bin/pdftoppm',['-f',String(number),'-l',String(number),'-scale-to','1500','-gray','-singlefile',input,target],4096,6_000_000);
          const alternate=await read('kor');
          if(alternate.replace(/[가-힣]/gu,'_')===original.replace(/[가-힣]/gu,'_'))text=alternate;
        }catch{signal.throwIfAborted()}
      }
      if(language!=='en'&&/^[0-9 /\n]+$/u.test(text)&&/\d{4}/u.test(text)&&!text.includes('\n')){
        const digits=await read('eng').catch(()=>text);
        signal.throwIfAborted();
        if(/^\d{4,}(?: +\d{4,})+$/u.test(digits)&&digits.split(/ +/u).length===text.split(/ +/u).length)text=digits;
      }
      result.push({number,text});
    }
    return result;
  } finally { await rm(directory,{force:true,recursive:true}); }
}
