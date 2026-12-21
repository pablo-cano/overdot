export function sampleTimes(k:number,fps:number,samples:number):number[];
export function outputFrameCount(duration:number,fps:number):number;
export function createDrawing(c:CanvasRenderingContext2D,width:number,height:number):{
  reset():void;
  draw:{
    background(color:string):void;
    fill(color:string):void;
    text(value:string,x:number,y:number,width?:number):void;
    rect(x:number,y:number,w:number,h:number,r:number):void;
    circle(x:number,y:number,diameter:number):void;
  };
};
