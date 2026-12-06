import {ArrowUpRight, ChevronDown, ChevronRight, Cloud, CloudFog, CloudLightning, CloudMoon, CloudRain, CloudSnow, CloudSun, Droplets, Eye, Gauge, Moon, Sun, Thermometer, Wind} from 'lucide-react';
import {CycloneAlerts} from './CycloneAlerts';
import {EarthquakeAlerts} from './EarthquakeAlerts';
import {conditionFor, displayCurrentCode, formatHour, formatTemperature, upcomingHours, windSpeed, type Location, type Unit, type WeatherData} from './weather';
import './home-weather.css';
import {locationLabel} from './locationLabel';
import {useEffect, useState} from 'react';

type Props = {
  data: WeatherData | null;
  place: Location;
  unit: Unit;
  busy: boolean;
  error: string;
  date: string;
  onSearch: () => void;
  onForecast: () => void;
  earthquakeWatch: boolean;
};

function WeatherIcon({code, night = false, size = 22}: {code?: number | null; night?: boolean; size?: number}) {
  const kind = conditionFor(code).icon;
  const Icon = kind === 'sun' ? (night ? Moon : Sun)
    : kind === 'cloud-sun' ? (night ? CloudMoon : CloudSun)
    : {'cloud': Cloud, 'cloud-fog': CloudFog, 'cloud-drizzle': CloudRain, 'cloud-rain': CloudRain, 'cloud-snow': CloudSnow, 'cloud-lightning': CloudLightning}[kind];
  return <Icon size={size} strokeWidth={1.5} aria-hidden="true"/>;
}

function AheadIcon({code, isDay = true, size = 22}: {code?: number | null; isDay?: boolean | number | null; size?: number}) {
  const kind = conditionFor(code).icon;
  const night = isDay === false || isDay === 0;
  const Icon = kind === 'sun' ? (night ? Moon : Sun)
    : kind === 'cloud-sun' ? (night ? CloudMoon : CloudSun)
    : kind === 'cloud-lightning' ? CloudLightning
    : kind === 'cloud-fog' ? CloudFog
    : kind === 'cloud-drizzle' || kind === 'cloud-rain' ? CloudRain
    : kind === 'cloud-snow' ? CloudSnow
    : Cloud;
  return <Icon size={size} strokeWidth={1.5} aria-hidden="true"/>;
}

function liveClock(timeZone?: string) {
  try {
    return new Intl.DateTimeFormat([], {hour: 'numeric', minute: '2-digit', timeZone: timeZone || undefined}).format(new Date());
  } catch {
    return new Intl.DateTimeFormat([], {hour: 'numeric', minute: '2-digit'}).format(new Date());
  }
}

function rainAmount(value: number | null | undefined, unit: Unit) {
  if (value == null || !Number.isFinite(value) || value < 0) return '—';
  if (unit === 'imperial') { const inches = value / 25.4; return `${inches < .1 ? inches.toFixed(2) : inches.toFixed(1)} in`; }
  return `${value < 10 ? value.toFixed(1) : Math.round(value)} mm`;
}

