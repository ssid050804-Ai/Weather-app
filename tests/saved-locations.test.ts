import test from 'node:test';
import assert from 'node:assert/strict';
import {removeSavedLocation} from '../src/savedLocations';
import type {Location} from '../src/weather';

const city:Location={name:'Moradabad',latitude:28.83893,longitude:78.77684};
const other:Location={name:'Hyderabad',latitude:17.38405,longitude:78.45636};

test('saved location deletion persists, preserves other places and does not mutate the current place',()=>{
  const saved=Object.freeze([Object.freeze(city),Object.freeze(other)]);
  const writes=new Map<string,string>();
  const previous=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{setItem:(key:string,value:string)=>writes.set(key,value)}});
  try{
    const next=removeSavedLocation(saved,city);
    assert.deepEqual(next,[other]);
    assert.deepEqual(JSON.parse(writes.get('weather-cities')!),[other]);
    assert.deepEqual(saved,[city,other]);
    assert.equal(city.name,'Moradabad');
    assert.deepEqual(removeSavedLocation(next!,other),[]);
    assert.deepEqual(JSON.parse(writes.get('weather-cities')!),[]);
  }finally{
    if(previous)Object.defineProperty(globalThis,'localStorage',previous);
    else Reflect.deleteProperty(globalThis,'localStorage');
  }
});

test('deletion matches coordinates rather than a shared city name',()=>{
  const sameName={...other,name:city.name};
  const previous=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{setItem:()=>{}}});
  try{
    assert.deepEqual(removeSavedLocation([city,sameName],{...city,name:'Morādābād'}),[sameName]);
  }finally{
    if(previous)Object.defineProperty(globalThis,'localStorage',previous);
    else Reflect.deleteProperty(globalThis,'localStorage');
  }
});

test('failed persistence reports failure without removing any saved locations',()=>{
  const saved=Object.freeze([city,other]);
  const previous=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{setItem:()=>{throw new Error('Storage unavailable');}}});
  try{
    assert.equal(removeSavedLocation(saved,city),null);
    assert.deepEqual(saved,[city,other]);
  }finally{
    if(previous)Object.defineProperty(globalThis,'localStorage',previous);
    else Reflect.deleteProperty(globalThis,'localStorage');
  }
});
