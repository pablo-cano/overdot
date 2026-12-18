import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    id:'/',name:'Overdot',short_name:'Overdot',start_url:'/workspace',scope:'/',display:'standalone',
    background_color:'#141414',theme_color:'#141414',icons:[
      {src:'/overdot-192.png',sizes:'192x192',type:'image/png',purpose:'any'},
      {src:'/overdot-512.png',sizes:'512x512',type:'image/png',purpose:'any'},
      {src:'/overdot-512.png',sizes:'512x512',type:'image/png',purpose:'maskable'},
    ],
  };
}
