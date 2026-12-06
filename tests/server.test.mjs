import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from '../server.mjs';

const forecast = () => ({
  timezone: 'Asia/Kolkata',
  current: {
    time: '2026-09-12T15:15', temperature_2m: 30, apparent_temperature: 34,
    relative_humidity_2m: 75, wind_speed_10m: 8, wind_direction_10m: 240,
    weather_code: 61, is_day: 1, precipitation: 0,
  },
  hourly: {
    time: ['2026-09-12T15:00', '2026-09-12T16:00'],
    temperature_2m: [30, null], weather_code: [61, 3],
    precipitation_probability: [60, 20], is_day: [1, 0],
  },
  daily: {
    time: ['2026-09-12'], temperature_2m_max: [32], temperature_2m_min: [24],
    weather_code: [61], sunrise: ['2026-09-12T05:48'], sunset: ['2026-09-12T18:12'],
  },
});
const air = { current: { us_aqi: 42, pm2_5: 8, pm10: 19 } };
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });
const mockFetch = async (url) => json(url.hostname === 'air-quality-api.open-meteo.com' ? air : forecast());

async function serve(t, options = {}) {
  const server = createServer({ fetch: mockFetch, ...options });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve) => {
    server.close(resolve);
    server.closeAllConnections();
  }));
  const base = `http://127.0.0.1:${server.address().port}`;
  return async (path, init) => {
    const response = await fetch(base + path, init);
    return { status: response.status, headers: response.headers, body: await response.json() };
  };
}

test('health, unsupported methods and unknown routes return JSON without upstream calls', async (t) => {
  const request = await serve(t, { fetch: () => { throw new Error('unexpected upstream call'); } });
  assert.equal((await request('/api/healthz')).body.ok, true);
  const method = await request('/api/weather', { method: 'POST' });
  assert.equal(method.status, 405);
  assert.equal(method.headers.get('allow'), 'GET');
  assert.equal((await request('/unknown')).status, 404);
});

test('coordinates reject missing, empty, non-finite and out-of-range values before fetching', async (t) => {
  let calls = 0;
  const request = await serve(t, { fetch: () => { calls++; throw new Error('unexpected'); } });
  for (const query of ['lat=0', 'lat=&lon=0', 'lat=%20&lon=0', 'lat=NaN&lon=0', 'lat=Infinity&lon=0', 'lat=91&lon=0', 'lat=0&lon=-181']) {
    const result = await request(`/api/weather?${query}`);
    assert.equal(result.status, 400, query);
    assert.equal(result.body.code, 'INVALID_COORDINATES');
  }
  assert.equal(calls, 0);
});

test('normalizes real readings and preserves unavailable values as null, including zero', async (t) => {
  const timestamp = Date.parse('2026-09-12T09:45:00Z');
  const urls = [];
  const request = await serve(t, { now: () => timestamp, fetch: async (url) => {
    urls.push(url);
    return mockFetch(url);
  } });
  const { status, body } = await request('/api/weather?lat=0&lon=0');
  assert.equal(status, 200);
  assert.equal(body.latitude, 0);
  assert.equal(body.current.temperature, 30);
  assert.equal(body.current.precipitation, 0);
  assert.equal(body.current.pressure, null);
  assert.equal(body.current.isDay, true);
  assert.equal(body.hourly[1].temperature, null);
  assert.equal(body.hourly[1].isDay, false);
  assert.equal(body.daily[0].precipitationSum, null);
  assert.deepEqual(body.airQuality, { usAqi: 42, pm25: 8, pm10: 19 });
  assert.equal(body.updatedAt, '2026-09-12T09:45:00.000Z');
  assert.equal(body.stale, false);
  const url = urls.find((item) => item.hostname === 'api.open-meteo.com');
  assert.equal(url.searchParams.get('forecast_hours'), '48');
  assert.equal(url.searchParams.get('forecast_days'), '7');
  assert.equal(url.searchParams.get('timezone'), 'auto');
  assert.equal(url.searchParams.get('models'), 'best_match');
  assert.equal(url.searchParams.get('cell_selection'), 'land');
});

