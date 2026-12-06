import {useCallback,useEffect,useRef,useState} from 'react';
import {readPreference,savePreference} from './worlds';

type ShakeVector={x:number;y:number;z:number;time:number};
type MotionPermissionEvent=typeof DeviceMotionEvent&{requestPermission?:()=>Promise<'granted'|'denied'>};

export function useDeviceShake(){
  const [enabled,setEnabled]=useState(()=>readPreference('weather-shake-enabled',false));
  const [pulse,setPulse]=useState(false);
  const [error,setError]=useState('');
  const pulseTimer=useRef<ReturnType<typeof setTimeout>|null>(null);

  useEffect(()=>{
    if(!enabled)return;
    let previous:ShakeVector|null=null;
    let impulse:ShakeVector|null=null;
    let lastShake=0;
    const onMotion=(event:DeviceMotionEvent)=>{
      const acceleration=event.acceleration??event.accelerationIncludingGravity;
      const {x,y,z}=acceleration??{};
      if(x==null||y==null||z==null)return;
      const now=performance.now();
      const current={x,y,z,time:now};
      if(!previous){previous=current;return;}
      const elapsed=now-previous.time;
      if(elapsed<35){return;}
      const dx=x-previous.x,dy=y-previous.y,dz=z-previous.z;
      previous=current;
      const magnitude=Math.hypot(dx,dy,dz);
      if(magnitude<13){if(impulse&&now-impulse.time>700)impulse=null;return;}
      if(impulse&&now-impulse.time<=700){
        const dot=dx*impulse.x+dy*impulse.y+dz*impulse.z;
        const opposite=dot/(magnitude*Math.hypot(impulse.x,impulse.y,impulse.z));
        if(opposite<-.22&&now-lastShake>1000){
          lastShake=now;impulse=null;setPulse(true);
          if(pulseTimer.current)clearTimeout(pulseTimer.current);
          pulseTimer.current=setTimeout(()=>setPulse(false),620);
          return;
        }
      }
      impulse={x:dx,y:dy,z:dz,time:now};
    };
    window.addEventListener('devicemotion',onMotion,{passive:true});
    return()=>window.removeEventListener('devicemotion',onMotion);
  },[enabled]);

  useEffect(()=>()=>{if(pulseTimer.current)clearTimeout(pulseTimer.current);},[]);

  const enable=useCallback(async()=>{
    setError('');
    const Motion=window.DeviceMotionEvent as MotionPermissionEvent|undefined;
    if(!Motion){setError('Motion sensing is not available on this device.');return false;}
    try{
      if(Motion.requestPermission){
        const permission=await Motion.requestPermission();
        if(permission!=='granted'){setError('Motion access was not allowed.');return false;}
      }
      savePreference('weather-shake-enabled',true);setEnabled(true);return true;
    }catch{
      setError('Could not enable motion sensing. Try again on your iPhone.');return false;
    }
  },[]);

  const disable=useCallback(()=>{
    savePreference('weather-shake-enabled',false);setEnabled(false);setPulse(false);setError('');
  },[]);

  return {enabled,pulse,error,enable,disable};
}