function parseTime(iso?: string | null): number | null {
  if (!iso) return null;
  const m = /T(\d{2}):(\d{2})/.exec(iso);
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

function fmtTime(iso?: string | null): string {
  const m = iso && /T(\d{2}):(\d{2})/.exec(iso);
  if (!m) return '—';
  const h = Number(m[1]), mn = m[2];
  return `${(h % 12) || 12}:${mn}${h >= 12 ? 'PM' : 'AM'}`;
}

function uvLabel(uv: number): string {
  if (uv <= 2) return 'Low';
  if (uv <= 5) return 'Moderate';
  if (uv <= 7) return 'High';
  if (uv <= 10) return 'Very High';
  return 'Extreme';
}

function windDir(deg: number | null | undefined): string {
  if (deg == null) return '—';
  const dirs = ['N','NE','E','SE','S','SW','W','NW'];
  return dirs[Math.round(deg / 45) % 8];
}

// ── Sunset arc widget ──────────────────────────────────────────────────────
function SunsetWidget({sunrise, sunset}: {sunrise?: string | null; sunset?: string | null}) {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => setTick(t => t + 1), 60_000);
    return () => window.clearInterval(id);
  }, []);
  void tick;

  const riseMin = parseTime(sunrise) ?? 360;
  const setMin  = parseTime(sunset)  ?? 1065;
  const now     = new Date();
  const nowMin  = now.getHours() * 60 + now.getMinutes();
  const span    = setMin - riseMin;
  const pct     = span > 0 ? Math.max(0, Math.min(1, (nowMin - riseMin) / span)) : 0;

  const R = 44, cx = 60, cy = 52;
  const ang  = Math.PI - pct * Math.PI;
  const dotX = cx + R * Math.cos(ang);
  const dotY = cy - R * Math.sin(ang);

  const h = now.getHours(), mn = String(now.getMinutes()).padStart(2, '0');
  const nowLabel = `${(h % 12) || 12}:${mn}${h >= 12 ? 'PM' : 'AM'}`;

  return (
    <div className="wx-widget wx-widget-sunset" aria-label={`Current time ${nowLabel}, sunset at ${fmtTime(sunset)}`}>
      <span className="wx-widget-label"><Sun size={12}/> SUNSET</span>
      <span className="wx-widget-value">{nowLabel}</span>
      <svg className="wx-arc" viewBox="0 0 120 58" aria-hidden="true">
        <path d={`M ${cx-R} ${cy} A ${R} ${R} 0 0 1 ${cx+R} ${cy}`} fill="none" stroke="#ffffff25" strokeWidth="2.5" strokeLinecap="round"/>
        <line x1={cx-R-4} y1={cy} x2={cx+R+4} y2={cy} stroke="#ffffff18" strokeWidth="1"/>
        {pct > 0 && <path d={`M ${cx-R} ${cy} A ${R} ${R} 0 0 1 ${dotX} ${dotY}`} fill="none" stroke="#ffffff90" strokeWidth="2.5" strokeLinecap="round"/>}
        <circle cx={dotX} cy={dotY} r="5.5" fill="#fff" opacity=".95"/>
        <circle cx={dotX} cy={dotY} r="9" fill="#fff" opacity=".12"/>
      </svg>
      <span className="wx-widget-sub">Sunset {fmtTime(sunset)} · Sunrise {fmtTime(sunrise)}</span>
    </div>
  );
}

// ── UV Index bar ───────────────────────────────────────────────────────────
function UVWidget({uv}: {uv?: number | null}) {
  const val = uv ?? 0;
  const pct = Math.min(100, (val / 11) * 100);
  return (
    <div className="wx-widget wx-widget-uv" aria-label={`UV index ${val}`}>
      <span className="wx-widget-label"><Sun size={12}/> UV INDEX</span>
      <span className="wx-widget-value">{val < 1 ? '—' : Math.round(val)}</span>
      <span className="wx-widget-sub-bold">{uvLabel(val)}</span>
      <div className="wx-uv-bar" aria-hidden="true">
        <div className="wx-uv-track"/>
        <div className="wx-uv-dot" style={{left: `${pct}%`}}/>
      </div>
      <span className="wx-widget-sub">{val <= 2 ? 'No protection needed.' : val <= 5 ? 'Use sun protection.' : 'Minimize sun exposure.'}</span>
    </div>
  );
}

// ── Feels Like ────────────────────────────────────────────────────────────
function FeelsLikeWidget({apparent, actual, unit}: {apparent?: number | null; actual?: number | null; unit: Unit}) {
  const diff = apparent != null && actual != null ? apparent - actual : null;
  const desc = diff == null ? '' : diff > 1.5 ? 'Feels warmer than actual.' : diff < -1.5 ? 'Feels cooler than actual.' : 'Similar to actual temp.';
  return (
    <div className="wx-widget wx-widget-feels" aria-label={`Feels like ${formatTemperature(apparent, unit)}`}>
      <span className="wx-widget-label"><Thermometer size={12}/> FEELS LIKE</span>
      <span className="wx-widget-value">{formatTemperature(apparent, unit)}</span>
      <span className="wx-widget-sub">{desc}</span>
    </div>
  );
}

