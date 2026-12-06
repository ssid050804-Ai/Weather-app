import test from 'node:test';
import assert from 'node:assert/strict';
import {createCycloneService,isWaterHazard,ndmaTimestamp,selectWaterHazards,NDMA_LOCATION_ALERTS} from '../cyclone-alerts.mjs';

const now=Date.parse('2026-09-25T13:00:00Z');
const item=(changes={})=>({identifier:1,disaster_type:'Flood',severity:'ALERT',severity_color:'orange',area_description:'East Godavari',effective_start_time:'Fri Sep 25 17:00:00 IST 2026',effective_end_time:'Fri Sep 25 20:00:00 IST 2026',alert_source:'Andhra Pradesh SDMA',...changes});

test('water-hazard classifier includes disaster warnings but not ordinary rain or unrelated hazards',()=>{
  for(const name of ['Cyclone','Cyclonic storm','Tsunami','Flood','Flash Flood','Urban Flood','Storm Surge','Coastal Inundation','High Wave','Rough Sea','Cloudburst','Dam Break','GLOF','Heavy Rain','Very Heavy Rainfall','Extremely Heavy Rainfall','INCOIS warning','CWC flood bulletin'])assert.equal(isWaterHazard(name),true,name);
  for(const name of ['Moderate Rain','Light Rain','Thunderstorm','Lightning','Heat Wave','Earthquake','Forest Fire'])assert.equal(isWaterHazard(name),false,name);
});
test('NDMA IST timestamps are converted deterministically',()=>{
  assert.equal(new Date(ndmaTimestamp('Fri Sep 25 18:30:00 IST 2026')).toISOString(),'2026-09-25T13:00:00.000Z');
  assert.ok(Number.isNaN(ndmaTimestamp('not a date')));
  assert.ok(Number.isNaN(ndmaTimestamp('2026-09-25T18:30:00')));
  assert.ok(Number.isNaN(ndmaTimestamp('Fri Feb 30 18:30:00 IST 2026')));
});
test('only currently active water hazards are selected and sorted by severity',()=>{
  const selected=selectWaterHazards([item(),item({identifier:2,disaster_type:'Tsunami',severity_color:'red'}),item({identifier:3,disaster_type:'Lightning'}),item({identifier:4,effective_end_time:'Fri Sep 25 18:00:00 IST 2026'})],now);
  assert.deepEqual(selected.alerts.map(alert=>alert.id),['2','1']);assert.equal(selected.incomplete,false);
});
test('generic SDMA alerts from a marine warning source are not missed',()=>{
  const selected=selectWaterHazards([item({identifier:5,disaster_type:'SDMA Alert',warning_message:'ඕേരള തീരം INCOIS-KSDMA',severity_color:'red'})],now);
  assert.equal(selected.alerts.length,1);assert.equal(selected.alerts[0].kind,'Water hazard');
});
test('an unparseable active-looking water alert prevents a safe result',()=>{
  const selected=selectWaterHazards([item({effective_end_time:'unknown'})],now);
  assert.equal(selected.alerts.length,0);assert.equal(selected.incomplete,true);
});
test('location service requests official NDMA SACHET alerts and returns a safe empty result',async()=>{
  let request;
  const service=createCycloneService({now:()=>now,fetch:async(url,options)=>{request={url:String(url),options};return new Response(JSON.stringify({alerts:[],responseMessage:'Success'}));}});
  const result=await service(17.00517,81.77784,'IN');
  assert.equal(result.status,'available');assert.deepEqual(result.alerts,[]);
  const url=new URL(request.url);assert.equal(url.origin+url.pathname,NDMA_LOCATION_ALERTS);assert.equal(url.searchParams.get('radius'),'20');assert.equal(request.options.method,'POST');
});
test('service normalizes matching alerts and shares/caches simultaneous checks',async()=>{
  let calls=0;
  const service=createCycloneService({now:()=>now,fetch:async()=>{calls++;return new Response(JSON.stringify({alerts:[item()],responseMessage:'Success'}));}});
  const [a,b]=await Promise.all([service(17,81,'IN'),service(17,81,'IN')]);
  assert.equal(calls,1);assert.equal(a.alerts[0].kind,'Flood');assert.deepEqual(a,b);await service(17,81,'IN');assert.equal(calls,1);
});
test('provider failures are unverified and coverage is limited to India',async()=>{
  const failed=createCycloneService({fetch:async()=>{throw new Error('offline');}});
  assert.equal((await failed(17,81,'IN')).status,'unavailable');assert.equal((await failed(27.7,85.3,'NP')).status,'unsupported');assert.equal((await failed(24.8,67,'PK')).status,'unsupported');assert.equal((await failed(17,81)).status,'unsupported');
  const invalid=createCycloneService({fetch:async()=>new Response('{}')});assert.equal((await invalid(17,81,'IN')).status,'unavailable');
});
test('alert checks have a deadline even when fetch ignores abort',async()=>{
  const service=createCycloneService({timeoutMs:10,fetch:()=>new Promise(()=>{})});
  assert.equal((await service(17,81,'IN')).status,'unavailable');
});
test('unknown severe generic alerts fail closed instead of returning safe',()=>{
  const selected=selectWaterHazards([item({disaster_type:'SDMA Alert',warning_message:'മലയാളം',alert_source:'State authority',severity_color:'orange'})],now);
  assert.equal(selected.alerts.length,0);assert.equal(selected.incomplete,true);
});
