'use client';

import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Film, Download } from 'lucide-react';
import { Button } from '../ui/button';
import type { Frame } from './story';

export function FilmButton({frames,version}:{frames:Frame[];version:number}){
  const t=useTranslations();
  const controller=useRef<AbortController|null>(null);
  const [movie,set]=useState<{url:string;extension:string}>();
  const [progress,report]=useState<number>();
  const [failed,fail]=useState(false);
  useEffect(()=>()=>{controller.current?.abort();if(movie)URL.revokeObjectURL(movie.url);},[movie]);
  async function render(){
    if(controller.current)return;
    const job=controller.current=new AbortController();
    fail(false);
    report(0);
    try{
      const {makeMovie}=await import('./movie');
      const file=await makeMovie(frames,job.signal,report);
      if(!job.signal.aborted)set({url:URL.createObjectURL(file),extension:file.type==='video/mp4'?'mp4':'webm'});
    }catch{if(!job.signal.aborted)fail(true);}
    finally{controller.current=null;report(undefined);}
  }
  return <div className="grid gap-2">
    {movie?<Button asChild variant="outline"><a data-movie-file="" href={movie.url} download={'Atlas-'+version+'.'+movie.extension}><Download/>{t('Visual.saveVideo')}</a></Button>:
      <Button data-film="" type="button" className="h-auto min-h-9 whitespace-normal" variant="outline" onClick={()=>progress===undefined?render():controller.current?.abort()}>
        <Film/>{progress===undefined?t('Visual.video'):t('Visual.cancel')+' · '+progress+'%'}
      </Button>}
    {progress!==undefined&&<p role="status">{t('Visual.stay')}</p>}
    {failed&&<p role="alert">{t('Visual.failed')}</p>}
  </div>;
}
