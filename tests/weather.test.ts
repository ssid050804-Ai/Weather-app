import assert from 'node:assert/strict';
import test from 'node:test';
import {
  conditionFor, formatHour, formatTemperature, getSeason, sceneFor,
  upcomingHours, weekday, windSpeed, type WeatherData,
} from '../src/weather.ts';

function weather(overrides: Partial<WeatherData> = {}): WeatherData {
  return {
    latitude: 17.005, longitude: 81.778, timezone: 'Asia/Kolkata',
    current: {
      temperature: 29, apparentTemperature: 33, humidity: 80,
      windspeed: 12, winddirection: 180, windGust: 21, weathercode: 2,
      cloudcover: 40, pressure: 1008, dewPoint: 25, visibility: 10000,
      precipitation: 0, uvindex: 5, isDay: true, time: '2026-09-12T15:15',
    },
    hourly: [], daily: [], airQuality: null, updatedAt: '2026-09-12T09:45:00Z',
    ...overrides,
  };
}

test('all four seasons use the place’s month and reverse in the southern hemisphere', () => {
  const examples = [
    ['2026-03-01T00:00', 'spring', 'autumn'],
    ['2026-06-01T00:00', 'summer', 'winter'],
    ['2026-09-01T00:00', 'autumn', 'spring'],
    ['2026-12-01T00:00', 'winter', 'summer'],
    ['2026-02-28T23:59', 'winter', 'summer'],
  ] as const;
  for (const [date, northern, southern] of examples) {
    assert.equal(getSeason(date, 17), northern);
    assert.equal(getSeason(date, -33), southern);
  }
  assert.equal(getSeason('2026-09-01T00:00+14:00', 17), 'autumn');
});

test('rain, snow and storm WMO codes keep their real condition', () => {
  for (const code of [51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82]) assert.equal(conditionFor(code).kind, 'rain');
  for (const code of [71, 73, 75, 77, 85, 86]) assert.equal(conditionFor(code).kind, 'snow');
  for (const code of [95, 96, 99]) assert.equal(conditionFor(code).kind, 'storm');
  assert.equal(conditionFor(48).kind, 'fog');
  assert.equal(conditionFor(0).label, 'Clear sky');
  assert.equal(conditionFor(null).label, 'Weather unavailable');
  assert.equal(conditionFor(100).label, 'Weather unavailable');
});

test('automatic artwork prioritizes precipitation while preview never changes live data', () => {
  const data = weather();
  assert.equal(sceneFor(data), '/images/landscapes/autumn.jpg');
  data.current.weathercode = 63;
  const beforePreview = structuredClone(data);
  assert.equal(sceneFor(data), '/images/landscapes/rain.jpg');
  assert.equal(sceneFor(data, 'spring'), '/images/landscapes/spring.jpg');
  assert.deepEqual(data, beforePreview);
  data.current.weathercode = 95;
  assert.equal(sceneFor(data), '/images/landscapes/rain.jpg');
  data.current.weathercode = 73;
  assert.equal(sceneFor(data), '/images/landscapes/winter.jpg');
});

test('temperature and wind conversions preserve zero and never invent missing readings', () => {
  assert.equal(formatTemperature(0), '0°');
  assert.equal(formatTemperature(0, 'imperial'), '32°');
  assert.equal(formatTemperature(-40, 'imperial'), '-40°');
  assert.equal(formatTemperature(29.6), '30°');
  assert.equal(windSpeed(16.09344, 'imperial'), '10 mph');
  assert.equal(windSpeed(0), '0 km/h');
  for (const value of [null, undefined, Number.NaN, Infinity]) {
    assert.equal(formatTemperature(value), '—');
    assert.equal(windSpeed(value), '—');
  }
});

test('calendar and hour labels honor location time across midnight and offset boundaries', () => {
  assert.equal(weekday('2026-09-12'), 'Sat');
  assert.equal(weekday('2026-09-13T00:00+14:00'), 'Sun');
  assert.equal(weekday('2026-02-30'), '—');
  assert.equal(formatHour('2026-09-12T00:15'), '12 AM');
  assert.equal(formatHour('2026-09-12T12:00'), '12 PM');
  assert.equal(formatHour('2026-09-12T23:15-10:00'), '11 PM');
  assert.equal(formatHour('2026-09-12T25:00'), '—');
  assert.equal(formatHour('invalid'), '—');
});

test('upcoming forecast includes the current local hour and crosses midnight without machine timezone shifts', () => {
  const data = weather({ timezone: 'Pacific/Kiritimati' });
  data.current.time = '2026-09-12T23:45';
  const hours = ['2026-09-13T01:00', '2026-09-12T22:00', '2026-09-13T00:00', '2026-09-12T23:00'];
  data.hourly = hours.map(time => ({
    time, temperature: 22, weathercode: 0, precipitationProbability: 0,
    precipitationAmount: 0, windspeed: 8, uvIndex: 0, isDay: false,
  }));
  assert.deepEqual(upcomingHours(data).map(hour => hour.time), [
    '2026-09-12T23:00', '2026-09-13T00:00', '2026-09-13T01:00',
  ]);
  assert.equal(upcomingHours(data, 2).length, 2);
  assert.deepEqual(data.hourly.map(hour => hour.time), hours, 'source forecast order is not mutated');
  data.current.time = 'invalid';
  assert.deepEqual(upcomingHours(data), []);
});
