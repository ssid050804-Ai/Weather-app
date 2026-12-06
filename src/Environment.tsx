import {useEffect,useRef,useState} from 'react';
import {worldImage,type WorldId,type Atmosphere} from './worlds';
import type {WeatherData} from './weather';
import './environment.css';

export function Environment({world,atmosphere,motion,data,shakePulse=false}:{world:WorldId;atmosphere:Atmosphere;motion:boolean;data:WeatherData|null;shakePulse?:boolean}){
  const [layers,setLayers]=useState({current:world,previous:world}),[visible,setVisible]=useState(!document.hidden);
  const canvas=useRef<HTMLCanvasElement>(null);
  useEffect(()=>{const onVisibility=()=>setVisible(!document.hidden);document.addEventListener('visibilitychange',onVisibility);return()=>document.removeEventListener('visibilitychange',onVisibility);},[]);
  useEffect(()=>{let active=true;const img=new Image();img.src=worldImage(world);const ready=()=>{if(active)setLayers(old=>old.current===world?old:{previous:old.current,current:world});};if(img.complete&&img.naturalWidth)ready();else img.onload=ready;return()=>{active=false;img.onload=null;};},[world]);
  // The weather world is intentionally always alive while the app is open.
  // `motion` remains a styling hint for focus/reduced-motion surfaces, but the
  // atmospheric canvas itself must not silently freeze.
  const animated=visible&&motion;
  const wind=Math.max(.3,Math.min(1.8,(data?.current.windspeed??9)/18));
  useEffect(()=>{
    const node=canvas.current,ctx=node?.getContext('2d');if(!node||!ctx)return;
    let width=0,height=0,frame=0,last=0,time=0;
    const resize=new ResizeObserver(()=>{const r=node.getBoundingClientRect();width=r.width;height=r.height;const ratio=Math.min(devicePixelRatio||1,1.5);node.width=width*ratio;node.height=height*ratio;ctx.setTransform(ratio,0,0,ratio,0,0);});resize.observe(node);
    const rand=(i:number)=>{const v=Math.sin(i*127.1+311.7)*43758.5453;return v-Math.floor(v);};
    const code=data?.current.weathercode;
    const rain=layers.current==='rain'&&code!==45&&code!==48,snow=layers.current==='winter',night=layers.current==='night';
    const fog=layers.current==='rain'&&(code===45||code===48);
    const clearDay=layers.current==='spring',partlyCloudy=layers.current==='summer',overcast=layers.current==='autumn';
    const constrained=navigator.hardwareConcurrency<=4||(navigator as Navigator&{connection?:{saveData:boolean}}).connection?.saveData;
    // Every weather world gets its own live layer: rain, snow and stars, plus
    // drifting fog, pollen, sunlit motes and wind-carried autumn leaves.
    let count=Math.round((rain?100:snow?48:night?24:fog?16:clearDay?26:partlyCloudy?18:overcast?28:0)*(constrained?.55:1));
    if(atmosphere==='mist')count=Math.round(count*.6);
    const draw=(now:number)=>{
      frame=requestAnimationFrame(draw);if(now-last<30)return;
      time+=Math.min((now-last)/1000,.05);last=now;ctx.clearRect(0,0,width,height);
      for(let i=0;i<count;i++){
        const depth=.3+rand(i+90)*.7;
        const driftRate=rain?.6:snow?.048:overcast?.062:clearDay?.026:fog?.012:.018;
        const y=night?rand(i+1)*height*.58:partlyCloudy?rand(i+1)*height*.72+Math.sin(time*.38+i*2)*18:(((rand(i+1)+time*driftRate*depth)%1.15)-.1)*height;
        const x=((rand(i+40)+time*(rain?-.055:night?0:overcast?-.018:.009)*wind*depth+100)%1)*width+(night?0:Math.sin(time*.7+i)*8);
        ctx.globalAlpha=night?.14+Math.abs(Math.sin(time*.5+i))*.45:rain?.1+depth*.22:fog?.04+depth*.1:.2+depth*.42;
        if(rain){ctx.strokeStyle='#dfedf0';ctx.lineWidth=depth;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x-5*wind*depth,y+22*depth);ctx.stroke();}
        else if(fog){ctx.fillStyle='#e7f3f0';ctx.beginPath();ctx.arc(x,y,5+12*depth,0,Math.PI*2);ctx.fill();}
        else if(snow||night||partlyCloudy){ctx.fillStyle=snow?'#fff':night?'#dbe9fc':'#ffeac0';ctx.beginPath();ctx.arc(x,y,(snow?2.1:night?1:1.4)*depth,0,Math.PI*2);ctx.fill();}
        else{ctx.save();ctx.translate(x,y);ctx.rotate(time*(overcast?1.15:.6)+i);ctx.fillStyle=clearDay?['#ffe0ed','#fff2f3','#f4b7c5'][i%3]:['#dca350','#b86628','#edc76f'][i%3];ctx.beginPath();ctx.ellipse(0,0,(overcast?5:4)*depth,2*depth*(.4+Math.abs(Math.sin(time+i))),0,0,Math.PI*2);ctx.fill();ctx.restore();}
      }
      ctx.globalAlpha=1;
    };
    if(animated)frame=requestAnimationFrame(draw);
    return()=>{cancelAnimationFrame(frame);resize.disconnect();ctx.clearRect(0,0,node.width,node.height);};
  },[layers.current,animated,wind,atmosphere,data?.current.weathercode]);
  return <div style={{'--wind-seconds':`${8/Math.sqrt(wind)}s`} as React.CSSProperties} className={`environment world-${layers.current} tone-${atmosphere} ${animated?'':'environment-still'} ${shakePulse?'weather-shake':''}`} aria-hidden="true">
    <div className="world-stage">
      <img className={`world-image world-previous ${layers.previous!==layers.current?'has-new-weather':''}`} src={worldImage(layers.previous)} alt=""/>
      <img key={layers.current} className="world-image world-arriving" src={worldImage(layers.current)} alt="" fetchPriority="high"/>
      <div className="world-foliage" key={`foliage-${layers.current}`}><img src={worldImage(layers.current)} alt=""/></div>
      <div className="world-clouds clouds-far"/><div className="world-clouds clouds-near"/>
      <div className="world-mist mist-back"/><div className="world-mist mist-front"/>
      <div className="world-reflection"/><div className="world-light"/><div className="world-aurora"/>
      <div className="world-grass grass-back"/><div className="world-grass grass-front"/>
      <canvas ref={canvas}/>
    </div>
    <div className="world-tint"/><div className="world-shade"/>
  </div>;
}
