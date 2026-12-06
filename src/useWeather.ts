import {useEffect,useRef,useState} from 'react';
import {type Location,type WeatherData} from './weather';
import {readPreference,savePreference} from './worlds';

const INDIA_REGIONS=new Set(['Andaman and Nicobar Islands','Andhra Pradesh','Arunachal Pradesh','Assam','Bihar','Chandigarh','Chhattisgarh','Dadra and Nagar Haveli and Daman and Diu','Delhi','Goa','Gujarat','Haryana','Himachal Pradesh','Jammu and Kashmir','Jharkhand','Karnataka','Kerala','Ladakh','Lakshadweep','Madhya Pradesh','Maharashtra','Manipur','Meghalaya','Mizoram','Nagaland','Odisha','Puducherry','Punjab','Rajasthan','Sikkim','Tamil Nadu','Telangana','Tripura','Uttar Pradesh','Uttarakhand','West Bengal']);
const countryCode=(country:string|undefined,region:string|undefined,code:string|undefined)=>code?.toUpperCase()||(country==='India'||(region&&INDIA_REGIONS.has(region))?'IN':undefined);

export function validPlace(p:unknown):p is Location {
  if (!p||typeof p!=='object') return false;
  const x=p as Location;
  return typeof x.name==='string'&&x.name.length>0&&Number.isFinite(x.latitude)&&Math.abs(x.latitude)<=90&&Number.isFinite(x.longitude)&&Math.abs(x.longitude)<=180;
}
function initialPlace():Location {
  const q=new URLSearchParams(location.search);
  if(q.get('lat')?.trim()&&q.get('lon')?.trim()) {
    const region=q.get('region')||undefined,country=q.get('country')||undefined;
    const p={name:q.get('name')||'Selected location',latitude:Number(q.get('lat')),longitude:Number(q.get('lon')),region,country,countryCode:countryCode(country,region,q.get('countryCode')||undefined)};
    if(validPlace(p)&&!/^moradabad$/i.test(p.name.trim())) return p;
  }
  const stored=readPreference<unknown>('astra.location',null);
  if(validPlace(stored)&&!/^moradabad$/i.test(stored.name.trim()))return {...stored,countryCode:countryCode(stored.country,stored.region,stored.countryCode)};
  return {name:'Rajamahendravaram',region:'Andhra Pradesh',country:'India',countryCode:'IN',latitude:17.005183,longitude:81.7777794};
}
function weatherCacheKey(place:Location) {
  return `astra.weather.${place.latitude.toFixed(4)}.${place.longitude.toFixed(4)}`;
}
function readWeatherCache(place:Location):WeatherData|null {
  try {
    const value=JSON.parse(localStorage.getItem(weatherCacheKey(place))||'null') as WeatherData|null;
    return value && value.current && Array.isArray(value.hourly) && Array.isArray(value.daily) ? value : null;
  } catch { return null; }
}
function saveWeatherCache(place:Location,data:WeatherData) {
  try { localStorage.setItem(weatherCacheKey(place),JSON.stringify(data)); } catch { /* private mode/quota: online mode still works */ }
}

const browserForecastFields = {
  current: 'temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,wind_direction_10m,wind_gusts_10m,weather_code,cloud_cover,pressure_msl,dew_point_2m,visibility,precipitation,uv_index,is_day',
  hourly: 'temperature_2m,weather_code,precipitation_probability,precipitation,wind_speed_10m,uv_index,is_day',
  daily: 'temperature_2m_max,temperature_2m_min,weather_code,precipitation_probability_max,precipitation_sum,uv_index_max,sunrise,sunset,wind_speed_10m_max',
};
const finiteNumber=(value:unknown):number|null=>typeof value==='number'&&Number.isFinite(value)?value:null;
const dayValue=(value:unknown):boolean|null=>value===1?true:value===0?false:null;

/**
 * The installed iOS build serves the UI from a bundled custom URL scheme,
 * so it cannot use the Vite `/api/weather` proxy. Fetch the same keyless
 * Open-Meteo sources directly as a fallback for that offline-friendly build.
 */