test('manual refresh bypasses the fresh cache and requests a new provider reading', async (t) => {
  let calls = 0;
  const request = await serve(t, { fetch: async (url) => { calls++; return mockFetch(url); } });
  await request('/api/weather?lat=17&lon=81');
  await request('/api/weather?lat=17&lon=81');
  assert.equal(calls, 2);
  await request('/api/weather?lat=17&lon=81&refresh=1');
  assert.equal(calls, 4);
});

test('official alert cache is separate and refreshes after one minute', async (t) => {
  let timestamp = 0, alertCalls = 0;
  const request = await serve(t, { now: () => timestamp, fetch: async (url) => {
    if (url.hostname === 'sachet.ndma.gov.in') { alertCalls++; return json({ alerts: [], responseMessage: 'Success' }); }
    return mockFetch(url);
  } });
  const path = '/api/alerts?lat=17&lon=81&country=IN';
  assert.equal((await request(path)).body.status, 'available');
  assert.equal((await request(path)).body.status, 'available');
  assert.equal(alertCalls, 1);
  timestamp += 60_000;
  assert.equal((await request(path)).body.status, 'available');
  assert.equal(alertCalls, 2);
});

test('simultaneous requests share upstream work and fresh data is cached for five minutes', async (t) => {
  let calls = 0;
  let timestamp = Date.parse('2026-09-12T09:45:00Z');
  const request = await serve(t, { now: () => timestamp, fetch: async (url) => {
    calls++;
    await new Promise((resolve) => setTimeout(resolve, 20));
    return mockFetch(url);
  } });
  const results = await Promise.all(Array.from({ length: 6 }, () => request('/api/weather?lat=17&lon=81')));
  assert.ok(results.every((result) => result.status === 200));
  assert.equal(calls, 2);
  timestamp += 299_999;
  await request('/api/weather?lat=17&lon=81');
  assert.equal(calls, 2);
  timestamp += 1;
  await request('/api/weather?lat=17&lon=81');
  assert.equal(calls, 4);
});

test('temporary failures serve explicitly stale data for at most fifteen minutes without changing updatedAt', async (t) => {
  let timestamp = Date.parse('2026-09-12T09:45:00Z');
  let fail = false;
  const request = await serve(t, { now: () => timestamp, fetch: async (url) => fail ? json({}, 503) : mockFetch(url) });
  const initial = await request('/api/weather?lat=17&lon=81');
  timestamp += 300_001;
  fail = true;
  const fallback = await request('/api/weather?lat=17&lon=81');
  assert.equal(fallback.status, 200);
  assert.equal(fallback.body.stale, true);
  assert.equal(fallback.body.updatedAt, initial.body.updatedAt);
  timestamp += 600_000;
  const expired = await request('/api/weather?lat=17&lon=81');
  assert.equal(expired.status, 502);
  assert.equal(expired.body.code, 'UPSTREAM_UNAVAILABLE');
});

test('non-temporary upstream errors never reuse stale readings', async (t) => {
  let timestamp = 0;
  let fail = false;
  const request = await serve(t, { now: () => timestamp, fetch: async (url) => fail ? json({}, 400) : mockFetch(url) });
  await request('/api/weather?lat=17&lon=81');
  timestamp += 300_001;
  fail = true;
  assert.equal((await request('/api/weather?lat=17&lon=81')).status, 502);
});

test('bounded cache evicts the least recently used location', async (t) => {
  let calls = 0;
  const request = await serve(t, { maxCacheEntries: 2, fetch: async (url) => { calls++; return mockFetch(url); } });
  await request('/api/weather?lat=1&lon=1');
  await request('/api/weather?lat=2&lon=2');
  await request('/api/weather?lat=1&lon=1');
  await request('/api/weather?lat=3&lon=3');
  assert.equal(calls, 6);
  await request('/api/weather?lat=2&lon=2');
  assert.equal(calls, 8);
});

