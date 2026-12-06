import http from 'node:http';
import { pathToFileURL } from 'node:url';
import {createCycloneService} from './cyclone-alerts.mjs';

const MINUTE = 60_000;
const WEATHER_CODES = new Set([0,1,2,3,45,48,51,53,55,56,57,61,63,65,66,67,71,73,75,77,80,81,82,85,86,95,96,99]);
const CURRENT_FIELDS = [
  'temperature_2m', 'apparent_temperature', 'relative_humidity_2m',
  'wind_speed_10m', 'wind_direction_10m', 'wind_gusts_10m', 'weather_code',
  'cloud_cover', 'pressure_msl', 'dew_point_2m', 'visibility', 'precipitation',
  'uv_index', 'is_day',
];
const HOURLY_FIELDS = [
  'temperature_2m', 'weather_code', 'precipitation_probability',
  'precipitation', 'wind_speed_10m', 'uv_index', 'is_day',
];
const DAILY_FIELDS = [
  'temperature_2m_max', 'temperature_2m_min', 'weather_code',
  'precipitation_probability_max', 'precipitation_sum', 'uv_index_max',
  'sunrise', 'sunset', 'wind_speed_10m_max',
];

class ApiError extends Error {
  constructor(status, code, message, retryable = false) {
    super(message);
    this.status = status;
    this.code = code;
    this.retryable = retryable;
  }
}

const numberOrNull = (value) => typeof value === 'number' && Number.isFinite(value) ? value : null;
const boundedOrNull = (value, min, max) => typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max ? value : null;
const textOrNull = (value) => typeof value === 'string' && value.length ? value : null;
const dayOrNull = (value) => value === 1 ? true : value === 0 ? false : null;
const knownWeatherCode = (value) => typeof value === 'number' && WEATHER_CODES.has(value);
// Tiny model drizzle amounts with low cloud cover are commonly false positives
// for the current sky. Present them as partly cloudy instead of claiming rain.
const displayWeatherCode = (code, precipitation, cloudcover) =>
  (code === 51 || code === 53 || code === 61) &&
  typeof precipitation === 'number' && precipitation <= 0.1 &&
  typeof cloudcover === 'number' && cloudcover < 60 ? 2 : code;
function localDate(value) {
  const match = typeof value === 'string' && /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return date.getUTCFullYear() === Number(match[1]) && date.getUTCMonth() === Number(match[2]) - 1 && date.getUTCDate() === Number(match[3]);
}
const localDateTime = (value) => typeof value === 'string' && localDate(value.slice(0,10)) && /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(value);
const aligned = (series, length, fields) => fields.every((field) => Array.isArray(series?.[field]) && series[field].length >= length);
function validTimeZone(value) {
  if (!textOrNull(value)) return false;
  try { new Intl.DateTimeFormat('en', { timeZone: value }).format(0); return true; }
  catch { return false; }
}

function coordinate(params, name, min, max) {
  const raw = params.get(name);
  const value = raw === null || raw.trim() === '' ? NaN : Number(raw);
  if (!Number.isFinite(value) || value < min || value > max) {
    throw new ApiError(400, 'INVALID_COORDINATES', `${name} must be a number between ${min} and ${max}.`);
  }
  return value;
}

function endpoint(base, params) {
  const url = new URL(base);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, String(value));
  return url;
}

const OPEN_WEATHER_TO_WMO = (code) => {
  if (!Number.isFinite(code)) return null;
  if (code >= 200 && code < 300) return code >= 210 && code < 233 ? 95 : 95;
  if (code >= 300 && code < 400) return 51;
  if (code >= 500 && code < 600) {
    if (code === 511) return 66;
    if (code >= 520) return code === 522 || code === 531 ? 82 : 81;
    if (code >= 502) return 65;
    return 61;
  }
  if (code >= 600 && code < 700) {
    if (code === 611 || code === 612 || code === 613 || code === 615 || code === 616) return 66;
    if (code >= 620 && code <= 621) return 85;
    return 75;
  }
  if (code >= 700 && code < 800) return 45;
  if (code === 800) return 0;
  if (code === 801) return 1;
  if (code === 802) return 2;
  if (code >= 803) return 3;
  return null;
};

