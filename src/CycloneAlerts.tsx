import {useEffect,useState} from 'react';
import {Check,LoaderCircle,ShieldAlert,ShieldCheck,TriangleAlert,Waves} from 'lucide-react';
import type {Location} from './weather';
import './cyclone-alerts.css';

export type WaterHazardAlert={id:string;kind:string;severity:string;area:string;startsAt:string;expiresAt:string;source:string};
export type AlertResult={status:'available'|'partial'|'unavailable'|'unsupported';alerts:WaterHazardAlert[];checkedAt:string|null};
const indiaClock=(value:string)=>`${new Date(value).toLocaleTimeString(undefined,{hour:'numeric',minute:'2-digit',timeZone:'Asia/Kolkata'})} IST`;
const checked=(value:string|null)=>value&&Number.isFinite(Date.parse(value))?indiaClock(value):null;
const NDMA_ALERTS='https://sachet.ndma.gov.in/cap_public_website/FetchLocationWiseAlerts';
const WATER_HAZARD=/(?:cyclon|tropical storm|storm surge|tsunami|flash flood|urban flood|river flood|flood|waterlog|coastal|inundation|high wave|rough sea|swell surge|cloudburst|dam break|dam release|reservoir|glacial lake outburst|\bglof\b|extremely heavy rain|very heavy rain|heavy rain|\bincois\b|\bcwc\b)/i;
const directText=(value:unknown)=>typeof value==='string'?value.trim():'';
function directTimestamp(value:unknown){
  const raw=directText(value),parsed=Date.parse(raw);
  if(Number.isFinite(parsed))return parsed;
  const match=raw.match(/^(?:[A-Za-z]{3}\s+)?([A-Za-z]{3})\s+(\d{1,2})\s+(\d{2}):(\d{2}):(\d{2})\s+IST\s+(\d{4})$/);
  if(!match)return NaN;
  const months:{[key:string]:number}={Jan:0,Feb:1,Mar:2,Apr:3,May:4,Jun:5,Jul:6,Aug:7,Sep:8,Oct:9,Nov:10,Dec:11};
  const month=months[match[1]],year=Number(match[6]),day=Number(match[2]),hour=Number(match[3]),minute=Number(match[4]),second=Number(match[5]);
  if(month===undefined)return NaN;
  const stamp=Date.UTC(year,month,day,hour,minute,second);
  return Number.isFinite(stamp)?stamp-330*60_000:NaN;
}
function directAlertResult(payload:unknown,now:number):AlertResult{
  if(!payload||typeof payload!=='object')throw new Error('Invalid alert response');
  const body=payload as {responseMessage?:unknown;alerts?:unknown};
  if(body.responseMessage!=='Success'||!Array.isArray(body.alerts))throw new Error('Invalid alert response');
  const alerts:WaterHazardAlert[]=[];let incomplete=false;
  body.alerts.forEach((entry:unknown,index:number)=>{
    if(!entry||typeof entry!=='object')return;
    const item=entry as Record<string,unknown>;
    const signal=['disaster_type','warning_message','alert_message','headline','description','alert_source'].map(key=>directText(item[key])).join(' ');
    const generic=/^(?:sdma|disaster|emergency)\s*alert$/i.test(directText(item.disaster_type));
    if(!WATER_HAZARD.test(signal)){
      if(generic&&/^(?:red|orange|yellow)$/i.test(directText(item.severity_color)))incomplete=true;
      return;
    }
    const starts=directTimestamp(item.effective_start_time),expires=directTimestamp(item.effective_end_time);
    if(!Number.isFinite(starts)||!Number.isFinite(expires)){incomplete=true;return;}
    if(starts>now||expires<=now)return;
    const color=directText(item.severity_color).toLowerCase();
    alerts.push({
      id:String(item.identifier??item.alert_id_sdma_autoinc??`${starts}:${index}`),
      kind:/^sdma alert$/i.test(directText(item.disaster_type))?'Water hazard':directText(item.disaster_type)||'Water hazard',
      severity:color==='red'?'Extreme':color==='orange'?'Severe':color==='yellow'?'Moderate':directText(item.severity)||'Alert',
      area:directText(item.area_description),startsAt:new Date(starts).toISOString(),expiresAt:new Date(expires).toISOString(),source:directText(item.alert_source)||'NDMA SACHET',
    });
  });
  const rank:{[key:string]:number}={Extreme:0,Severe:1,Moderate:2,Alert:3};
  alerts.sort((a,b)=>(rank[a.severity]??3)-(rank[b.severity]??3)||Date.parse(a.expiresAt)-Date.parse(b.expiresAt));
  return {status:incomplete?'partial':'available',alerts,checkedAt:new Date(now).toISOString()};
}