// ── Wind compass ──────────────────────────────────────────────────────────
function WindWidget({speed, gust, deg, unit}: {speed?: number | null; gust?: number | null; deg?: number | null; unit: Unit}) {
  const needleRot = deg ?? 0;
  return (
    <div className="wx-widget wx-widget-wind" aria-label={`Wind ${windSpeed(speed, unit)}`}>
      <span className="wx-widget-label"><Wind size={12}/> WIND</span>
      <div className="wx-wind-body">
        <div className="wx-wind-rows">
          <span><small>Wind</small><strong>{windSpeed(speed, unit)}</strong></span>
          <span><small>Gusts</small><strong>{windSpeed(gust, unit)}</strong></span>
          <span><small>Direction</small><strong>{deg != null ? `${Math.round(deg)}° ${windDir(deg)}` : '—'}</strong></span>
        </div>
        <div className="wx-compass" aria-hidden="true">
          <svg viewBox="0 0 56 56">
            <circle cx="28" cy="28" r="26" fill="none" stroke="#ffffff18" strokeWidth="1"/>
            {['N','E','S','W'].map((d,i) => {
              const a = i * 90 * Math.PI / 180;
              const r = 19;
              return <text key={d} x={28 + r * Math.sin(a)} y={28 - r * Math.cos(a) + 3.5} textAnchor="middle" fontSize="7" fill="#ffffff60">{d}</text>;
            })}
            <g transform={`rotate(${needleRot}, 28, 28)`}>
              <polygon points="28,8 30.5,28 28,32 25.5,28" fill="#fff" opacity=".9"/>
              <polygon points="28,48 30.5,28 28,32 25.5,28" fill="#fff" opacity=".3"/>
            </g>
            <circle cx="28" cy="28" r="3" fill="#fff" opacity=".7"/>
          </svg>
        </div>
      </div>
    </div>
  );
}

// ── Humidity ──────────────────────────────────────────────────────────────
function HumidityWidget({humidity, dewpoint}: {humidity?: number | null; dewpoint?: number | null}) {
  const pct = humidity ?? 0;
  return (
    <div className="wx-widget wx-widget-humidity" aria-label={`Humidity ${pct}%`}>
      <span className="wx-widget-label"><Droplets size={12}/> HUMIDITY</span>
      <span className="wx-widget-value">{humidity != null ? `${Math.round(humidity)}%` : '—'}</span>
      {dewpoint != null && <span className="wx-widget-sub">Dew point {Math.round(dewpoint)}°</span>}
      <div className="wx-hum-bar" aria-hidden="true">
        <div className="wx-hum-fill" style={{width: `${pct}%`}}/>
      </div>
    </div>
  );
}

// ── Visibility ────────────────────────────────────────────────────────────
function VisibilityWidget({visibility}: {visibility?: number | null}) {
  const km = visibility != null ? (visibility / 1000).toFixed(1) : null;
  const desc = visibility == null ? '' : visibility >= 10000 ? 'Clear view.' : visibility >= 4000 ? 'Moderate view.' : 'Limited visibility.';
  return (
    <div className="wx-widget wx-widget-visibility" aria-label={`Visibility ${km} km`}>
      <span className="wx-widget-label"><Eye size={12}/> VISIBILITY</span>
      <span className="wx-widget-value">{km ? `${km} km` : '—'}</span>
      <span className="wx-widget-sub">{desc}</span>
    </div>
  );
}

// ── Pressure ──────────────────────────────────────────────────────────────
function PressureWidget({pressure}: {pressure?: number | null}) {
  // typical range 970–1040 hPa
  const pct = pressure != null ? Math.max(0, Math.min(100, ((pressure - 970) / 70) * 100)) : 50;
  return (
    <div className="wx-widget wx-widget-pressure" aria-label={`Pressure ${pressure} hPa`}>
      <span className="wx-widget-label"><Gauge size={12}/> PRESSURE</span>
      <span className="wx-widget-value">{pressure != null ? `${Math.round(pressure)}` : '—'}</span>
      <span className="wx-widget-unit">hPa</span>
      <div className="wx-pressure-arc" aria-hidden="true">
        <svg viewBox="0 0 60 34">
          <path d="M 5 30 A 25 25 0 0 1 55 30" fill="none" stroke="#ffffff20" strokeWidth="3" strokeLinecap="round"/>
          <path d={`M 5 30 A 25 25 0 0 1 ${5 + (50 * pct / 100)} ${30 - Math.sin(Math.PI * pct / 100) * 25}`} fill="none" stroke="#ffffffaa" strokeWidth="3" strokeLinecap="round"/>
        </svg>
      </div>
      <div className="wx-pressure-labels" aria-hidden="true"><span>Low</span><span>High</span></div>
    </div>
  );
}

