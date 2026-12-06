import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  X, RefreshCw, Sun, Moon, Cloud, CloudSun, CloudMoon, CloudFog, CloudRain,
  CloudSnow, CloudLightning, Wind, Droplets, Sunrise, Sunset, ArrowUpRight,
} from "lucide-react";
import {
  conditionFor, displayCurrentCode, formatTemperature, windSpeed, formatHour, weekday, upcomingHours,
  type WeatherData, type Location, type Unit,
} from "./weather";
import "./weather-sheet.css";
import {locationLabel} from './locationLabel';

type Props = {
  data: WeatherData | null;
  place: Location;
  unit: Unit;
  busy: boolean;
  error: string;
  onRefresh: () => void;
  onClose: () => void;
};

function ReadingIcon({ code, night = false, size = 22 }: {
  code: number | null | undefined; night?: boolean; size?: number;
}) {
  const icon = conditionFor(code).icon;
  const Icon = night && icon === "sun" ? Moon : night && icon === "cloud-sun" ? CloudMoon : {
    sun: Sun, "cloud-sun": CloudSun, cloud: Cloud, "cloud-fog": CloudFog,
    "cloud-drizzle": CloudRain, "cloud-rain": CloudRain,
    "cloud-snow": CloudSnow, "cloud-lightning": CloudLightning,
  }[icon];
  return <Icon size={size} strokeWidth={1.5} aria-hidden="true" />;
}

function AheadIcon({code, isDay = true, size = 22}: {code?: number | null; isDay?: boolean | number | null; size?: number}) {
  return <ReadingIcon code={code} night={isDay === false || isDay === 0} size={size} />;
}

function number(value: number | null | undefined, suffix = "", decimals = 0) {
  return value == null || !Number.isFinite(value) ? "—" : `${value.toFixed(decimals)}${suffix}`;
}

function precipitationAmount(value: number | null | undefined, unit: Unit) {
  if (value == null || !Number.isFinite(value)) return "—";
  if (unit === "imperial") return `${(value / 25.4).toFixed(2)} in`;
  return `${value.toFixed(1)} mm`;
}

function time(value?: string | null) {
  const match = value && /T(\d{2}):(\d{2})/.exec(value);
  if (!match) return "—";
  const hour = Number(match[1]);
  return `${hour % 12 || 12}:${match[2]} ${hour >= 12 ? "PM" : "AM"}`;
}

function Detail({ icon, label, value, detail }: {
  icon: ReactNode; label: string; value: string; detail?: string;
}) {
  return <div className="ws-detail-row">
    {icon}<span>{label}{detail && <small>{detail}</small>}</span><strong>{value}</strong>
  </div>;
}

function ReportCard({label, value, detail}: {label: string; value: string; detail?: string}) {
  return <div className="ws-report-card"><span>{label}</span><strong>{value}</strong>{detail && <small>{detail}</small>}</div>;
}