export function CycloneAlertView({result,city}:{result:AlertResult|null;city:string}){
  const alerts=result?.alerts??[];
  if(alerts.length){
    const first=alerts[0],multiple=alerts.length>1;
    return <section className="water-safety water-alert" role="alert" aria-label={`${alerts.length} active official water hazard ${alerts.length===1?'alert':'alerts'} for ${city}`}>
      <span className="water-safety-icon" aria-hidden="true"><Waves size={22}/><TriangleAlert size={12}/></span>
      <span className="water-safety-copy"><small>OFFICIAL WATER-HAZARD ALERT</small><strong>{multiple?`${alerts.length} active alerts`:first.kind}</strong><span>{city}{first.area?` · ${first.area}`:''} · until {indiaClock(first.expiresAt)}</span></span>
      <b>{first.severity}</b>
    </section>;
  }

  if(!result)return <section className="water-safety water-checking" aria-label="Checking official water hazard alerts"><span className="water-safety-icon" aria-hidden="true"><LoaderCircle size={21}/></span><span className="water-safety-copy"><small>WATER-HAZARD STATUS</small><strong>Checking…</strong><span>Reading official local alerts</span></span></section>;
  if(result.status==='available')return <section className="water-safety water-safe" aria-label={`No active official water hazard alert found for ${city}`}>
    <span className="water-safety-icon" aria-hidden="true"><ShieldCheck size={23}/><Check size={10}/></span>
    <span className="water-safety-copy"><small>WATER-HAZARD STATUS</small><strong>No active alert</strong><span>Official check clear{checked(result.checkedAt)?` · ${checked(result.checkedAt)}`:''}</span></span>
  </section>;
  const unsupported=result.status==='unsupported';
  return <section className="water-safety water-unverified" role="status" aria-label="Water hazard status could not be verified">
    <span className="water-safety-icon" aria-hidden="true">{unsupported?<ShieldAlert size={22}/>:<TriangleAlert size={22}/>}</span>
    <span className="water-safety-copy"><small>WATER-HAZARD STATUS</small><strong>Not verified</strong><span>{unsupported?'Official India alert coverage only':'Official alert service unavailable'}</span></span>
  </section>;
}

export function CycloneAlerts({place}:{place:Location}){
  const key=`${place.latitude},${place.longitude},${place.countryCode??''}`;
  const [state,setState]=useState<{key:string;result:AlertResult}|null>(null);
  useEffect(()=>{
    const controller=new AbortController();let active=true,inFlight=false;
    async function update(){
      if(inFlight)return;inFlight=true;
      try{
        const bundled=location.protocol==='weather:';
        const request=bundled
          ? (()=>{const url=new URL(NDMA_ALERTS);url.searchParams.set('lat',String(place.latitude));url.searchParams.set('long',String(place.longitude));url.searchParams.set('radius','20');return url;})()
          : `/api/alerts?lat=${place.latitude}&lon=${place.longitude}&country=${encodeURIComponent(place.countryCode??'')}`;
        const response=await fetch(request,{method:bundled?'POST':'GET',signal:controller.signal,redirect:'error',headers:{Accept:'application/json','Content-Type':'application/json'}});
        if(!response.ok)throw new Error('Alerts unavailable');
        const payload=await response.json();
        const result=bundled?directAlertResult(payload,Date.now()):payload as AlertResult;
        if(!Array.isArray(result.alerts))throw new Error('Invalid alerts');
        if(active)setState({key,result});
      }catch{if(active)setState({key,result:{status:'unavailable',alerts:[],checkedAt:null}});}
      finally{inFlight=false;}
    }
    void update();const timer=setInterval(()=>{if(!document.hidden)void update();},60_000);
    const visible=()=>{if(!document.hidden)void update();};document.addEventListener('visibilitychange',visible);
    return()=>{active=false;controller.abort();clearInterval(timer);document.removeEventListener('visibilitychange',visible);};
  },[key,place.latitude,place.longitude,place.countryCode]);
  return <CycloneAlertView result={state?.key===key?state.result:null} city={place.name}/>;
}
