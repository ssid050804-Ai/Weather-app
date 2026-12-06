import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveWorld, worldImage, worlds } from '../src/worlds';
import type { WeatherData, CurrentWeather } from '../src/weather';

function weather(current: Partial<CurrentWeather> = {}, latitude = 28.6): WeatherData {
  return {
    latitude, longitude: 77.2, timezone: 'Asia/Kolkata',
    current: {
      temperature: 24, apparentTemperature: 26, humidity: 70,
      windspeed: 12, winddirection: 180, windGust: 20, weathercode: 0,
      cloudcover: 15, pressure: 1008, dewPoint: 18, visibility: 10000,
      precipitation: 0, uvindex: 4, isDay: true, time: '2026-09-13T12:30',
      ...current,
    },
    hourly: [], daily: [], airQuality: null, updatedAt: '2026-09-13T07:00:00Z', stale: false,
  };
}

test('automatic worlds prioritize rain, thunderstorms, fog and snow over nighttime and season', () => {
  for (const code of [45, 48, 51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82, 95, 96, 99]) {
    for (const isDay of [true, false, 0]) {
      assert.equal(resolveWorld(weather({ weathercode: code, isDay, time: '2026-12-03T22:00' }), 'auto'), 'rain', `WMO ${code}, isDay ${isDay}`);
    }
  }
  for (const code of [71, 73, 75, 77, 85, 86]) {
    assert.equal(resolveWorld(weather({ weathercode: code, isDay: false, time: '2026-06-03T22:00' }), 'auto'), 'winter', `WMO ${code}`);
  }
});

test('clear and cloudy nights select the night weather background', () => {
  for (const weathercode of [0, 1, 2, 3, null]) {
    for (const isDay of [false, 0]) assert.equal(resolveWorld(weather({ weathercode, isDay }), 'auto'), 'night');
  }
  for (const isDay of [true, 1, null]) assert.equal(resolveWorld(weather({ isDay }), 'auto'), 'spring');
});

test('daytime clear and cloud codes select weather backgrounds independent of calendar month', () => {
  assert.equal(resolveWorld(weather({ weathercode: 0, time: '2026-03-01T12:30' }), 'auto'), 'spring');
  assert.equal(resolveWorld(weather({ weathercode: 1, time: '2026-09-01T12:30' }), 'auto'), 'summer');
  assert.equal(resolveWorld(weather({ weathercode: 2, time: '2026-12-01T12:30' }), 'auto'), 'summer');
  assert.equal(resolveWorld(weather({ weathercode: 3, time: '2026-06-01T12:30' }), 'auto'), 'autumn');
  assert.equal(resolveWorld(weather({ weathercode: 0, cloudcover: 91, time: '2026-06-01T12:30' }), 'auto'), 'autumn');
});

test('every explicit world preview wins without changing live weather or requiring loaded weather', () => {
  const data = weather({ weathercode: 95, isDay: false, precipitation: 7.4 });
  const original = structuredClone(data);
  Object.freeze(data.current);
  Object.freeze(data.hourly);
  Object.freeze(data.daily);
  Object.freeze(data);
  for (const { id } of worlds) {
    assert.equal(resolveWorld(data, id), id);
    assert.equal(resolveWorld(null, id), id);
  }
  assert.deepEqual(data, original);
  assert.equal(resolveWorld(data, 'auto'), 'rain');
});

test('every weather atmosphere has distinct artwork', () => {
  const images = worlds.map(world => worldImage(world.id));
  assert.equal(new Set(images).size, worlds.length);
  assert.equal(worldImage('spring'), '/images/worlds/clear-v3.jpg');
  assert.equal(worldImage('autumn'), '/images/worlds/overcast-v3.jpg');
  assert.equal(worldImage('rain'), '/images/worlds/rain-v3.jpg');
});