async function fetchBrowserWeather(place:Location,signal:AbortSignal):Promise<WeatherData>{
  const forecastUrl=new URL('https://api.open-meteo.com/v1/forecast');
  forecastUrl.searchParams.set('latitude',String(place.latitude));
  forecastUrl.searchParams.set('longitude',String(place.longitude));
  forecastUrl.searchParams.set('current',browserForecastFields.current);
  forecastUrl.searchParams.set('hourly',browserForecastFields.hourly);
  forecastUrl.searchParams.set('daily',browserForecastFields.daily);
  forecastUrl.searchParams.set('forecast_days','10');
  forecastUrl.searchParams.set('forecast_hours','48');
  forecastUrl.searchParams.set('timezone','auto');
  const airUrl=new URL('https://air-quality-api.open-meteo.com/v1/air-quality');
  airUrl.searchParams.set('latitude',String(place.latitude));
  airUrl.searchParams.set('longitude',String(place.longitude));
  airUrl.searchParams.set('current','us_aqi,pm2_5,pm10');
  airUrl.searchParams.set('timezone','auto');
  // Keep the core forecast independent from the optional air-quality feed.
  // A provider hiccup or rate limit must not blank the whole weather screen.
  const [forecastResult,airResult]=await Promise.allSettled([
    fetch(forecastUrl,{signal,headers:{Accept:'application/json'}}),
    fetch(airUrl,{signal,headers:{Accept:'application/json'}}),
  ]);
  if(forecastResult.status==='rejected')throw forecastResult.reason instanceof Error?forecastResult.reason:new Error('Weather provider unavailable.');
  const forecastResponse=forecastResult.value;
  const airResponse=airResult.status==='fulfilled'?airResult.value:null;
  if(!forecastResponse.ok)throw new Error('Weather provider unavailable.');
  const forecast=await forecastResponse.json() as Record<string,any>;
  const air=airResponse?.ok?await airResponse.json() as Record<string,any>:null;
  const current=forecast.current as Record<string,any>|undefined;
  const hourly=forecast.hourly as Record<string,any>|undefined;
  const daily=forecast.daily as Record<string,any>|undefined;
  if(!current||!hourly||!daily||!Array.isArray(hourly.time)||!Array.isArray(daily.time))throw new Error('Weather provider returned incomplete data.');
  return {
    latitude:place.latitude,
    longitude:place.longitude,
    timezone:typeof forecast.timezone==='string'?forecast.timezone:'auto',
    current:{
      temperature:finiteNumber(current.temperature_2m),apparentTemperature:finiteNumber(current.apparent_temperature),
      humidity:finiteNumber(current.relative_humidity_2m),windspeed:finiteNumber(current.wind_speed_10m),
      winddirection:finiteNumber(current.wind_direction_10m),windGust:finiteNumber(current.wind_gusts_10m),
      weathercode:finiteNumber(current.weather_code),cloudcover:finiteNumber(current.cloud_cover),
      pressure:finiteNumber(current.pressure_msl),dewPoint:finiteNumber(current.dew_point_2m),
      visibility:finiteNumber(current.visibility),precipitation:finiteNumber(current.precipitation),
      uvindex:finiteNumber(current.uv_index),isDay:dayValue(current.is_day),time:typeof current.time==='string'?current.time:''
    },
    hourly:hourly.time.slice(0,48).map((time:string,index:number)=>({
      time,temperature:finiteNumber(hourly.temperature_2m?.[index]),weathercode:finiteNumber(hourly.weather_code?.[index]),
      precipitationProbability:finiteNumber(hourly.precipitation_probability?.[index]),precipitationAmount:finiteNumber(hourly.precipitation?.[index]),
      windspeed:finiteNumber(hourly.wind_speed_10m?.[index]),uvIndex:finiteNumber(hourly.uv_index?.[index]),isDay:dayValue(hourly.is_day?.[index])
    })),
    daily:daily.time.slice(0,10).map((date:string,index:number)=>({
      date,temperatureMax:finiteNumber(daily.temperature_2m_max?.[index]),temperatureMin:finiteNumber(daily.temperature_2m_min?.[index]),
      weathercode:finiteNumber(daily.weather_code?.[index]),precipitationProbabilityMax:finiteNumber(daily.precipitation_probability_max?.[index]),
      precipitationSum:finiteNumber(daily.precipitation_sum?.[index]),uvIndexMax:finiteNumber(daily.uv_index_max?.[index]),
      sunrise:typeof daily.sunrise?.[index]==='string'?daily.sunrise[index]:'',sunset:typeof daily.sunset?.[index]==='string'?daily.sunset[index]:'',
      windspeedMax:finiteNumber(daily.wind_speed_10m_max?.[index])
    })),
    airQuality:air?.current?{
      usAqi:finiteNumber(air.current.us_aqi),pm25:finiteNumber(air.current.pm2_5),pm10:finiteNumber(air.current.pm10)
    }:null,
    updatedAt:new Date().toISOString(),stale:false,
  };
}