test('air-quality failure does not block core weather', async (t) => {
  const request = await serve(t, { fetch: async (url) => url.hostname === 'air-quality-api.open-meteo.com' ? json({}, 503) : mockFetch(url) });
  const result = await request('/api/weather?lat=17&lon=81');
  assert.equal(result.status, 200);
  assert.equal(result.body.current.temperature, 30);
  assert.equal(result.body.airQuality, null);
});

test('air-quality timeout is independently bounded even when a fetch ignores abort', async (t) => {
  const request = await serve(t, { airQualityTimeoutMs: 15, fetch: async (url) => (
    url.hostname === 'air-quality-api.open-meteo.com' ? new Promise(() => {}) : mockFetch(url)
  ) });
  const result = await request('/api/weather?lat=17&lon=81');
  assert.equal(result.status, 200);
  assert.equal(result.body.airQuality, null);
});

test('upstream timeout returns a useful 504 error', async (t) => {
  const request = await serve(t, { timeoutMs: 15, fetch: async () => new Promise(() => {}) });
  const result = await request('/api/weather?lat=17&lon=81');
  assert.equal(result.status, 504);
  assert.equal(result.body.code, 'UPSTREAM_TIMEOUT');
  assert.match(result.body.error, /try again/i);
});

test('incomplete upstream data is rejected instead of presenting a fabricated forecast', async (t) => {
  const request = await serve(t, { fetch: async () => json({ current: {} }) });
  const result = await request('/api/weather?lat=17&lon=81');
  assert.equal(result.status, 502);
  assert.equal(result.body.code, 'INVALID_UPSTREAM_RESPONSE');
});

test('missing critical current readings, invalid timezone and misaligned forecast arrays are rejected', async (t) => {
  for (const mutate of [
    (data) => { delete data.current.weather_code; },
    (data) => { data.current.weather_code = 999; },
    (data) => { data.timezone = 'Not/A_Timezone'; },
    (data) => { data.hourly.weather_code = []; },
    (data) => { data.daily.temperature_2m_max = []; },
    (data) => { data.current.temperature_2m = 999; },
    (data) => { data.daily.temperature_2m_min[0] = 40; },
    (data) => { data.current.time = '2026-99-99T25:70'; },
  ]) {
    const request = await serve(t, { fetch: async (url) => {
      if (url.hostname === 'air-quality-api.open-meteo.com') return json(air);
      const data = forecast(); mutate(data); return json(data);
    } });
    const result = await request('/api/weather?lat=17&lon=81');
    assert.equal(result.status, 502);
    assert.equal(result.body.code, 'INVALID_UPSTREAM_RESPONSE');
  }
});

test('search validates, encodes names, normalizes results and handles no matches', async (t) => {
  const seen = [];
  const request = await serve(t, { fetch: async (url) => {
    seen.push(url);
    return json(url.searchParams.get('name') === 'unknown' ? {} : {
      results: [
        { id: 1, name: 'Hyderabad', latitude: 17.38, longitude: 78.48, country: 'India', country_code: 'IN', admin1: 'Telangana', timezone: 'Asia/Kolkata' },
        { id: 2, name: 'Invalid', latitude: null, longitude: 1 },
      ],
    });
  } });
  assert.equal((await request('/api/search?q=')).status, 400);
  assert.equal((await request('/api/search?q=a')).status, 400);
  assert.equal((await request(`/api/search?q=${'a'.repeat(101)}`)).status, 400);
  const result = await request('/api/search?q=Hyderabad%2C%20India');
  assert.equal(result.status, 200);
  assert.equal(result.body.results.length, 1);
  assert.equal(result.body.results[0].countryCode, 'IN');
  assert.equal(seen[0].searchParams.get('name'), 'Hyderabad, India');
  assert.deepEqual((await request('/api/search?q=unknown')).body.results, []);
});
