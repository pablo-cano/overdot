import type { Frame } from './story';
import { createDrawing, outputFrameCount, sampleTimes } from './mografy';

export async function makeMovie(frames:Frame[],signal:AbortSignal,progress:(value:number)=>void) {
  const format=['video/webm;codecs=vp8','video/webm','video/mp4'].find(f=>MediaRecorder.isTypeSupported(f));
  if(!format || frames.length<1 || frames.length>5 || signal.aborted || document.hidden)throw new Error();
  const canvas=document.createElement('canvas');
  canvas.width=1280;
  canvas.height=720;
  const c=canvas.getContext('2d',{alpha:false})!;
  const {draw,reset}=createDrawing(c,1280,720);
  const fps=24;
  const total=outputFrameCount(frames.length*4,fps);
  function paint(k:number) {
    const time=sampleTimes(k,fps,1)[0]!;
    const index=Math.min(frames.length-1,Math.floor(time/4));
    const frame=frames[index]!;
    const entry=Math.min(1,(time-4*index)*2);
    reset();
    draw.background('#f5f6f5');
    draw.fill('#ffffff');
    draw.rect(52,116,1176,484,32);
    draw.fill('#181b21');
    c.font='bold 31px sans-serif';
    draw.text('overdot   /   Atlas',60,77);
    c.textAlign='right';
    draw.text((index+1)+' / '+frames.length,1212,77);
    c.textAlign='left';
    c.font='bold 24px sans-serif';
    draw.fill('#506060');
    draw.text(frame.label??'',94,180,1080);
    c.font='bold 43px sans-serif';
    draw.fill('#17191c');
    draw.text(frame.title,94,251,1070);
    frame.metrics?.forEach(({count,total,percent},j)=>{
      const y=325+j*90;
      draw.fill('#222629');
      c.font='bold 29px sans-serif';
      draw.text((j?'B':'A')+'  '+count+'/'+total,94,y,208);
      draw.text(percent+'%',1030,y,151);
      draw.fill('#eeeef2');
      draw.rect(330,y-27,650,32,14);
      draw.fill(j?'#8060da':'#0c8976');
      draw.rect(330,y-27,650*(count/total)*(1-(1-entry)**3),32,14);
      if(frame.marker && j && entry===1){
        draw.fill('#e27922');
        draw.circle(330+650*(count-.5)/total,y-11,23);
      }
    });
    let y=frame.metrics?498:340;
    c.font='29px sans-serif';
    draw.fill('#35383e');
    for(const sentence of frame.text.split('\n')){
      let line='';
      for(const token of sentence.split(/(?<=\s)/u)){
        if(c.measureText(line+token).width>1050 && line){draw.text(line,94,y,1060);y+=40;line='';}
        line+=token;
      }
      draw.text(line,94,y,1060);
      y+=40;
    }
    draw.fill('#d9dce1');draw.rect(60,657,1160,8,4);
    draw.fill('#15171b');draw.rect(60,657,1160*(k+1)/total,8,4);
  }
  paint(0);
  const stream=canvas.captureStream(fps);
  try{
    const recorder=new MediaRecorder(stream,{mimeType:format,videoBitsPerSecond:2400000});
    const chunks:Blob[]=[];
    return await new Promise<Blob>((resolve,reject)=>{
      let request=0;
      const cleanup=()=>{
        cancelAnimationFrame(request);
        document.removeEventListener('visibilitychange',abort);
        signal.removeEventListener('abort',abort);
      };
      function abort(){
        cleanup();
        reject(new Error());
        if(recorder.state!=='inactive')recorder.stop();
      }
      recorder.ondataavailable=event=>{if(event.data.size)chunks.push(event.data);};
      recorder.onerror=abort;
      recorder.onstop=()=>{
        cleanup();
        if(chunks.length)resolve(new Blob(chunks,{type:format.split(';')[0]}));
        else reject(new Error());
      };
      recorder.start();
      document.addEventListener('visibilitychange',abort);
      signal.addEventListener('abort',abort);
      const start=performance.now();
      let previous=-1;
      let lastPaint=start;
      function tick(now:number){
        try{
          if(now-lastPaint>1000){abort();return;}
          const k=Math.max(0,Math.floor((now-start)*fps/1000));
          if(k>=total){recorder.stop();return;}
          if(k!==previous){lastPaint=now;paint(k);progress(Math.floor(k*100/total));previous=k;}
          request=requestAnimationFrame(tick);
        }catch{abort();}
      }
      request=requestAnimationFrame(tick);
    });
  }finally{stream.getTracks().forEach(track=>track.stop());}
}