function localIsoFromEpoch(epoch, timezone) {
  if (!Number.isFinite(epoch) || !validTimeZone(timezone)) return null;
  const parts = new Intl.DateTimeFormat('en', {
    timeZone: timezone,
    hour12: false,
    hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(new Date(epoch * 1000));
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  if (!values.year || !values.month || !values.day || !values.hour || !values.minute || !values.second) return null;
  return `${values.year}-${values.month}-${values.day}T${values.hour}:${values.minute}:${values.second}`;
}

function openWeatherAmount(item) {
  const rain = Number(item?.rain?.['1h'] ?? item?.rain ?? 0);
  const snow = Number(item?.snow?.['1h'] ?? item?.snow ?? 0);
  return Number.isFinite(rain) || Number.isFinite(snow) ? Math.max(0, (Number.isFinite(rain) ? rain : 0) + (Number.isFinite(snow) ? snow : 0)) : null;
}

function openWeatherForecast(data, air, latitude, longitude, fetchedAt) {
  const timezone = textOrNull(data?.timezone);
  const currentSource = data?.current;
  const hourlySource = Array.isArray(data?.hourly) ? data.hourly : [];
  const dailySource = Array.isArray(data?.daily) ? data.daily : [];
  if (!timezone || !currentSource || hourlySource.length < 1 || dailySource.length < 7) {
    throw new ApiError(502, 'INVALID_UPSTREAM_RESPONSE', 'The weather provider returned incomplete forecast data. Please try again.', true);
  }
  const currentTime = localIsoFromEpoch(Number(currentSource.dt), timezone);
  const currentWeather = currentSource.weather?.[0];
  const currentCode = OPEN_WEATHER_TO_WMO(Number(currentWeather?.id));
  const currentAmount = openWeatherAmount(currentSource);
  const current = {
    time: currentTime,
    temperature_2m: currentSource.temp,
    apparent_temperature: currentSource.feels_like,
    relative_humidity_2m: currentSource.humidity,
    wind_speed_10m: Number.isFinite(currentSource.wind_speed) ? currentSource.wind_speed * 3.6 : null,
    wind_direction_10m: currentSource.wind_deg,
    wind_gusts_10m: Number.isFinite(currentSource.wind_gust) ? currentSource.wind_gust * 3.6 : null,
    weather_code: currentCode,
    cloud_cover: currentSource.clouds,
    pressure_msl: currentSource.pressure,
    dew_point_2m: currentSource.dew_point,
    visibility: currentSource.visibility,
    precipitation: currentAmount,
    uv_index: currentSource.uvi,
    is_day: typeof currentWeather?.icon === 'string' ? currentWeather.icon.endsWith('d') ? 1 : 0 : null,
  };
  const hourly = hourlySource.slice(0, 48).map((item) => {
    const weather = item?.weather?.[0];
    return {
      time: localIsoFromEpoch(Number(item?.dt), timezone),
      temperature: item?.temp,
      weathercode: OPEN_WEATHER_TO_WMO(Number(weather?.id)),
      precipitationProbability: Number.isFinite(item?.pop) ? item.pop * 100 : null,
      precipitationAmount: openWeatherAmount(item),
      windspeed: Number.isFinite(item?.wind_speed) ? item.wind_speed * 3.6 : null,
      uvIndex: item?.uvi,
      isDay: typeof weather?.icon === 'string' ? weather.icon.endsWith('d') : null,
    };
  });
  const daily = dailySource.slice(0, 7).map((item) => {
    const weather = item?.weather?.[0];
    const date = localIsoFromEpoch(Number(item?.dt), timezone)?.slice(0, 10);
    return {
      date,
      temperatureMax: item?.temp?.max,
      temperatureMin: item?.temp?.min,
      weathercode: OPEN_WEATHER_TO_WMO(Number(weather?.id)),
      precipitationProbabilityMax: Number.isFinite(item?.pop) ? item.pop * 100 : null,
      precipitationSum: Number.isFinite(item?.rain) || Number.isFinite(item?.snow) ? (Number(item?.rain ?? 0) + Number(item?.snow ?? 0)) : null,
      uvIndexMax: item?.uvi,
      sunrise: localIsoFromEpoch(Number(item?.sunrise), timezone),
      sunset: localIsoFromEpoch(Number(item?.sunset), timezone),
      windspeedMax: Number.isFinite(item?.wind_speed) ? item.wind_speed * 3.6 : null,
    };
  });
  const airCurrent = air?.list?.[0];
  const airQuality = airCurrent ? {
    us_aqi: Number.isFinite(airCurrent.main?.aqi) ? airCurrent.main.aqi * 20 : null,
    pm2_5: airCurrent.components?.pm2_5,
    pm10: airCurrent.components?.pm10,
  } : null;
  return normalizeWeather({ latitude, longitude, timezone, current, hourly: {
    time: hourly.map((item) => item.time),
    temperature_2m: hourly.map((item) => item.temperature),
    weather_code: hourly.map((item) => item.weathercode),
    precipitation_probability: hourly.map((item) => item.precipitationProbability),
    precipitation: hourly.map((item) => item.precipitationAmount),
    wind_speed_10m: hourly.map((item) => item.windspeed),
    uv_index: hourly.map((item) => item.uvIndex),
    is_day: hourly.map((item) => item.isDay ? 1 : 0),
  }, daily: {
    time: daily.map((item) => item.date),
    temperature_2m_max: daily.map((item) => item.temperatureMax),
    temperature_2m_min: daily.map((item) => item.temperatureMin),
    weather_code: daily.map((item) => item.weathercode),
    precipitation_probability_max: daily.map((item) => item.precipitationProbabilityMax),
    precipitation_sum: daily.map((item) => item.precipitationSum),
    uv_index_max: daily.map((item) => item.uvIndexMax),
    sunrise: daily.map((item) => item.sunrise),
    sunset: daily.map((item) => item.sunset),
    wind_speed_10m_max: daily.map((item) => item.windspeedMax),
  } }, { current: airQuality }, latitude, longitude, fetchedAt);
}

function normalizeWeather(data, air, latitude, longitude, fetchedAt) {
  if (!data || !data.current || !localDateTime(data.current.time)
    || !Array.isArray(data.hourly?.time) || !data.hourly.time.length
    || !Array.isArray(data.daily?.time) || !data.daily.time.length
    || !validTimeZone(data.timezone)
    || boundedOrNull(data.current.temperature_2m,-100,70) === null
    || !knownWeatherCode(data.current.weather_code)
    || dayOrNull(data.current.is_day) === null
    || !data.hourly.time.every(localDateTime)
    || !data.daily.time.every(localDate)
    || !aligned(data.hourly, data.hourly.time.length, ['temperature_2m','weather_code','is_day'])
    || !aligned(data.daily, data.daily.time.length, ['temperature_2m_max','temperature_2m_min','weather_code','sunrise','sunset'])
    || numberOrNull(data.hourly.temperature_2m[0]) === null
    || !knownWeatherCode(data.hourly.weather_code[0])
    || data.daily.time.some((_,i)=>boundedOrNull(data.daily.temperature_2m_max[i],-100,70)===null
      || boundedOrNull(data.daily.temperature_2m_min[i],-100,70)===null
      || data.daily.temperature_2m_max[i]<data.daily.temperature_2m_min[i]
      || !knownWeatherCode(data.daily.weather_code[i])
      || !localDateTime(data.daily.sunrise[i])||!localDateTime(data.daily.sunset[i]))) {
    throw new ApiError(502, 'INVALID_UPSTREAM_RESPONSE', 'The weather provider returned incomplete forecast data. Please try again.', true);
  }
  const c = data.current;
  const h = data.hourly;
  const d = data.daily;
  const airCurrent = air?.current;
  const n = numberOrNull;
  return {
    latitude,
    longitude,
    timezone: data.timezone,
    current: {
      temperature: boundedOrNull(c.temperature_2m,-100,70),
      apparentTemperature: boundedOrNull(c.apparent_temperature,-120,90),
      humidity: boundedOrNull(c.relative_humidity_2m,0,100),
      windspeed: boundedOrNull(c.wind_speed_10m,0,500),
      winddirection: boundedOrNull(c.wind_direction_10m,0,360),
      windGust: boundedOrNull(c.wind_gusts_10m,0,500),
      weathercode: displayWeatherCode(n(c.weather_code), n(c.precipitation), boundedOrNull(c.cloud_cover,0,100)),
      cloudcover: boundedOrNull(c.cloud_cover,0,100),
      pressure: boundedOrNull(c.pressure_msl,800,1100),
      dewPoint: boundedOrNull(c.dew_point_2m,-120,70),
      visibility: boundedOrNull(c.visibility,0,1_000_000),
      precipitation: boundedOrNull(c.precipitation,0,5_000),
      uvindex: boundedOrNull(c.uv_index,0,50),
      isDay: dayOrNull(c.is_day),
      time: c.time,
    },
    hourly: h.time.slice(0, 48).map((time, i) => ({
      time: textOrNull(time),
      temperature: boundedOrNull(h.temperature_2m?.[i],-100,70),
      weathercode: knownWeatherCode(h.weather_code?.[i])?displayWeatherCode(h.weather_code[i], n(h.precipitation?.[i]), null):null,
      precipitationProbability: boundedOrNull(h.precipitation_probability?.[i],0,100),
      precipitationAmount: boundedOrNull(h.precipitation?.[i],0,5_000),
      windspeed: boundedOrNull(h.wind_speed_10m?.[i],0,500),
      uvIndex: boundedOrNull(h.uv_index?.[i],0,50),
      isDay: dayOrNull(h.is_day?.[i]),
    })),
    daily: d.time.slice(0, 7).map((date, i) => ({
      date: textOrNull(date),
      temperatureMax: boundedOrNull(d.temperature_2m_max?.[i],-100,70),
      temperatureMin: boundedOrNull(d.temperature_2m_min?.[i],-100,70),
      weathercode: knownWeatherCode(d.weather_code?.[i])?d.weather_code[i]:null,
      precipitationProbabilityMax: boundedOrNull(d.precipitation_probability_max?.[i],0,100),
      precipitationSum: boundedOrNull(d.precipitation_sum?.[i],0,10_000),
      uvIndexMax: boundedOrNull(d.uv_index_max?.[i],0,50),
      sunrise: textOrNull(d.sunrise?.[i]),
      sunset: textOrNull(d.sunset?.[i]),
      windspeedMax: boundedOrNull(d.wind_speed_10m_max?.[i],0,500),
    })),
    airQuality: airCurrent ? {
      usAqi: boundedOrNull(airCurrent.us_aqi,0,1_000),
      pm25: boundedOrNull(airCurrent.pm2_5,0,5_000),
      pm10: boundedOrNull(airCurrent.pm10,0,5_000),
    } : null,
    updatedAt: new Date(fetchedAt).toISOString(),
    stale: false,
  };
}

/** All weather values use °C, km/h, mm, hPa and meters. Forecast times are location-local. */
export function createServer({
  fetch: fetchImpl = globalThis.fetch,
  now = Date.now,
  timeoutMs = 8_000,
  airQualityTimeoutMs = 1_500,
  cacheTtlMs = 5 * MINUTE,
  alertCacheTtlMs = MINUTE,
  maxStaleMs = 15 * MINUTE,
  maxCacheEntries = 150,
  openWeatherApiKey = process.env.OPENWEATHER_API_KEY?.trim() || null,
} = {}) {
  const cache = new Map();
  const pending = new Map();
  const cycloneAlerts=createCycloneService({fetch:fetchImpl,now,timeoutMs,cacheTtlMs:alertCacheTtlMs,maxCacheEntries});

  async function fetchJson(url, timeout = timeoutMs) {
    const controller = new AbortController();
    let timer;
    const deadline = new Promise((_, reject) => {
      timer = setTimeout(() => {
        controller.abort();
        reject(new ApiError(504, 'UPSTREAM_TIMEOUT', 'The weather provider took too long to respond. Please try again.', true));
      }, timeout);
    });
    try {
      return await Promise.race([
        deadline,
        (async () => {
          const response = await fetchImpl(url, { signal: controller.signal, headers: { Accept: 'application/json' } });
          if (!response.ok) {
            throw new ApiError(502, 'UPSTREAM_UNAVAILABLE', 'The weather provider is unavailable. Please try again shortly.', response.status >= 500 || response.status === 429);
          }
          const data = await response.json();
          if (!data || typeof data !== 'object' || data.error) {
            throw new ApiError(502, 'INVALID_UPSTREAM_RESPONSE', 'The weather provider returned an invalid response. Please try again.', true);
          }
          return data;
        })(),
      ]);
    } catch (error) {
      if (error instanceof ApiError) throw error;
      throw new ApiError(502, 'UPSTREAM_UNAVAILABLE', 'Unable to reach the weather provider. Check your connection and try again.', true);
    } finally {
      clearTimeout(timer);
    }
  }

  async function cached(key, load, allowStale = false, forceRefresh = false) {
    const timestamp = now();
    for (const [entryKey, entry] of cache) {
      if (timestamp - entry.fetchedAt >= maxStaleMs) cache.delete(entryKey);
    }
    const previous = cache.get(key);
    if (!forceRefresh && previous && timestamp - previous.fetchedAt < cacheTtlMs) {
      cache.delete(key);
      cache.set(key, previous);
      return previous.data;
    }
    if (pending.has(key)) return pending.get(key);
    if (pending.size >= maxCacheEntries) {
      throw new ApiError(503, 'SERVER_BUSY', 'Too many locations are loading. Please try again shortly.');
    }
    const request = (async () => {
      try {
        const data = await load();
        cache.delete(key);
        cache.set(key, { data, fetchedAt: now() });
        while (cache.size > maxCacheEntries) cache.delete(cache.keys().next().value);
        return data;
      } catch (error) {
        if (allowStale && error.retryable && previous && now() - previous.fetchedAt < maxStaleMs) {
          return { ...previous.data, stale: true };
        }
        throw error;
      } finally {
        pending.delete(key);
      }
    })();
    pending.set(key, request);
    return request;
  }

  async function openWeather(latitude, longitude) {
    const common = { lat: latitude, lon: longitude, units: 'metric', appid: openWeatherApiKey };
    const forecastUrl = endpoint('https://api.openweathermap.org/data/3.0/onecall', {
      ...common, exclude: 'minutely,alerts',
    });
    const airUrl = endpoint('https://api.openweathermap.org/data/2.5/air_pollution', common);
    const [forecast, air] = await Promise.all([
      fetchJson(forecastUrl),
      fetchJson(airUrl, Math.min(timeoutMs, airQualityTimeoutMs)).catch(() => null),
    ]);
    return openWeatherForecast(forecast, air, latitude, longitude, now());
  }

  async function openMeteo(latitude, longitude) {
    const common = { latitude, longitude, timezone: 'auto' };
    const weatherUrl = endpoint('https://api.open-meteo.com/v1/forecast', {
      ...common,
      current: CURRENT_FIELDS.join(','),
      hourly: HOURLY_FIELDS.join(','),
      daily: DAILY_FIELDS.join(','),
      forecast_hours: 48,
      forecast_days: 7,
      models: 'best_match',
      cell_selection: 'land',
      temperature_unit: 'celsius',
      wind_speed_unit: 'kmh',
      precipitation_unit: 'mm',
    });
    const airUrl = endpoint('https://air-quality-api.open-meteo.com/v1/air-quality', {
      ...common, current: 'us_aqi,pm2_5,pm10',
    });
    // Air quality is optional and has a short independent deadline.
    const [forecast, air] = await Promise.all([
      fetchJson(weatherUrl),
      fetchJson(airUrl, Math.min(timeoutMs, airQualityTimeoutMs)).catch(() => null),
    ]);
    return normalizeWeather(forecast, air, latitude, longitude, now());
  }

  async function weather(params) {
    const latitude = coordinate(params, 'lat', -90, 90);
    const longitude = coordinate(params, 'lon', -180, 180);
    const forceRefresh = params.get('refresh') === '1';
    return cached(`weather:${latitude},${longitude}:${openWeatherApiKey ? 'openweather' : 'openmeteo'}`, async () => {
      if (openWeatherApiKey) {
        try {
          return await openWeather(latitude, longitude);
        } catch {
          // Open-Meteo remains a resilient fallback if One Call is unavailable
          // for the configured OpenWeather subscription or key.
        }
      }
      return openMeteo(latitude, longitude);
    }, true, forceRefresh);
  }

  async function search(params) {
    const query = (params.get('q') ?? '').trim();
    if (query.length < 2 || query.length > 100) {
      throw new ApiError(400, 'INVALID_QUERY', 'Enter a location name between 2 and 100 characters.');
    }
    return cached(`search:${query.toLocaleLowerCase('en')}`, async () => {
      const data = await fetchJson(endpoint('https://geocoding-api.open-meteo.com/v1/search', {
        name: query, count: 8, language: 'en', format: 'json',
      }));
      if (data.results !== undefined && !Array.isArray(data.results)) {
        throw new ApiError(502, 'INVALID_UPSTREAM_RESPONSE', 'The location provider returned an invalid response. Please try again.', true);
      }
      return { results: (data.results ?? []).filter((item) => (
        typeof item.name === 'string' && numberOrNull(item.latitude) !== null
        && numberOrNull(item.longitude) !== null
        && Math.abs(item.latitude) <= 90 && Math.abs(item.longitude) <= 180
      )).slice(0, 8).map((item) => ({
        id: numberOrNull(item.id),
        name: item.name,
        latitude: item.latitude,
        longitude: item.longitude,
        country: textOrNull(item.country),
        countryCode: textOrNull(item.country_code),
        admin1: textOrNull(item.admin1),
        timezone: textOrNull(item.timezone),
      })) };
    });
  }

  return http.createServer(async (request, response) => {
    response.setHeader('Content-Type', 'application/json; charset=utf-8');
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    try {
      if (request.method !== 'GET') {
        response.setHeader('Allow', 'GET');
        throw new ApiError(405, 'METHOD_NOT_ALLOWED', 'This endpoint only supports GET requests.');
      }
      const url = new URL(request.url, 'http://localhost');
      let result;
      if (url.pathname === '/api/healthz') result = { ok: true, service: 'perfect-weather-api' };
      else if (url.pathname === '/api/weather') result = await weather(url.searchParams);
      else if (url.pathname === '/api/search') result = await search(url.searchParams);
      else if (url.pathname === '/api/alerts') result = await cycloneAlerts(coordinate(url.searchParams,'lat',-90,90),coordinate(url.searchParams,'lon',-180,180),url.searchParams.get('country') ?? '');
      else throw new ApiError(404, 'NOT_FOUND', 'The requested endpoint does not exist.');
      response.writeHead(200);
      response.end(JSON.stringify(result));
    } catch (error) {
      const known = error instanceof ApiError;
      response.writeHead(known ? error.status : 500);
      response.end(JSON.stringify({
        error: known ? error.message : 'Something went wrong while loading the weather. Please try again.',
        code: known ? error.code : 'INTERNAL_ERROR',
      }));
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.API_PORT ?? process.env.PORT ?? 8080);
  const host = process.env.API_HOST ?? '127.0.0.1';
  const server = createServer();
  server.listen(port, host, () => console.log(`Perfect Weather API ready at http://${host}:${port}`));
  server.on('error', (error) => {
    console.error(`Unable to start the weather API: ${error.message}`);
    process.exitCode = 1;
  });
  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.once(signal, () => {
      server.close();
      server.closeAllConnections();
    });
  }
}
