'use client';

import bash from 'highlight.js/lib/languages/bash';
import javascript from 'highlight.js/lib/languages/javascript';
import json from 'highlight.js/lib/languages/json';
import python from 'highlight.js/lib/languages/python';
import sql from 'highlight.js/lib/languages/sql';
import typescript from 'highlight.js/lib/languages/typescript';
import { createLowlight } from 'lowlight';
import { Copy } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useMemo,useState } from 'react';
import { Button } from '@/components/ui/button';

const highlighter=createLowlight({bash,javascript,json,python,sql,typescript});
highlighter.registerAlias({bash:['sh','shell'],javascript:['js'],typescript:['ts'],python:['py']});
type Token=ReturnType<typeof highlighter.highlight>['children'][number];
const styles:Record<string,string>={
  'hljs-keyword':'font-semibold text-brand-accent','hljs-literal':'font-semibold text-brand-accent','hljs-string':'text-primary','hljs-attr':'text-brand-accent',
  'hljs-number':'font-medium text-brand-accent','hljs-comment':'italic text-muted-foreground','hljs-built_in':'font-medium text-primary','hljs-title':'font-semibold text-primary',
};
function inlineTokens(nodes:Token[]){
  return nodes.map((node,index)=>node.type==='text'?node.value:node.type==='element'&&node.tagName==='span'?<span key={index} className={Array.isArray(node.properties.className)?node.properties.className.map((key)=>styles[String(key)]??'').join(' '):undefined}>{inlineTokens(node.children)}</span>:null);
}

export function CodeBlock({text,language}:{text:string;language:string}){
  const t=useTranslations('Chat'),[status,setStatus]=useState<'copied'|'copyFailed'>();
  const body=useMemo(()=>{
    if(!highlighter.registered(language)||text.length>3600||text.split('\n').length>180)return text;
    try{return inlineTokens(highlighter.highlight(language,text).children);}
    catch{return text;}
  },[text,language]);
  async function copy(){
    try{await navigator.clipboard.writeText(text);setStatus('copied');}
    catch{setStatus('copyFailed');}
  }
  return <div dir="ltr" className="min-w-0 overflow-hidden rounded-lg border border-border bg-sidebar">
    <div className="flex flex-wrap items-center justify-between gap-1 border-b bg-card px-2 py-1"><span className="font-mono text-xs text-muted-foreground">{language||t('codeBlock')}</span>
      <Button type="button" size="sm" variant="ghost" onClick={()=>void copy()}><Copy aria-hidden="true"/>{t('copyCode')}</Button></div>
    <pre aria-label={t('codeBlock')} tabIndex={0} className="max-h-96 overflow-auto p-3 text-xs leading-5"><code className="!bg-transparent !px-0">{body}</code></pre>
    {status&&<p role="status" className="px-2 pb-2 text-xs text-muted-foreground">{t(status)}</p>}
  </div>;
}
