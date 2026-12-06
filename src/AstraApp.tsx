import {useEffect,useRef,useState,type CSSProperties} from 'react';
import {Activity,BookOpen,Check,ChevronLeft,ChevronRight,Cloud,Home,Leaf,MapPin,MoveUpRight,Search,Sun,Timer,UserRound,Volume2,VolumeX,Bookmark,Smartphone} from 'lucide-react';
import {Environment} from './Environment';
import {WorldDetails} from './WorldDetails';
import {FocusScreen,getFocusCompletedCount} from './FocusScreen';
import {JournalScreen,getJournalCount} from './JournalScreen';
import {WeatherSheet} from './WeatherSheet';
import {LocationSearch} from './LocationSearch';
import {HomeWeather} from './HomeWeather';
import {EarthquakeAlerts} from './EarthquakeAlerts';
import {removeSavedLocation} from './savedLocations';
import {useAmbientSound} from './useAmbientSound';
import {useDeviceShake} from './useDeviceShake';
import {useWeather,validPlace} from './useWeather';
import {conditionFor,formatTemperature,type Unit,type Location} from './weather';
import {worlds,worldImage,resolveWorld,readPreference,savePreference,type WorldId,type WorldChoice,type Atmosphere} from './worlds';
import './astra.css';
import './readability.css';

type Screen='home'|'explore'|'focus'|'journal'|'you';
const navigation=[{id:'home',name:'Home',icon:Home},{id:'explore',name:'Explore',icon:Leaf},{id:'focus',name:'Focus',icon:Timer},{id:'journal',name:'Journal',icon:BookOpen},{id:'you',name:'You',icon:UserRound}] as const;
const same=(a:Location,b:Location)=>a.latitude===b.latitude&&a.longitude===b.longitude;
function localDate(timezone?:string){try{return new Intl.DateTimeFormat('en',{weekday:'short',day:'numeric',month:'long',timeZone:timezone}).format(new Date());}catch{return new Date().toLocaleDateString();}}

