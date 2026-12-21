'use client';

import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { compareAtlas, type AtlasInput } from '@overdot/core';
import { Camera, Shape, type Point } from './cadra';
import { Button } from '../ui/button';

export default function Depth({input}:{input:AtlasInput}){
  const [yaw,turn]=useState(24);
  const t=useTranslations();
  const data=compareAtlas(input,useLocale());
  const camera=Camera({id:'atlas',fov:36,target:[0,1.35,0]});
  const angle=yaw*Math.PI/180;
  const focal=145/Math.tan(camera.fov*Math.PI/360);
  function project([x,y,z]:Point){
    const u=x*Math.cos(angle)-z*Math.sin(angle);
    const v=z*Math.cos(angle)+x*Math.sin(angle);
    const h=y-camera.target[1];
    const scale=focal/(7-v*Math.cos(.32)-h*Math.sin(.32));
    return [260+scale*u,135-scale*(h*Math.cos(.32)-v*Math.sin(.32))];
  }
  const boxes=([-1.35,1.35] as const).map((x,i)=>Shape({id:i?'B':'A',transform:{
    position:[x,0,0],rotation:[0,0,0],scale:[1.35,2.7*input[2*i]!/input[2*i+1]!,1.35]
  }}));
  return <section className="grid gap-3 rounded-xl border p-3" data-depth="">
    <svg viewBox="0 0 520 300" role="img" aria-label={'A '+data.a+'% · B '+data.b+'%'} className="w-full">
      {[-2,-1,0,1,2].flatMap(k=>[<line key={'x'+k} x1={project([k,0,-2])[0]} y1={project([k,0,-2])[1]} x2={project([k,0,2])[0]} y2={project([k,0,2])[1]} stroke="currentColor" opacity=".12"/>,
        <line key={'z'+k} x1={project([-2,0,k])[0]} y1={project([-2,0,k])[1]} x2={project([2,0,k])[0]} y2={project([2,0,k])[1]} stroke="currentColor" opacity=".12"/>])}
      {(yaw<0?[...boxes].reverse():boxes).map(({id,transform})=>{
        const x=transform.position[0],h=transform.scale[1];
        const pts=[0,h].flatMap(y=>[[-1,-1],[1,-1],[1,1],[-1,1]].map(([u,v])=>project([x+u!*transform.scale[0]/2,y,v!*transform.scale[2]/2])));
        const [cx,cy]=project([x,h+.55,0]);
        return <g key={id}>
          {h>0&&[yaw>0?[1,2,6,5]:[0,3,7,4],[2,3,7,6],[4,5,6,7]].map((face,i)=>
            <polygon key={i} points={face.map(n=>pts[n]!.join(',')).join(' ')} fill={(id==='A'?['#116554','#0c8976','#53cbb0']:['#584099','#8060da','#b4a0f4'])[i]}/>)}
          <text x={cx} y={cy} fill="currentColor" textAnchor="middle" fontWeight="600" fontSize="18">{id} · {id==='A'?data.a:data.b}%</text>
        </g>;
      })}
    </svg>
    <div className="flex flex-wrap justify-center gap-2">
      {[-1,0,1].map(n=><Button variant="outline" type="button" key={n} disabled={n!==0&&yaw*n>=35} onClick={()=>turn(n?Math.max(-35,Math.min(35,yaw+10*n)):0)}>
        {t(n<0?'Visual.left':n?'Visual.rightView':'Visual.front')}
      </Button>)}
    </div>
    <p className="text-xs text-muted-foreground">{t('Visual.perspective')}</p>
  </section>;
}
