import {useEffect,useState} from 'react';
import {Activity,LoaderCircle,ShieldCheck,TriangleAlert} from 'lucide-react';
import type {Location} from './weather';

const FEED='https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_day.geojson';
const RADIUS_KM=250;
type Quake={id:string;mag:number;place:string;time:number;distance:number;url:string};
type FeedState={status:'loading'|'available'|'unavailable';quake:Quake|null;checkedAt:number|null};
type Feature={id?:unknown;properties?:{mag?:unknown;place?:unknown;time?:unknown;url?:unknown};geometry?:{coordinates?:unknown}};
const radians=(degrees:number)=>degrees*Math.PI/180;
function distanceKm(aLat:number,aLon:number,bLat:number,bLon:number){
  const dLat=radians(bLat-aLat),dLon=radians(bLon-aLon);
  const a=Math.sin(dLat/2)**2+Math.cos(radians(aLat))*Math.cos(radians(bLat))*Math.sin(dLon/2)**2;
  return 6371*2*Math.atan2(Math.sqrt(a),Math.sqrt(1-a));
}
function relativeTime(time:number){
  const minutes=Math.max(0,Math.floor((Date.now()-time)/60_000));
  return minutes<60?`${minutes} min ago`:`${Math.floor(minutes/60)} hr ago`;
}

export function EarthquakeAlerts({enabled,place}:{enabled:boolean;place:Location}){
  const [state,setState]=useState<FeedState>({status:'loading',quake:null,checkedAt:null});
  const placeKey=`${place.latitude},${place.longitude}`;
  useEffect(()=>{
    if(!enabled)return;
    const controller=new AbortController();let active=true,inFlight=false;
    const update=async()=>{
      if(inFlight||document.hidden)return;
      inFlight=true;
      try{
        const response=await fetch(FEED,{signal:controller.signal,cache:'no-cache'});
        if(!response.ok)throw new Error('USGS feed unavailable');
        const feed=await response.json() as {features?:Feature[]};
        if(!Array.isArray(feed.features))throw new Error('Invalid USGS feed');
        const nearby=feed.features.flatMap((feature)=>{
          const properties=feature.properties,coordinates=feature.geometry?.coordinates;
          const mag=properties?.mag,time=properties?.time,placeName=properties?.place;
          if(typeof mag!=='number'||mag<4.5||typeof time!=='number'||typeof placeName!=='string'||!Array.isArray(coordinates))return [];
          const [longitude,latitude]=coordinates;
          if(typeof latitude!=='number'||typeof longitude!=='number')return [];
          const distance=distanceKm(place.latitude,place.longitude,latitude,longitude);
          if(distance>RADIUS_KM)return [];
          return [{id:String(feature.id??`${time}-${mag}`),mag,place:placeName,time,distance,url:typeof properties?.url==='string'?properties.url:''}];
        }).sort((a,b)=>b.mag-a.mag||a.distance-b.distance);
        if(active)setState({status:'available',quake:nearby[0]??null,checkedAt:Date.now()});
      }catch{
        if(active&&!controller.signal.aborted)setState({status:'unavailable',quake:null,checkedAt:null});
      }finally{inFlight=false;}
    };
    void update();
    const timer=window.setInterval(()=>void update(),60_000);
    const onVisible=()=>{if(!document.hidden)void update();};
    document.addEventListener('visibilitychange',onVisible);
    return()=>{active=false;controller.abort();clearInterval(timer);document.removeEventListener('visibilitychange',onVisible);};
  },[enabled,placeKey,place.latitude,place.longitude]);

  if(!enabled)return null;
  if(state.status==='loading')return <section className="water-safety quake-checking" aria-label="Checking nearby earthquake reports"><span className="water-safety-icon"><LoaderCircle size={21}/></span><span className="water-safety-copy"><small>SMART EARTHQUAKE WATCH · USGS</small><strong>Checking nearby reports…</strong></span></section>;
  if(state.status==='unavailable')return <section className="water-safety quake-unverified" role="status" aria-label="Earthquake feed unavailable"><span className="water-safety-icon"><TriangleAlert size={21}/></span><span className="water-safety-copy"><small>SMART EARTHQUAKE WATCH · USGS</small><strong>Could not check right now</strong><span>Open the app later to retry</span></span></section>;
  if(state.quake){
    const quake=state.quake;
    const content=<><span className="water-safety-icon"><Activity size={22}/></span><span className="water-safety-copy"><small>NEARBY EARTHQUAKE REPORT · USGS</small><strong>M{quake.mag.toFixed(1)} earthquake reported</strong><span>{quake.place} · {Math.round(quake.distance)} km from {place.name} · {relativeTime(quake.time)}</span></span><b>M{quake.mag.toFixed(1)}</b></>;
    return <section className="water-safety quake-alert" role="alert" aria-label={`USGS reports magnitude ${quake.mag.toFixed(1)} earthquake ${Math.round(quake.distance)} kilometers from ${place.name}`}>
      {quake.url?<a className="quake-alert-link" href={quake.url} target="_blank" rel="noreferrer" aria-label="Open USGS earthquake report">{content}</a>:content}
    </section>;
  }
  return <section className="water-safety quake-clear" role="status" aria-label={`No nearby M4.5 or greater USGS earthquake report in the last 24 hours for ${place.name}`}><span className="water-safety-icon"><ShieldCheck size={22}/></span><span className="water-safety-copy"><small>SMART EARTHQUAKE WATCH · USGS</small><strong>No nearby M4.5+ report</strong><span>Past 24 hours · within 250 km · checked {new Date(state.checkedAt??Date.now()).toLocaleTimeString(undefined,{hour:'numeric',minute:'2-digit'})}</span></span></section>;
}
