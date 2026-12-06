import {useEffect,useRef} from 'react';
import {X} from 'lucide-react';
import {worlds,worldImage,type WorldId} from './worlds';
import './world-details.css';

const explanations:Record<WorldId,{meaning:string;sky:string;feel:string}>={
  spring:{meaning:'Clear sky means there are few or no clouds overhead, leaving most of the sky open.',sky:'During the day, direct sunlight reaches the ground. After sunset, an open sky can reveal the Moon and stars.',feel:'Clear does not always mean hot or calm. Temperature, humidity and wind still determine how the weather feels.'},
  summer:{meaning:'Partly cloudy means clouds cover part of the sky, with open patches between them.',sky:'Sunshine and shade alternate as clouds pass. At night, the Moon and stars may appear between cloud banks.',feel:'Clouds alone do not mean rain. Check the hourly precipitation forecast to see whether showers are expected.'},
  autumn:{meaning:'Overcast means a widespread cloud layer covers most or all of the sky.',sky:'Sunlight becomes softer and more diffuse. The Sun or Moon may be hidden behind the cloud layer.',feel:'An overcast sky can stay dry. Rain depends on the type and depth of the clouds, not just how gray the sky looks.'},
  rain:{meaning:'Rain is liquid water falling from clouds and reaching the ground.',sky:'Rain can arrive as brief showers or continue steadily. Dark clouds may accompany it, but rain does not automatically mean thunder.',feel:'Rainfall amount tells you how much water is expected; precipitation probability describes the chance of it occurring.'},
  winter:{meaning:'Snow is precipitation made of ice crystals or snowflakes that remain frozen as they reach the ground.',sky:'Flakes may fall lightly or in heavier bursts. The sky is often cloudy, and distant scenery can become harder to see.',feel:'Whether snow settles depends on ground temperature, air temperature and how intensely it falls.'},
  night:{meaning:'A clear night has little cloud cover after the Sun has set.',sky:'The Moon and stars can be visible, depending on moon phase, haze and nearby lights. The artwork is an illustration, not a view of your exact sky.',feel:'The ground can lose heat under an open sky, so temperatures may fall overnight. Humidity and wind still affect how cool it feels.'},
};

export function WorldDetails({id,onClose}:{id:WorldId;onClose:()=>void}){
  const dialog=useRef<HTMLDialogElement>(null);
  const world=worlds.find(item=>item.id===id)!;
  const info=explanations[id];
  useEffect(()=>{
    const node=dialog.current;
    if(!node)return;
    node.show();
    const onKey=(e:KeyboardEvent)=>{if(e.key==='Escape'){e.preventDefault();onClose();}};
    window.addEventListener('keydown',onKey);
    return()=>{window.removeEventListener('keydown',onKey);node.close();};
  },[]);
  return <dialog ref={dialog} className="world-details" aria-labelledby="world-detail-title">
    <img className="world-details-art" src={worldImage(id)} alt=""/>
    <div className="world-details-scroll">
      <header><span>EXPLORE THE WEATHER</span><button autoFocus type="button" onClick={onClose} aria-label="Close weather explanation"><X size={22}/></button></header>
      <div className="world-details-title"><p>{world.eyebrow}</p><h2 id="world-detail-title">{world.name}</h2><p>{world.note}</p></div>
      <section><h3>What does it mean?</h3><p>{info.meaning}</p><h3>What you’ll see</h3><p>{info.sky}</p><h3>Good to know</h3><p>{info.feel}</p></section>
    </div>
  </dialog>;
}