export default function AstraApp(){
  const weather=useWeather(),{place,data,busy,error}=weather;
  const [launching,setLaunching]=useState(true);
  const [screen,setScreen]=useState<Screen>('home'),[searchOpen,setSearchOpen]=useState(false),[forecastOpen,setForecastOpen]=useState(false),[toolbarHidden,setToolbarHidden]=useState(false);
  const choice:WorldChoice='auto';
  const [detailWorld,setDetailWorld]=useState<WorldId|null>(null);
  const atmosphere:Atmosphere='automatic';
  const [unit,setUnit]=useState<Unit>(()=>readPreference<Unit>('weather-unit','metric')==='imperial'?'imperial':'metric');
  const [earthquakeWatch,setEarthquakeWatch]=useState(()=>readPreference('earthquake-watch-enabled',true));
  const [motionEnabled,setMotionEnabled]=useState(()=>typeof window==='undefined'||!window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [saved,setSaved]=useState<Location[]>(()=>{const stored=readPreference<unknown>('weather-cities',[]);return Array.isArray(stored)?stored.filter((item):item is Location=>validPlace(item)&&!/^moradabad$/i.test(item.name.trim())).slice(0,8):[];});
  const [recent,setRecent]=useState<Location[]>(()=>{const stored=readPreference<unknown>('weather-recent-locations',[]);if(!Array.isArray(stored))return[];const unique:Location[]=[];for(const item of stored){if(validPlace(item)&&!/^moradabad$/i.test(item.name.trim())&&!unique.some(p=>Math.abs(p.latitude-item.latitude)<.002&&Math.abs(p.longitude-item.longitude)<.002))unique.push(item);}return unique.slice(0,3);});
  const [visited,setVisited]=useState<WorldId[]>(()=>{const stored=readPreference<unknown>('astra.visited',[]);return Array.isArray(stored)?[...new Set(stored.filter((x):x is WorldId=>worlds.some(w=>w.id===x)))]:[];});
  const [notice,setNotice]=useState(''),[journalCount,setJournalCount]=useState(getJournalCount),[focusCount,setFocusCount]=useState(getFocusCompletedCount),[mood,setMood]=useState('All'),[exploreIndex,setExploreIndex]=useState(0),[clockTick,setClockTick]=useState(0);
  const sound=useAmbientSound();
  const shake=useDeviceShake();
  const shell=useRef<HTMLDivElement>(null),reel=useRef<HTMLDivElement>(null),pointerFrame=useRef(0);
  const actualWorld=resolveWorld(data,choice),world=worlds.find(w=>w.id===actualWorld)!;
  const environmentWorld=actualWorld;
  const motion=motionEnabled;
  const temp=(n:number|null|undefined)=>formatTemperature(n,unit);
  const current=data?.current,condition=conditionFor(current?.weathercode);
  const date=localDate(data?.timezone);void clockTick;
  const filteredWorlds=worlds.filter(w=>mood==='All'||w.mood===mood);
  useEffect(()=>{
    const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const id=window.setTimeout(()=>setLaunching(false),reduced?220:1450);
    return()=>window.clearTimeout(id);
  },[]);
  useEffect(()=>{
    const query=window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync=()=>setMotionEnabled(!query.matches);
    sync();
    query.addEventListener?.('change',sync);
    return()=>query.removeEventListener?.('change',sync);
  },[]);
  function syncToolbar(top:number){
    shell.current?.style.setProperty('--toolbar-scroll',`${Math.min(top,100)}px`);
    setToolbarHidden(top>=80);
  }
  useEffect(()=>{
    const active=shell.current?.querySelector<HTMLElement>('.astra-screen:not([hidden])');
    syncToolbar(active?.scrollTop??0);
  },[screen]);
  useEffect(()=>{sound.setWorld(actualWorld);},[actualWorld,sound.setWorld]);
  useEffect(()=>{const id=setInterval(()=>setClockTick(x=>x+1),60000);return()=>clearInterval(id);},[]);
  useEffect(()=>{savePreference('astra.atmosphere',atmosphere);},[atmosphere]);
  useEffect(()=>{savePreference('weather-unit',unit);},[unit]);
  useEffect(()=>{if(!notice)return;const id=setTimeout(()=>setNotice(''),4500);return()=>clearTimeout(id);},[notice]);
  useEffect(()=>{const journal=()=>setJournalCount(getJournalCount()),focus=()=>setFocusCount(getFocusCompletedCount());window.addEventListener('astra-journal-change',journal);window.addEventListener('astra:focus-complete',focus);window.addEventListener('storage',journal);return()=>{window.removeEventListener('astra-journal-change',journal);window.removeEventListener('astra:focus-complete',focus);window.removeEventListener('storage',journal);};},[]);
  useEffect(()=>{if(screen==='you'){setJournalCount(getJournalCount());setFocusCount(getFocusCompletedCount());}shell.current?.style.setProperty('--scroll-camera','0px');},[screen]);
  useEffect(()=>{const key=(e:KeyboardEvent)=>{if((e.metaKey||e.ctrlKey)&&e.key==='k'){e.preventDefault();setSearchOpen(true);}};window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key);},[]);
  useEffect(()=>()=>cancelAnimationFrame(pointerFrame.current),[]);
  function navigate(next:Screen){setScreen(next);if('vibrate' in navigator)navigator.vibrate(5);}
  function enterWorld(id:WorldId){const next=[...new Set([...visited,id])];setVisited(next);savePreference('astra.visited',next);}
  function removePlace(target:Location){const next=removeSavedLocation(saved,target);if(next===null)return false;setSaved(next);return true;}
  function choosePlace(next:Location){const updated=[next,...recent.filter(p=>Math.abs(p.latitude-next.latitude)>=.002||Math.abs(p.longitude-next.longitude)>=.002)].slice(0,3);setRecent(updated);savePreference('weather-recent-locations',updated);weather.choose(next);navigate('home');setSearchOpen(false);}
  function savePlace(){
    if(saved.some(p=>same(p,place))){setNotice(removePlace(place)?'Place removed from your collection.':'Could not remove this location. Please try again.');return;}
    const next=[...saved,place].slice(-8);
    if(!savePreference('weather-cities',next)){setNotice('This browser could not save your place.');return;}
    setSaved(next);setNotice('A little place, saved for you.');
  }
  function scrollReel(direction:number){const next=Math.max(0,Math.min(filteredWorlds.length-1,exploreIndex+direction));const element=reel.current?.children[next] as HTMLElement|undefined;element?.scrollIntoView({behavior:motion?'smooth':'instant',block:'nearest',inline:'center'});setExploreIndex(next);}
  const navIndex=navigation.findIndex(n=>n.id===screen);
  return <div className={`astra-desktop tone-${atmosphere}`} style={{'--desktop-image':data?`url("${worldImage(environmentWorld)}")`:'none'} as CSSProperties}>
    <div ref={shell} className={`astra-app ${motion?'':'astra-still'} atmosphere-${atmosphere}`} data-screen={screen} data-world={environmentWorld}
      onPointerMove={e=>{if(!motion||e.pointerType!=='mouse')return;const r=e.currentTarget.getBoundingClientRect(),x=(e.clientX-r.left)/r.width-.5,y=(e.clientY-r.top)/r.height-.5;cancelAnimationFrame(pointerFrame.current);pointerFrame.current=requestAnimationFrame(()=>{shell.current?.style.setProperty('--camera-x',`${x*-5}px`);shell.current?.style.setProperty('--camera-y',`${y*-4}px`);});}}
      onPointerLeave={()=>{shell.current?.style.setProperty('--camera-x','0px');shell.current?.style.setProperty('--camera-y','0px');}}>
      <a className="astra-skip" href="#astra-content">Skip to weather</a>
      {data?<Environment key={environmentWorld} world={environmentWorld} atmosphere="automatic" motion={motion} data={data} shakePulse={shake.pulse}/>:<div className="weather-loading-sky" aria-hidden="true"/>}
      <header className={`astra-toolbar ${toolbarHidden?'toolbar-hidden':''}`}><button className="astra-brand" onClick={()=>navigate('home')} aria-label="Weather home">Weather<span className="toolbar-edition">YOUR DAILY ATMOSPHERE</span></button><div className="toolbar-actions"><button className="round-control toolbar-bookmark" aria-label={saved.some(p=>same(p,place))?'Remove current saved location':'Save current location'} aria-pressed={saved.some(p=>same(p,place))} onClick={savePlace}><Bookmark size={17}/></button><button className="round-control" aria-label="Find a place" onClick={()=>setSearchOpen(true)}><Search size={18}/></button></div></header>
      <main id="astra-content" className="astra-content" tabIndex={-1} onScrollCapture={event=>{
        const target=event.target;
        if(target instanceof HTMLElement&&target.matches('.astra-screen:not([hidden])'))syncToolbar(target.scrollTop);
      }}>
        <section className="astra-screen screen-scroll home-scroll" hidden={screen!=='home'} aria-label="Home" onScroll={e=>{const top=e.currentTarget.scrollTop;if(motion)shell.current?.style.setProperty('--scroll-camera',`${Math.min(top*.018,9)}px`);}}>
          <HomeWeather data={data} place={place} unit={unit} busy={busy} error={error} date={date} onSearch={()=>setSearchOpen(true)} onForecast={()=>setForecastOpen(true)} earthquakeWatch={earthquakeWatch}/>
        </section>
        <section className="astra-screen screen-scroll explore-screen" hidden={screen!=='explore'} aria-label="Explore">
          <div className="screen-intro"><span className="eyebrow">SIX LIVE WEATHER ATMOSPHERES</span><h1>Every sky<br/><em>has a feeling.</em></h1><p>Explore the ways weather can move through a day.</p></div>
          <div className="mood-filter" aria-label="Filter worlds by mood">{['All','Bright','Warm','Quiet'].map(item=><button key={item} aria-pressed={mood===item} onClick={()=>{setMood(item);setExploreIndex(0);reel.current?.scrollTo({left:0,behavior:'instant'});}}>{item}</button>)}</div>
          <div className="world-reel" ref={reel} onScroll={e=>{const container=e.currentTarget;const items=Array.from(container.children) as HTMLElement[];const index=items.reduce((best,item,i)=>Math.abs(item.offsetLeft-container.scrollLeft-container.offsetLeft)<Math.abs(items[best].offsetLeft-container.scrollLeft-container.offsetLeft)?i:best,0);setExploreIndex(index);}}>
            {filteredWorlds.map((item,i)=><article className="world-stop" key={item.id}><img loading="lazy" src={worldImage(item.id)} alt={item.description}/><span className="world-stop-number">0{worlds.indexOf(item)+1} / 06</span><span className="world-stop-text"><small>{item.eyebrow}</small><strong>{item.name}</strong><span>{item.note}</span><span>Discover this weather ↗</span></span><span className="sr-only">{i+1} of {filteredWorlds.length}</span><button className="world-stop-open" type="button" aria-label={`Learn about ${item.name}`} onClick={()=>{enterWorld(item.id);setDetailWorld(item.id);}}/></article>)}
          </div>
          <div className="reel-controls"><button className="round-control" aria-label="Previous world" disabled={exploreIndex===0} onClick={()=>scrollReel(-1)}><ChevronLeft size={17}/></button><span>{String(exploreIndex+1).padStart(2,'0')}<i/> {String(filteredWorlds.length).padStart(2,'0')}</span><button className="round-control" aria-label="Next world" disabled={exploreIndex===filteredWorlds.length-1} onClick={()=>scrollReel(1)}><ChevronRight size={17}/></button></div>
          <p className="follow-weather"><Check size={15}/>Following live weather in {place.name}</p><p className="explore-note">Swipe to wander.<br/>Your background follows the live conditions in your city.</p>
        </section>
        <section className="astra-screen screen-scroll focus-wrapper" hidden={screen!=='focus'} aria-label="Focus"><FocusScreen soundEnabled={sound.enabled} onToggleSound={sound.toggle} reducedMotion={!motion}/>{sound.error&&<p className="sound-error" role="status">{sound.error}</p>}</section>
        <section className="astra-screen screen-scroll journal-wrapper" hidden={screen!=='journal'} aria-label="Journal"><JournalScreen locationName={place.name} weatherLabel={condition.label} temperature={temp(current?.temperature)} sceneImage={worldImage(actualWorld)}/></section>
        <section className="astra-screen screen-scroll you-screen" hidden={screen!=='you'} aria-label="You">
          <div className="you-intro"><span className="eyebrow">SMALL STEPS. A BRIGHTER TOMORROW.</span><h1>A kinder you.</h1><p>A space that feels like your own.</p></div>
          <div className="you-stats"><div><strong>{journalCount}</strong><span>Memories</span></div><div><strong>{focusCount}</strong><span>Focus sessions</span></div><div><strong>{visited.length}</strong><span>Worlds explored</span></div></div>
          <div className="you-settings"><div className="setting-row"><span className="setting-symbol"><Cloud size={18}/></span><span>City weather<small>Background follows your current forecast</small></span><Check size={16}/></div>
            <button className="setting-row" aria-pressed={earthquakeWatch} onClick={()=>{const next=!earthquakeWatch;if(!savePreference('earthquake-watch-enabled',next)){setNotice('This browser could not save your alert setting.');return;}setEarthquakeWatch(next);}}><span className="setting-symbol"><Activity size={18}/></span><span>Smart earthquake alerts<small>{earthquakeWatch?'USGS · M4.5+ within 250 km · checks while open':'Recent USGS reports near this location'}</small></span><span className={`toggle ${earthquakeWatch?'is-on':''}`}><i/></span></button>
            <button className="setting-row" aria-pressed={shake.enabled} onClick={()=>{if(shake.enabled)shake.disable();else void shake.enable();}}><span className="setting-symbol"><Smartphone size={18}/></span><span>Shake the weather scene<small>{shake.enabled?'On · Shake your phone to stir the sky':'Off · Optional motion access'}</small></span><span className={`toggle ${shake.enabled?'is-on':''}`}><i/></span></button>{shake.error&&<p role="status" className="settings-error">{shake.error}</p>}
            <button className="setting-row" aria-pressed={sound.enabled} onClick={sound.toggle}><span className="setting-symbol">{sound.enabled?<Volume2 size={18}/>:<VolumeX size={18}/>}</span><span>Ambient sound<small>{sound.enabled?'Soft nature-inspired noise':'A quieter world. Sound is off.'}</small></span><span className={`toggle ${sound.enabled?'is-on':''}`}><i/></span></button>
            {sound.enabled&&<label className="volume-setting">Volume<input aria-label="Ambient volume" type="range" min="0" max="100" value={Math.round(sound.volume*100)} onChange={e=>sound.setVolume(Number(e.target.value)/100)}/><span>{Math.round(sound.volume*100)}%</span></label>}{sound.error&&<p role="status" className="settings-error">{sound.error}</p>}
            <div className="setting-row"><span className="setting-symbol"><Sun size={18}/></span><span>Temperature<small>Your way to read the day</small></span><div className="temperature-toggle">{(['metric','imperial'] as Unit[]).map(u=><button key={u} aria-label={u==='metric'?'Celsius':'Fahrenheit'} aria-pressed={unit===u} onClick={()=>setUnit(u)}>°{u==='metric'?'C':'F'}</button>)}</div></div>
            <button className="setting-row" aria-pressed={saved.some(p=>same(p,place))} onClick={savePlace}><span className="setting-symbol"><Bookmark size={18}/></span><span>{saved.some(p=>same(p,place))?'Remove this saved place':'Save this place'}<small>{place.name}</small></span>{saved.some(p=>same(p,place))?<Check size={16}/>:<MoveUpRight size={16}/>}</button>
            <button className="setting-row" onClick={()=>setSearchOpen(true)}><span className="setting-symbol"><MapPin size={18}/></span><span>Saved locations<small>{saved.length} saved · View or delete locations</small></span><ChevronRight size={16}/></button>
          </div><p className="you-privacy">Your memories stay in this browser, on this device.<br/>No account. Just a little space for you.</p><div className="you-signoff"><span>Slower days.<br/><em>Brighter tomorrows.</em></span><small>LIVE DIFFERENTLY</small></div>
        </section>
      </main>
      <nav className="astra-island" aria-label="App navigation" style={{'--nav-index':navIndex} as CSSProperties}><span className="island-selection" aria-hidden="true"/>{navigation.map(({id,name,icon:Icon})=><button key={id} aria-current={screen===id?'page':undefined} onClick={()=>navigate(id)}><Icon size={19} strokeWidth={screen===id?1.7:1.25}/><span>{name}</span></button>)}</nav>
      {searchOpen&&<LocationSearch place={place} saved={saved} recent={recent} onRemove={removePlace} onChoose={choosePlace} onClose={()=>setSearchOpen(false)}/>} 
      {forecastOpen&&<WeatherSheet data={data} place={place} unit={unit} busy={busy} error={error} onRefresh={weather.refresh} onClose={()=>setForecastOpen(false)}/>}
      {detailWorld&&<WorldDetails id={detailWorld} onClose={()=>setDetailWorld(null)}/>}
      {notice&&<div className="astra-toast" role="status"><Check size={15}/>{notice}</div>}
      {launching&&<div className="weather-launch" role="status" aria-label="Opening Weather"><div className="weather-launch-aura"/><div className="weather-launch-mark"><img src="/weather-icon.png" alt=""/></div><span className="weather-launch-title">Weather</span><small>YOUR DAILY ATMOSPHERE</small><div className="weather-launch-progress"><i/></div></div>}
    </div>
  </div>;
}