export function useWeather() {
  const [place,setPlace]=useState(initialPlace);
  const [data,setData]=useState<WeatherData|null>(()=>readWeatherCache(initialPlace()));
  const [busy,setBusy]=useState(true),[error,setError]=useState(''),[revision,setRevision]=useState(0);
  // Always get a fresh reading when a location is opened. This prevents a
  // previously cached model snapshot from being mistaken for current weather.
  const forceNext=useRef(true);
  const autoLocationRequested=useRef(false);
  useEffect(()=>{
    if(autoLocationRequested.current||typeof navigator==='undefined'||!navigator.geolocation)return;
    const query=new URLSearchParams(location.search);
    const hasExplicitQuery=Boolean(query.get('lat')?.trim()&&query.get('lon')?.trim()&&!/^moradabad$/i.test(query.get('name')||''));
    const stored=readPreference<unknown>('astra.location',null);
    if(hasExplicitQuery||(validPlace(stored)&&!/^moradabad$/i.test((stored as Location).name.trim())))return;
    autoLocationRequested.current=true;
    navigator.geolocation.getCurrentPosition(position=>{
      choose({name:'My Location',latitude:position.coords.latitude,longitude:position.coords.longitude});
    },()=>{ /* Permission denied: keep the neutral fallback and let the user search manually. */ },{enableHighAccuracy:false,maximumAge:300000,timeout:10000});
  },[]);
  useEffect(()=>{
    const controller=new AbortController();let active=true,inFlight=false;
    async function update(){
      if(inFlight)return;inFlight=true;setBusy(true);
      try {
        const force=forceNext.current;forceNext.current=false;
        let j:WeatherData;
        if(location.protocol==='weather:') {
          j=await fetchBrowserWeather(place,controller.signal);
        } else {
          const r=await fetch(`/api/weather?lat=${place.latitude}&lon=${place.longitude}${force?'&refresh=1':''}`,{signal:controller.signal});
          const primary=await r.json();
          if(!r.ok)throw new Error(typeof primary.error==='string'?primary.error:'Weather could not connect. Try again.');
          j=primary as WeatherData;
        }
        if(active){setData(j);setError('');saveWeatherCache(place,j);}
      }catch(e){
        if(active&&!controller.signal.aborted){
          setError(e instanceof Error?e.message:'Weather could not connect.');
          setData(previous=>previous ? {...previous,stale:true} : readWeatherCache(place));
        }
      }
      finally{inFlight=false;if(active)setBusy(false);}
    }
    void update();const timer=setInterval(()=>{if(!document.hidden)void update();},300000);
    const visible=()=>{if(!document.hidden)void update();};document.addEventListener('visibilitychange',visible);
    const online=()=>void update();
    window.addEventListener('online',online);
    return()=>{active=false;controller.abort();clearInterval(timer);document.removeEventListener('visibilitychange',visible);window.removeEventListener('online',online);};
  },[place,revision]);
  function choose(p:Location){
    if(!validPlace(p))return;
    const next={...p,countryCode:countryCode(p.country,p.region,p.countryCode)};
    setPlace(next);setData(null);setBusy(true);setError('');savePreference('astra.location',next);
    const u=new URL(location.href);u.search=new URLSearchParams({lat:String(next.latitude),lon:String(next.longitude),name:next.name,...(next.region?{region:next.region}:{}),...(next.country?{country:next.country}:{}),...(next.countryCode?{countryCode:next.countryCode}:{})}).toString();u.hash='';history.replaceState(null,'',u);
  }
  return {place,data,busy,error,choose,refresh:()=>{forceNext.current=true;setRevision(x=>x+1);}};
}