export function HomeWeather({data, place, unit, busy, error, date, onSearch, onForecast, earthquakeWatch}: Props) {
  const [, setClockTick] = useState(0);
  const [hourlyView, setHourlyView] = useState<'conditions'|'precipitation'|'wind'>('conditions');
  useEffect(() => {
    const timer = window.setInterval(() => setClockTick(value => value + 1), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  const current = data?.current;
  const today = data?.daily[0];
  const hours = data ? upcomingHours(data, 6).slice(1) : [];
  const temp = (value: number | null | undefined) => formatTemperature(value, unit);
  const night = current?.isDay === false || current?.isDay === 0;
  const condition = conditionFor(current?.weathercode);
  const displayCode = displayCurrentCode(current?.weathercode, current?.precipitation, current?.cloudcover);
  const saved = Boolean(data?.stale || (data && error));
  const humidity = current?.humidity;
  const status = busy ? 'Updating forecast' : saved ? 'Saved forecast' : data ? `Conditions at ${liveClock(data.timezone)}` : 'Weather unavailable';
  const metrics = [
    {label: 'Wind', value: windSpeed(current?.windspeed, unit), icon: <Wind size={15} aria-hidden="true"/>},
    {label: 'Humidity', value: humidity == null ? '—' : `${Math.round(humidity)}%`, icon: <Droplets size={15} aria-hidden="true"/>},
    {label: 'Rain', value: rainAmount(current?.precipitation, unit), icon: <CloudRain size={15} aria-hidden="true"/>},
  ];
  const freshness = saved ? 'Saved reading' : busy ? 'Updating' : data ? 'Current conditions' : 'Connecting';

  return <div className="sky-home">
    <div className="sky-hero">
      <div className="sky-place">
        <p className="sky-date">{date}</p>
        <h1><button onClick={onSearch} aria-label={`Change location, currently ${locationLabel(place.name)}`}><span>{locationLabel(place.name)}</span><ChevronDown size={16} aria-hidden="true"/></button></h1>
        <p className="sky-region">{[place.region, place.country].filter(Boolean).join(', ') || 'Your selected location'}</p>
      </div>
      <div className="sky-weather">
        <button className="sky-reading" onClick={onForecast} aria-busy={busy && !data}>
          <span className="sr-only">Open forecast. Current temperature </span>
          <span className="sky-degrees">{temp(current?.temperature)}</span>
          <span className="sky-unit" aria-label={unit === 'metric' ? 'Celsius' : 'Fahrenheit'}>{unit === 'metric' ? 'C' : 'F'}</span>
        </button>
        <div className="sky-condition-line">
          {current && <WeatherIcon code={displayCode} night={night} size={20}/>}
          <h2>{data ? condition.label : busy ? 'Finding your sky' : 'Waiting for weather'}</h2>
        </div>
        <p className="sky-reading-details"><span>Feels like {temp(current?.apparentTemperature)}</span><i aria-hidden="true"/><span>H {temp(today?.temperatureMax)} <span className="sky-low">L {temp(today?.temperatureMin)}</span></span></p>
      </div>
    </div>
    <div className="sky-view-space" aria-hidden="true"/>
    <div className="sky-dock">
      <CycloneAlerts place={place}/>
      {earthquakeWatch && <EarthquakeAlerts enabled={earthquakeWatch} place={place}/>}

      {/* Hours ahead card */}
      <div className="sky-forecast-card">
        <div className="sky-forecast-door" onClick={onForecast} onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') onForecast(); }} role="button" tabIndex={0} aria-label="Open detailed weather forecast">
          <span className="sky-door-heading"><span>{hourlyView === 'conditions' ? 'Conditions' : hourlyView === 'precipitation' ? 'Precipitation' : 'Wind'}</span><span className="sky-door-action">Forecast<ArrowUpRight size={15} aria-hidden="true"/></span></span>
          <span className="sky-hourly-tabs" role="tablist" aria-label="Hourly forecast view" onClick={event => event.stopPropagation()}>
            <button type="button" role="tab" aria-selected={hourlyView === 'conditions'} onClick={() => setHourlyView('conditions')}><CloudSun size={14} aria-hidden="true"/></button>
            <button type="button" role="tab" aria-selected={hourlyView === 'precipitation'} onClick={() => setHourlyView('precipitation')}><Droplets size={14} aria-hidden="true"/></button>
            <button type="button" role="tab" aria-selected={hourlyView === 'wind'} onClick={() => setHourlyView('wind')}><Wind size={14} aria-hidden="true"/></button>
          </span>
          {hours.length > 0 ? <>
            <span className="sky-next-hours">{hours.map((hour,index) => {
              const code = index === 0 ? displayCode : hour.weathercode;
              const hourCondition = conditionFor(code).label;
              const chance = hour.precipitationProbability;
              const value = index === 0 ? current?.temperature : hour.temperature;
              const wind = index === 0 ? current?.windspeed : hour.windspeed;
              const windLabel = wind == null ? '—' : windSpeed(wind, unit);
              const windParts = windLabel.split(' ');
              return <span className={`sky-hour ${index===0 ? 'sky-hour-current' : ''}`} key={hour.time} aria-label={`${index===0 ? 'Now' : formatHour(hour.time)}: ${hourCondition}, ${temp(index === 0 ? current?.temperature : hour.temperature)}${chance == null ? '' : `, ${Math.round(chance)}% rain chance`}`}>
                <span>{index===0 ? 'Now' : formatHour(hour.time)}</span>
                {hourlyView === 'conditions' && <><AheadIcon code={code} isDay={index === 0 ? current?.isDay : hour.isDay} size={21}/><strong>{temp(value)}</strong><small>{hourCondition}</small></>}
                {hourlyView === 'precipitation' && <><CloudRain size={21} aria-hidden="true"/><strong>{chance == null ? '—' : `${Math.round(chance)}%`}</strong><small>{hour.precipitationAmount == null ? 'Rain chance' : `${hour.precipitationAmount.toFixed(1)} mm`}</small></>}
                {hourlyView === 'wind' && <><Wind size={21} aria-hidden="true"/><strong>{windParts[0]}</strong><small>{windParts.slice(1).join(' ') || 'Wind speed'}</small></>}
              </span>;
            })}</span>
          </> : <span className="sky-door-empty">{busy ? 'Gathering the hours ahead…' : 'View details and retry'}<ChevronRight size={16}/></span>}
        </div>
        <div className="sky-metrics" aria-label="Current weather details">{metrics.map(metric => <div className="sky-metric" key={metric.label}>{metric.icon}<span>{metric.label}</span><strong>{metric.value}</strong></div>)}</div>
      </div>

      {/* Apple Weather-style widget grid */}
      {data && <div className="wx-grid" aria-label="Weather details">
        <SunsetWidget sunrise={today?.sunrise} sunset={today?.sunset}/>
        <UVWidget uv={current?.uvindex}/>
        <FeelsLikeWidget apparent={current?.apparentTemperature} actual={current?.temperature} unit={unit}/>
        <WindWidget speed={current?.windspeed} gust={current?.windGust} deg={current?.winddirection} unit={unit}/>
        <HumidityWidget humidity={current?.humidity} dewpoint={current?.dewPoint}/>
        <VisibilityWidget visibility={current?.visibility}/>
        <PressureWidget pressure={current?.pressure}/>
      </div>}

      <p className={`sky-status ${saved || !data ? 'sky-status-saved' : ''}`} role="status"><span aria-hidden="true"/>{freshness}<i aria-hidden="true"/>{status}</p>
    </div>
  </div>;
}