export function WeatherSheet({ data, place, unit, busy, error, onRefresh, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [selectedDay, setSelectedDay] = useState(0);
  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    element.show();
    const desktop = element.closest<HTMLElement>('.astra-desktop');
    const frame = requestAnimationFrame(() => {
      desktop?.scrollTo({ top: 0, left: 0, behavior: 'auto' });
    });
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); onClose(); } };
    window.addEventListener('keydown', onKey);
    return () => {
      cancelAnimationFrame(frame);
      element.close();
      desktop?.scrollTo({ top: 0, left: 0, behavior: 'auto' });
      window.removeEventListener('keydown', onKey);
    };
  }, []);
  useEffect(() => setSelectedDay(0), [place.latitude, place.longitude]);
  const current = data?.current;
  const displayCode = displayCurrentCode(current?.weathercode, current?.precipitation, current?.cloudcover);
  const days = data?.daily.slice(0, 7) || [];
  const detail = days[selectedDay] || days[0];
  const hours = data ? upcomingHours(data) : [];
  const temp = (value: number | null | undefined) => formatTemperature(value, unit);
  const updated = data && Number.isFinite(Date.parse(data.updatedAt))
    ? new Date(data.updatedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", timeZone: data.timezone })
    : null;
  const modelTime = time(current?.time);
  const extremes = days.flatMap(day => [day.temperatureMin, day.temperatureMax])
    .filter((value): value is number => value != null && Number.isFinite(value));
  const low = extremes.length ? Math.min(...extremes) : 0;
  const span = extremes.length ? Math.max(1, Math.max(...extremes) - low) : 1;

  return <dialog
    className="weather-sheet"
    ref={dialog}
    aria-labelledby="weather-sheet-title"
    onCancel={(event) => { event.preventDefault(); onClose(); }}    onClick={(event) => {
      if (event.target !== event.currentTarget) return;
      const box = event.currentTarget.getBoundingClientRect();
      if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) onClose();
    }}
  >
    <div className="ws-grabber" aria-hidden="true" />
    <header className="ws-header">
      <div><p className="ws-eyebrow">{locationLabel(place.name)}</p><h2 id="weather-sheet-title">Your forecast<span aria-hidden="true">.</span></h2></div>
      <button className="ws-icon-button" type="button" onClick={onClose} aria-label="Close forecast" autoFocus><X size={21} /></button>
    </header>
    <div className="ws-scroll">
      <div className="ws-current">
        <div className="ws-current-reading"><span className="ws-current-label">Current conditions</span><strong>{temp(current?.temperature)}<small>{unit === "metric" ? "C" : "F"}</small></strong><p>{current ? conditionFor(current.weathercode).label : busy ? "Finding your forecast…" : "Forecast unavailable"}</p></div>
        <div className="ws-current-sky">
          <span className="ws-condition-orb"><ReadingIcon code={displayCode} night={current?.isDay === false || current?.isDay === 0} size={42} /></span>
          <span className="ws-current-range"><span>H {temp(days[0]?.temperatureMax)}</span><span>L {temp(days[0]?.temperatureMin)}</span></span>
          <small>Feels like {temp(current?.apparentTemperature)}</small>
        </div>
      </div>
      <div className="ws-status-row">
        <span role="status">{busy ? "Updating forecast…" : data?.stale ? `Saved model forecast · last fetched ${updated || "earlier"}` : data ? `Model ${modelTime} · fetched ${updated || "recently"}` : "Waiting for a connection"}</span>
        <button type="button" className="ws-icon-button" onClick={onRefresh} disabled={busy} aria-label="Refresh forecast"><RefreshCw size={17} className={busy ? "ws-spinning" : undefined} /></button>
      </div>
      {error && <div className="ws-error" role="alert"><p>{error}{data ? " Your last forecast is still shown." : ""}</p><button type="button" onClick={onRefresh} disabled={busy}>Try again</button></div>}
      <section className="ws-section" aria-labelledby="ws-hourly-title">
        <div className="ws-section-heading"><h3 id="ws-hourly-title">The hours ahead</h3><span>24-hour outlook</span></div>
        {hours.length > 0 ? <div className="ws-hours" tabIndex={0} aria-label="Hourly forecast, scroll horizontally for more hours">
          {hours.map((hour, index) => <article className={index === 0 ? "ws-hour ws-now" : "ws-hour"} key={hour.time} aria-label={`${index === 0 ? 'Now' : formatHour(hour.time)}, ${conditionFor(index === 0 ? current?.weathercode : hour.weathercode).label}`}>
            <span>{index === 0 ? "Now" : formatHour(hour.time)}</span>
            <AheadIcon code={index === 0 ? displayCode : hour.weathercode} isDay={index === 0 ? current?.isDay : hour.isDay} />
            <strong>{temp(index === 0 ? current?.temperature : hour.temperature)}</strong>
            <small><Droplets size={10} aria-hidden="true" />{number(hour.precipitationProbability, "%")}</small>
          </article>)}
        </div> : <p className="ws-empty">{busy ? "Loading the hours ahead…" : "Hourly forecasts will appear when connected."}</p>}
      </section>
      <section className="ws-section ws-report-section" aria-labelledby="ws-report-title">
        <div className="ws-section-heading"><h3 id="ws-report-title">Today’s report</h3><span>Live conditions</span></div>
        <div className="ws-report-grid">
          <ReportCard label="Feels like" value={temp(current?.apparentTemperature)} detail="right now" />
          <ReportCard label="Wind" value={windSpeed(current?.windspeed, unit)} detail={`Gusts ${windSpeed(current?.windGust, unit)}`} />
          <ReportCard label="Humidity" value={number(current?.humidity, "%")} detail="dew point included" />
          <ReportCard label="UV index" value={number(current?.uvindex, "", 1)} detail={`Peak ${number(days[0]?.uvIndexMax, "", 1)}`} />
          <ReportCard label="Precipitation" value={precipitationAmount(current?.precipitation, unit)} detail={`${number(days[0]?.precipitationProbabilityMax, "%")} chance today`} />
          <ReportCard label="Visibility" value={current?.visibility == null ? "—" : `${(current.visibility / 1000).toFixed(1)} km`} detail="current view" />
          <ReportCard label="Pressure" value={number(current?.pressure, " hPa", 0)} detail="sea-level pressure" />
          <ReportCard label="Sunset" value={time(days[0]?.sunset)} detail={`Sunrise ${time(days[0]?.sunrise)}`} />
        </div>
      </section>
      <section className="ws-section" aria-labelledby="ws-week-title">
        <div className="ws-section-heading"><h3 id="ws-week-title">7-day forecast</h3><span>Low / High</span></div>
        {days.length > 0 ? <div className="ws-days">
          {days.map((day, index) => <button type="button" className={`ws-day ${selectedDay === index ? "ws-selected" : ""}`} key={day.date} aria-pressed={selectedDay === index} aria-controls="ws-day-detail" onClick={() => setSelectedDay(index)} aria-label={`${index === 0 ? "Today" : weekday(day.date)}, ${conditionFor(day.weathercode).label}, low ${temp(day.temperatureMin)}, high ${temp(day.temperatureMax)}`}>
            <span>{index === 0 ? "Today" : weekday(day.date)}</span><ReadingIcon code={day.weathercode} size={20} />
            <small>{temp(day.temperatureMin)}</small>
            <span className="ws-temp-track" aria-hidden="true"><i style={{ left: `${day.temperatureMin == null ? 0 : ((day.temperatureMin - low) / span) * 100}%`, width: `${day.temperatureMin == null || day.temperatureMax == null ? 0 : Math.max(3, ((day.temperatureMax - day.temperatureMin) / span) * 100)}%` }} /></span>
            <strong>{temp(day.temperatureMax)}</strong>
          </button>)}
        </div> : <p className="ws-empty">{busy ? "Loading the week ahead…" : "Your daily forecast is unavailable."}</p>}
        {detail && <div className="ws-day-detail" id="ws-day-detail" aria-live="polite">
          <p>{selectedDay === 0 ? "Today" : weekday(detail.date)} · {conditionFor(detail.weathercode).label}</p>
          <span>{number(detail.precipitationProbabilityMax, "%")} precipitation chance · {number(detail.precipitationSum, " mm", 1)}</span>
          <span>Wind up to {windSpeed(detail.windspeedMax, unit)} · Peak UV {number(detail.uvIndexMax, "", 1)}</span>
        </div>}
      </section>
      <section className="ws-section" aria-labelledby="ws-details-title">
        <div className="ws-section-heading"><h3 id="ws-details-title">Weather details</h3><span>Right now</span></div>
        <div className="ws-details">
          <Detail icon={<Wind size={19} />} label="Wind" value={windSpeed(current?.windspeed, unit)} detail={`Gusts ${windSpeed(current?.windGust, unit)}`} />
          <Detail icon={<Droplets size={19} />} label="Humidity" value={number(current?.humidity, "%")} detail={`Feels like ${temp(current?.apparentTemperature)}`} />
          <Detail icon={<Sun size={19} />} label="UV index" value={number(current?.uvindex, "", 1)} detail={`Today's peak ${number(days[0]?.uvIndexMax, "", 1)}`} />
          <Detail icon={<Cloud size={19} />} label="Air quality" value={number(data?.airQuality?.usAqi)} detail={data?.airQuality?.usAqi == null ? "Currently unavailable" : "US AQI · model estimate"} />
          <Detail icon={<Sunrise size={19} />} label="Sunrise" value={time(days[0]?.sunrise)} />
          <Detail icon={<Sunset size={19} />} label="Sunset" value={time(days[0]?.sunset)} />
        </div>
      </section>
    </div>
  </dialog>;
}
