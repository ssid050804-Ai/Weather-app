import { conditionFor, type WeatherData } from './weather';

export const worlds = [
  { id: 'spring', name: 'Clear sky', eyebrow: 'A SOFTER MORNING', title: 'Let a little\nlight in.', note: 'Bright, open and calm.', mood: 'Bright', description: 'A clear first-light sky beyond a glass retreat, alpine lake and distant peaks.', quote: 'There is no hurry\nto become.' },
  { id: 'summer', name: 'Partly cloudy', eyebrow: 'ROOM TO BREATHE', title: 'Stay where\nthe light is.', note: 'Passing clouds. Open water.', mood: 'Bright', description: 'Sculpted passing clouds and sunlit water beyond a limestone Mediterranean loggia.', quote: 'A little less doing.\nA little more being.' },
  { id: 'autumn', name: 'Overcast', eyebrow: 'SOFT DIFFUSED LIGHT', title: 'A slower day.\nA gentler world.', note: 'Quiet light, no rush.', mood: 'Warm', description: 'Layered graphite clouds and sea mist surrounding a remote coastal sanctuary.', quote: 'Some things become beautiful\nwhen you let them go.' },
  { id: 'winter', name: 'Snow', eyebrow: 'THE WORLD EXHALES', title: 'Find warmth\nin the quiet.', note: 'Soft flakes and silver air.', mood: 'Quiet', description: 'Fine snow over an alpine threshold, sculptural pines and a deep winter valley.', quote: 'Even the quietest days\nhave something to give.' },
  { id: 'rain', name: 'Rain', eyebrow: 'A MOMENT OF STILLNESS', title: 'Let the world\nwash over you.', note: 'Rain, mist and reflections.', mood: 'Quiet', description: 'Monsoon rain and moving mist beyond a teak pavilion in a lush rainforest valley.', quote: 'You do not have to fill\nevery quiet moment.' },
  { id: 'night', name: 'Night sky', eyebrow: 'SAME SKY. DIFFERENT DREAMS.', title: 'The day rests.\nSo can you.', note: 'Moonlight, stars and quiet.', mood: 'Quiet', description: 'A crescent moon above a private rooftop garden, silver water and distant city lights.', quote: 'Let today be enough.\nTomorrow can wait.' },
] as const;
export type WorldId = typeof worlds[number]['id'];
export type WorldChoice = WorldId | 'auto';
export type Atmosphere = 'automatic' | 'sol' | 'luna' | 'mist' | 'forest' | 'aurora';
export const atmospheres: {id:Atmosphere;name:string;note:string;image:WorldId}[] = [
  {id:'automatic',name:'Automatic',note:'In rhythm with your weather',image:'spring'},
  {id:'sol',name:'Sol',note:'Warm & optimistic',image:'autumn'},
  {id:'luna',name:'Luna',note:'Dark & peaceful',image:'night'},
  {id:'mist',name:'Mist',note:'Soft & unhurried',image:'rain'},
  {id:'forest',name:'Forest',note:'Deep & natural',image:'summer'},
  {id:'aurora',name:'Aurora',note:'Dreamlike & luminous',image:'winter'},
];
// Stored world ids remain stable, but every id now points to a weather-first
// scene from one coherent landscape system instead of a seasonal postcard.
const worldImages: Record<WorldId,string> = {
  spring: '/images/worlds/clear-v3.jpg',
  summer: '/images/worlds/partly-cloudy-v3.jpg',
  autumn: '/images/worlds/overcast-v3.jpg',
  rain: '/images/worlds/rain-v3.jpg',
  winter: '/images/worlds/snow-v3.jpg',
  night: '/images/worlds/night-lake-v4.png',
};
export const worldImage = (id:WorldId) => worldImages[id];
export function resolveWorld(data:WeatherData|null, choice:WorldChoice):WorldId {
  if (choice !== 'auto') return choice;
  const kind=conditionFor(data?.current.weathercode).kind;
  if (kind==='rain'||kind==='storm'||kind==='fog') return 'rain';
  if (kind==='snow') return 'winter';
  if (data?.current.isDay===false||data?.current.isDay===0) return 'night';
  // Forecast providers can briefly flip a WMO code around a cloud boundary.
  // Prefer the measured cloud-cover band so a refresh does not jump from a
  // gray sky to a bright image for a one-code fluctuation.
  const cloudcover = data?.current.cloudcover;
  if (kind === 'clear') {
    if (cloudcover != null && cloudcover >= 75) return 'autumn';
    return data?.current.weathercode === 0 ? 'spring' : 'summer';
  }
  if (kind === 'cloudy') return data?.current.weathercode === 3 ? 'autumn' : 'summer';
  return 'summer';
}
export function readPreference<T>(key:string,fallback:T):T {
  try {return JSON.parse(localStorage.getItem(key)||'null') ?? fallback;} catch {return fallback;}
}
export function savePreference(key:string,value:unknown) {
  try {localStorage.setItem(key,JSON.stringify(value));return true;} catch {return false;}
}
