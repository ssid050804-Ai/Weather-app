export const NDMA_LOCATION_ALERTS='https://sachet.ndma.gov.in/cap_public_website/FetchLocationWiseAlerts';
export const NDMA_PORTAL='https://sachet.ndma.gov.in/';

const text=value=>typeof value==='string'?value.trim():'';
const number=value=>typeof value==='number'&&Number.isFinite(value)?value:null;
const WATER_HAZARD=/(?:cyclon|tropical storm|storm surge|tsunami|flash flood|urban flood|river flood|flood|waterlog|coastal|inundation|high wave|rough sea|swell surge|cloudburst|dam break|dam release|reservoir|glacial lake outburst|\bglof\b|extremely heavy rain|very heavy rain|heavy rain|\bincois\b|\bcwc\b)/i;

export function isWaterHazard(value){return WATER_HAZARD.test(text(value));}

export function ndmaTimestamp(value){
  const raw=text(value);
  if(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:?\d{2})$/.test(raw)){
    const iso=Date.parse(raw);return Number.isFinite(iso)?iso:NaN;
  }
  const match=raw.match(/^(?:[A-Za-z]{3}\s+)?([A-Za-z]{3})\s+(\d{1,2})\s+(\d{2}):(\d{2}):(\d{2})\s+IST\s+(\d{4})$/);
  if(!match)return NaN;
  const months={Jan:0,Feb:1,Mar:2,Apr:3,May:4,Jun:5,Jul:6,Aug:7,Sep:8,Oct:9,Nov:10,Dec:11};
  const month=months[match[1]];
  if(month===undefined)return NaN;
  const year=Number(match[6]),day=Number(match[2]),hour=Number(match[3]),minute=Number(match[4]),second=Number(match[5]);
  const local=Date.UTC(year,month,day,hour,minute,second),check=new Date(local);
  if(check.getUTCFullYear()!==year||check.getUTCMonth()!==month||check.getUTCDate()!==day||check.getUTCHours()!==hour||check.getUTCMinutes()!==minute||check.getUTCSeconds()!==second)return NaN;
  return local-330*60_000;
}

function severity(item){
  const color=text(item.severity_color).toLowerCase();
  if(color==='red')return'Extreme';
  if(color==='orange')return'Severe';
  if(color==='yellow')return'Moderate';
  return text(item.severity)||'Alert';
}

export function selectWaterHazards(items,now){
  const alerts=[];let incomplete=false;
  if(!Array.isArray(items))return {alerts,incomplete:true};
  for(const item of items){
    if(!item||typeof item!=='object')continue;
    const hazardSignal=[item.disaster_type,item.warning_message,item.alert_message,item.headline,item.description,item.alert_source].map(text).join(' ');
    if(!isWaterHazard(hazardSignal)){
      const generic=/^(?:sdma|disaster|emergency)\s*alert$/i.test(text(item.disaster_type));
      if(generic&&/^(?:red|orange|yellow)$/i.test(text(item.severity_color)))incomplete=true;
      continue;
    }
    const startsAt=ndmaTimestamp(item.effective_start_time),expiresAt=ndmaTimestamp(item.effective_end_time);
    if(!Number.isFinite(startsAt)||!Number.isFinite(expiresAt)){incomplete=true;continue;}
    if(startsAt>now||expiresAt<=now)continue;
    alerts.push({
      id:String(item.identifier??item.alert_id_sdma_autoinc??`${startsAt}:${text(item.disaster_type)}`),
      kind:/^sdma alert$/i.test(text(item.disaster_type))?'Water hazard':text(item.disaster_type)||'Water hazard',severity:severity(item),
      area:text(item.area_description),startsAt:new Date(startsAt).toISOString(),expiresAt:new Date(expiresAt).toISOString(),
      source:text(item.alert_source)||'NDMA SACHET',
    });
  }
  const rank={Extreme:0,Severe:1,Moderate:2,Alert:3};
  alerts.sort((a,b)=>(rank[a.severity]??3)-(rank[b.severity]??3)||ndmaTimestamp(a.expiresAt)-ndmaTimestamp(b.expiresAt));
  return {alerts,incomplete};
}

export function createCycloneService({fetch:fetchImpl=globalThis.fetch,now=Date.now,timeoutMs=8000,cacheTtlMs=60_000,maxCacheEntries=150}={}){
  const cache=new Map(),pending=new Map();
  return async(latitude,longitude,countryCode='')=>{
    const base={alerts:[],source:'NDMA SACHET',sourceUrl:NDMA_PORTAL,coverage:'Official India location-wise disaster alerts',checkedAt:null};
    if(text(countryCode).toUpperCase()!=='IN'||latitude<6||latitude>38||longitude<68||longitude>98)return {...base,status:'unsupported'};
    const key=`IN:${latitude.toFixed(3)},${longitude.toFixed(3)}`;
    for(const [entryKey,entry]of cache)if(now()-entry.cachedAt>=cacheTtlMs)cache.delete(entryKey);
    const saved=cache.get(key);
    if(saved&&now()-saved.cachedAt<cacheTtlMs){cache.delete(key);cache.set(key,saved);return saved.value;}
    if(pending.has(key))return pending.get(key);
    if(pending.size>=maxCacheEntries)return {...base,status:'unavailable'};
    const request=(async()=>{
      const controller=new AbortController();let timer;
      try{
        const url=new URL(NDMA_LOCATION_ALERTS);url.searchParams.set('lat',String(latitude));url.searchParams.set('long',String(longitude));url.searchParams.set('radius','20');
        const response=await Promise.race([
          new Promise((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(new Error('Alert timeout'));},timeoutMs);}),
          fetchImpl(url,{method:'POST',signal:controller.signal,redirect:'error',headers:{Accept:'application/json','Content-Type':'application/json'}}),
        ]);
        if(!response?.ok)throw new Error('Alert provider unavailable');
        const payload=await response.json();
        if(!payload||typeof payload!=='object'||payload.responseMessage!=='Success'||!Array.isArray(payload.alerts))throw new Error('Invalid alert response');
        const {alerts,incomplete}=selectWaterHazards(payload.alerts,now());
        const value={...base,alerts,status:incomplete?'partial':'available',checkedAt:new Date(now()).toISOString()};
        cache.set(key,{cachedAt:now(),value});while(cache.size>maxCacheEntries)cache.delete(cache.keys().next().value);return value;
      }catch{return {...base,status:'unavailable'};}
      finally{clearTimeout(timer);controller.abort();pending.delete(key);}
    })();
    pending.set(key,request);return request;
  };
}
