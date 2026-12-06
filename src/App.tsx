import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  Bookmark,
  Check,
  ChevronLeft,
  ChevronRight,
  Cloud,
  CloudSun,
  CloudMoon,
  CloudRain,
  CloudSnow,
  CloudLightning,
  CloudFog,
  Droplets,
  LocateFixed,
  MapPin,
  Moon,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Search,
  Sun,
  Sunrise,
  Sunset,
  Wind,
  X,
} from "lucide-react";
import { LivingScene } from "./LivingScene";
import {
  conditionFor,
  sceneFor,
  formatTemperature,
  windSpeed,
  weekday,
  formatHour,
  upcomingHours,
  type WeatherData,
  type Location,
  type Unit,
  type SceneOverride,
} from "./weather";

const DEFAULT_PLACE: Location = {
  name: "Rajamahendravaram",
  region: "Andhra Pradesh",
  country: "India",
  latitude: 17.005183,
  longitude: 81.7777794,
};
const scenes = [
  {
    id: "spring",
    title: "A softer beginning",
    label: "Spring",
    note: "Blossoms & morning light",
  },
  {
    id: "summer",
    title: "Room to breathe",
    label: "Summer",
    note: "Blue skies & open water",
  },
  {
    id: "autumn",
    title: "Everything, in gold",
    label: "Autumn",
    note: "Amber leaves & quiet light",
  },
  {
    id: "winter",
    title: "The world slows down",
    label: "Winter",
    note: "Soft snow & silver skies",
  },
  {
    id: "rain",
    title: "A moment of stillness",
    label: "Rain",
    note: "Drifting mist & gentle rain",
  },
] as const;
function validPlace(p: unknown): p is Location {
  if (!p || typeof p !== "object") return false;
  const x = p as Location;
  return (
    typeof x.name === "string" &&
    x.name.length > 0 &&
    Number.isFinite(x.latitude) &&
    Math.abs(x.latitude) <= 90 &&
    Number.isFinite(x.longitude) &&
    Math.abs(x.longitude) <= 180
  );
}
function readLocal<T>(key: string, fallback: T): T {
  try {
    return JSON.parse(localStorage.getItem(key) || "null") ?? fallback;
  } catch {
    return fallback;
  }
}
function saveLocal(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}
function initialPlace(): Location {
  const q = new URLSearchParams(location.search);
  if (q.get("lat")?.trim() && q.get("lon")?.trim()) {
    const p = {
      name: q.get("name") || "Selected location",
      latitude: Number(q.get("lat")),
      longitude: Number(q.get("lon")),
      region: q.get("region") || undefined,
    };
    if (validPlace(p)) return p;
  }
  return DEFAULT_PLACE;
}
function WeatherIcon({
  code,
  isDay = true,
  size = 24,
}: {
  code: number | null | undefined;
  isDay?: boolean | number | null;
  size?: number;
}) {
  const name = conditionFor(code).icon;
  const night = isDay === false || isDay === 0;
  const C = night && name === "sun"
    ? Moon
    : night && name === "cloud-sun"
      ? CloudMoon
      : {
          sun: Sun,
          "cloud-sun": CloudSun,
          cloud: Cloud,
          "cloud-fog": CloudFog,
          "cloud-drizzle": CloudRain,
          "cloud-rain": CloudRain,
          "cloud-snow": CloudSnow,
          "cloud-lightning": CloudLightning,
        }[name];
  return <C size={size} strokeWidth={1.55} />;
}
function decimal(n: number | null | undefined, d = 0) {
  return n == null ? "—" : n.toFixed(d);
}
function uvLabel(n: number | null | undefined) {
  return n == null
    ? "Unavailable"
    : n < 3
      ? "Low"
      : n < 6
        ? "Moderate"
        : n < 8
          ? "High"
          : n < 11
            ? "Very high"
            : "Extreme";
}
function aqiLabel(n: number | null | undefined) {
  return n == null
    ? "Unavailable"
    : n <= 50
      ? "Good"
      : n <= 100
        ? "Moderate"
        : n <= 150
          ? "Sensitive groups"
          : n <= 200
            ? "Unhealthy"
            : n <= 300
              ? "Very unhealthy"
              : "Hazardous";
}
function localDateLabel(value?: string) {
  if (!value) return "Your daily forecast";
  return new Intl.DateTimeFormat("en", {
    weekday: "long",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${value.slice(0, 10)}T12:00:00Z`));
}
function clockTime(v?: string | null) {
  if (!v) return "—";
  const match = /T(\d{2}):(\d{2})/.exec(v);
  if (!match) return "—";
  const h = Number(match[1]);
  return `${h % 12 || 12}:${match[2]} ${h >= 12 ? "PM" : "AM"}`;
}
function Metric({
  icon,
  title,
  value,
  detail,
  children,
}: {
  icon: ReactNode;
  title: string;
  value: ReactNode;
  detail: string;
  children?: ReactNode;
}) {
  return (
    <article className="metric">
      <div className="metric-title">
        {icon}
        <h3>{title}</h3>
      </div>
      <strong>{value}</strong>
      {children}
      <p>{detail}</p>
    </article>
  );
}
export default function App() {
  const [place, setPlace] = useState(initialPlace),
    [data, setData] = useState<WeatherData | null>(null),
    [busy, setBusy] = useState(true),
    [error, setError] = useState(""),
    [revision, setRevision] = useState(0);
  const [unit, setUnit] = useState<Unit>(() =>
    readLocal<Unit>("weather-unit", "metric") === "imperial"
      ? "imperial"
      : "metric",
  );
  const [saved, setSaved] = useState<Location[]>(() => {
    const a = readLocal<unknown>("weather-cities", []);
    return Array.isArray(a) ? a.filter(validPlace).slice(0, 8) : [];
  });
  const [scene, setScene] = useState<SceneOverride>("auto"),
    [paused, setPaused] = useState(
      () => readLocal<boolean>("weather-motion", true) === false,
    ),
    [reduced, setReduced] = useState(
      () => matchMedia("(prefers-reduced-motion: reduce)").matches,
    );
  const [searchOpen, setSearchOpen] = useState(false),
    [query, setQuery] = useState(""),
    [results, setResults] = useState<Location[]>([]),
    [searchStatus, setSearchStatus] = useState(""),
    [selectedResult, setSelectedResult] = useState(-1),
    [locating, setLocating] = useState(false),
    [notice, setNotice] = useState("");
  const [selectedDay, setSelectedDay] = useState(0),
    [activeNav, setActiveNav] = useState("today");
  const dialog = useRef<HTMLDialogElement>(null),
    contentRef = useRef<HTMLElement>(null),
    searchInput = useRef<HTMLInputElement>(null),
    searchTrigger = useRef<HTMLButtonElement>(null),
    hoursRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const q = matchMedia("(prefers-reduced-motion: reduce)");
    const fn = () => setReduced(q.matches);
    q.addEventListener("change", fn);
    return () => q.removeEventListener("change", fn);
  }, []);
  useEffect(() => {
    saveLocal("weather-unit", unit);
  }, [unit]);
  useEffect(() => {
    saveLocal("weather-motion", !paused);
  }, [paused]);
  useEffect(() => {
    if (!notice) return;
    const id = setTimeout(() => setNotice(""), 5000);
    return () => clearTimeout(id);
  }, [notice]);
  useEffect(() => {
    if (searchOpen) {
      dialog.current?.showModal();
      searchInput.current?.focus();
    } else if (dialog.current?.open) {
      dialog.current.close();
      searchTrigger.current?.focus();
    }
  }, [searchOpen]);
  useEffect(() => {
    const c = new AbortController();
    let active = true;
    let inFlight = false;
    async function update() {
      if (inFlight) return;
      inFlight = true;
      setBusy(true);
      try {
        const r = await fetch(
          `/api/weather?lat=${place.latitude}&lon=${place.longitude}`,
          { signal: c.signal },
        );
        const j = await r.json();
        if (!r.ok)
          throw new Error(
            typeof j.error === "string"
              ? j.error
              : "Weather is unavailable. Please try again.",
          );
        if (active) {
          setData(j);
          setError("");
        }
      } catch (e) {
        if (active && !c.signal.aborted)
          setError(e instanceof Error ? e.message : "Unable to connect.");
      } finally {
        inFlight = false;
        if (active) setBusy(false);
      }
    }
    update();
    const id = setInterval(() => {
      if (!document.hidden) update();
    }, 300000);
    const onVisible = () => {
      if (!document.hidden) update();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      active = false;
      c.abort();
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [place, revision]);
  useEffect(() => {
    setSelectedResult(-1);
    setResults([]);
    if (!searchOpen || query.trim().length < 2) {
      setSearchStatus("");
      return;
    }
    const c = new AbortController();
    setSearchStatus("Searching…");
    const id = setTimeout(async () => {
      try {
        const r = await fetch(
          `/api/search?q=${encodeURIComponent(query.trim())}`,
          { signal: c.signal },
        );
        const j = await r.json();
        if (!r.ok) throw new Error();
        if (c.signal.aborted) return;
        const list = (j.results || [])
          .map((x: Location & { admin1?: string }) => ({
            ...x,
            region: x.admin1,
          }))
          .filter(validPlace);
        setResults(list);
        setSearchStatus(
          list.length ? "" : "No places found. Try a different spelling.",
        );
      } catch {
        if (!c.signal.aborted)
          setSearchStatus("Search is unavailable. Please try again.");
      }
    }, 280);
    return () => {
      clearTimeout(id);
      c.abort();
    };
  }, [query, searchOpen]);
  useEffect(() => {
    const fn = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "k") {
        e.preventDefault();
        setSearchOpen(true);
      }
    };
    window.addEventListener("keydown", fn);
    return () => window.removeEventListener("keydown", fn);
  }, []);
  useEffect(() => {
    contentRef.current?.scrollTo({top:0,behavior:"instant"});
  }, [activeNav]);
  function openScreen(screen:string) {
    setActiveNav(screen);
    contentRef.current?.scrollTo({top:0,behavior:"instant"});
  }
  const same = (a: Location, b: Location) =>
    a.latitude === b.latitude && a.longitude === b.longitude;
  function choose(p: Location) {
    setPlace({ ...p });
    setData(null);
    setBusy(true);
    setError("");
    setSelectedDay(0);
    setSearchOpen(false);
    setQuery("");
    openScreen("today");
    const u = new URL(location.href);
    u.search = new URLSearchParams({
      lat: String(p.latitude),
      lon: String(p.longitude),
      name: p.name,
      ...(p.region ? { region: p.region } : {}),
    }).toString();
    history.replaceState(null, "", u);
  }
  function save() {
    const exists = saved.some((x) => same(x, place));
    const next = exists
      ? saved.filter((x) => !same(x, place))
      : [...saved, place].slice(-8);
    setSaved(next);
    setNotice(
      saveLocal("weather-cities", next)
        ? exists
          ? "Place removed from favorites"
          : "Place saved to favorites"
        : "This browser could not save your favorites.",
    );
  }
  function locate() {
    if (!navigator.geolocation) {
      setSearchStatus(
        "Location is unavailable in this browser. Search for your city.",
      );
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setLocating(false);
        choose({
          name: "Current location",
          latitude: p.coords.latitude,
          longitude: p.coords.longitude,
        });
      },
      () => {
        setLocating(false);
        setSearchStatus(
          "Location access was unavailable. You can search for your city.",
        );
      },
      { timeout: 10000, maximumAge: 300000 },
    );
  }
  const temp = (n: number | null | undefined) => formatTemperature(n, unit),
    current = data?.current,
    today = data?.daily[0],
    isSaved = saved.some((x) => same(x, place)),
    hours = data ? upcomingHours(data) : [];
  const scenePath = sceneFor(data, scene),
    sceneId = scenePath.split("/").pop()?.split(".")[0],
    sceneInfo = scenes.find((s) => s.id === sceneId) || scenes[0],
    motion = !paused && !reduced;
  const rangeMin = Math.min(
      ...(data?.daily.flatMap((d) =>
        d.temperatureMin == null ? [] : [d.temperatureMin],
      ) || [0]),
    ),
    rangeMax = Math.max(
      ...(data?.daily.flatMap((d) =>
        d.temperatureMax == null ? [] : [d.temperatureMax],
      ) || [1]),
    );
  const detailDay = data?.daily[selectedDay];
  const summary = current
    ? `${conditionFor(current.weathercode).label} with a high of ${temp(today?.temperatureMax)}. ${today?.precipitationProbabilityMax == null ? "" : `${today.precipitationProbabilityMax}% chance of precipitation today.`}`
    : error ? "Weather is currently unavailable. Refresh to try again." : "Your forecast is on its way.";
  return (
    <div className={`weather-app theme-${sceneId}`} data-screen={activeNav}>
      <a className="skip-link" href="#app-content">
        Skip to weather
      </a>
      <header className="app-header">
        <div className="phone-title"><small>WEATHER</small><h1>{activeNav === "today" ? "Weather" : activeNav === "forecast" ? "Forecast" : "Scenery"}</h1></div>
        <div className="header-actions">
          <button
            ref={searchTrigger}
            className="search-trigger"
            aria-label="Find a place"
            onClick={() => setSearchOpen(true)}
          >
            <Search size={17} />
            <span>Find a place</span>
            <kbd>⌘ K</kbd>
          </button>
          <div className="unit-switch" aria-label="Temperature units">
            {(["metric", "imperial"] as Unit[]).map((u) => (
              <button
                key={u}
                aria-pressed={unit === u}
                className={unit === u ? "selected" : ""}
                onClick={() => setUnit(u)}
              >
                °{u === "metric" ? "C" : "F"}
              </button>
            ))}
          </div>
        </div>
      </header>
      <main className="content" id="app-content" ref={contentRef} tabIndex={-1} aria-label={activeNav === "today" ? "Weather screen" : activeNav === "forecast" ? "Forecast screen" : "Scenery screen"}>
        <div className="places-bar">
          <span>
            <MapPin size={14} /> YOUR PLACES
          </span>
          <div className="place-chips">
            <button
              className="place-chip selected"
              onClick={() => openScreen("today")}
            >
              <span className="tiny-dot" />
              {place.name}
            </button>
            {saved
              .filter((p) => !same(p, place))
              .map((p) => (
                <button
                  key={`${p.latitude},${p.longitude}`}
                  className="place-chip"
                  onClick={() => choose(p)}
                >
                  {p.name}
                </button>
              ))}
            <button
              className="add-place"
              onClick={() => setSearchOpen(true)}
              aria-label="Add a place"
            >
              <Plus size={16} />
            </button>
          </div>
        </div>
        <section id="today" className="today-section">
          <div className="section-intro">
            <div>
              <span className="eyebrow">YOUR WORLD, AT A GLANCE</span>
              <h1>Every day, a different feeling.</h1>
            </div>
            <p>{localDateLabel(current?.time)}</p>
          </div>
          <div className="hero-card">
            <div className="art-frame">
              <img
                key={scenePath}
                className="landscape"
                src={scenePath}
                alt={`${sceneInfo.label} alpine lake with ${sceneInfo.note.toLowerCase()}`}
                width="1672"
                height="941"
                fetchPriority="high"
              />
              <LivingScene data={data} scene={scene} paused={!motion} />
              <div className="hero-shade" />
            </div>
            <div className="hero-reading">
              <div className="hero-place">
                <MapPin size={17} />
                <h2>{place.name}</h2>
                <button
                  className="save-button"
                  aria-label={isSaved ? "Remove saved city" : "Save city"}
                  aria-pressed={isSaved}
                  onClick={save}
                >
                  <Bookmark
                    size={18}
                    fill={isSaved ? "currentColor" : "none"}
                  />
                </button>
              </div>
              <p className="hero-region">
                {[place.region, place.country].filter(Boolean).join(", ") ||
                  data?.timezone.replaceAll("_", " ") ||
                  "Selected location"}
              </p>
              <div
                className={`hero-temp ${busy && !data ? "loading-pulse" : ""}`}
              >
                {temp(current?.temperature)}
                <span>{unit === "metric" ? "C" : "F"}</span>
              </div>
              <div className="hero-condition">
                <WeatherIcon
                  code={current?.weathercode}
                  isDay={current?.isDay}
                  size={26}
                />
                <span>
                  {current
                    ? conditionFor(current.weathercode).label
                    : busy
                      ? "Finding your forecast…"
                      : "Forecast unavailable"}
                </span>
              </div>
              <div className="hero-feels">
                Feels like {temp(current?.apparentTemperature)}
                <span />
                <ArrowUp size={13} />
                {temp(today?.temperatureMax)}
                <ArrowDown size={13} />
                {temp(today?.temperatureMin)}
              </div>
            </div>
            <div className="hero-bottom">
              <div className="weather-status">
                <span
                  className={`status-dot ${error || data?.stale ? "warning" : ""}`}
                />
                <span>
                  {busy
                    ? "Updating…"
                    : data?.stale
                      ? "Saved forecast"
                      : data
                        ? "Updated " +
                          new Date(data.updatedAt).toLocaleTimeString([], {
                            hour: "2-digit",
                            minute: "2-digit",
                          })
                        : "Not connected"}
                </span>
                <button
                  aria-label="Refresh forecast"
                  disabled={busy}
                  onClick={() => setRevision((x) => x + 1)}
                >
                  <RefreshCw size={13} className={busy ? "spin" : ""} />
                </button>
              </div>
              <button
                className="motion-control"
                aria-label={
                  motion
                    ? "Pause scenery animation"
                    : "Enable scenery animation"
                }
                aria-pressed={motion}
                onClick={() => {
                  setReduced(false);
                  setPaused(motion);
                }}
              >
                {motion ? <Pause size={12} /> : <Play size={12} />}
                <span>{motion ? "Living scenery" : "Motion paused"}</span>
              </button>
            </div>
          </div>
          <div className="hero-caption">
            <span>
              <span className="caption-dot" />
              {scene === "auto"
                ? "Weather-inspired scene"
                : `${sceneInfo.label} preview`}
              <span className="caption-divider">/</span>
              {sceneInfo.title}
            </span>
            <button
              className={scene === "auto" ? "auto-active" : ""}
              onClick={() => setScene("auto")}
            >
              {scene === "auto" ? <Check size={13} /> : <RefreshCw size={13} />}{" "}
              Auto scenery
            </button>
          </div>
          {error && (
            <div className="error-banner" role="alert">
              <Cloud size={19} />
              <span>
                {error}
                {data ? " Your last forecast is still shown." : ""}
              </span>
              <button onClick={() => setRevision((x) => x + 1)}>
                Try again
              </button>
            </div>
          )}
          <div className="forecast-summary">
            <span className="summary-icon">
              <WeatherIcon code={current?.weathercode} isDay={current?.isDay} size={23} />
            </span>
            <p>{summary}</p>
            <a href="#forecast" onClick={e=>{e.preventDefault();openScreen("forecast");}}>
              See the week <ArrowUpRight size={15} />
            </a>
          </div>
        </section>
        <section
          className="hourly-panel surface"
          aria-labelledby="hourly-title"
        >
          <div className="panel-heading">
            <div>
              <span className="eyebrow">PLAN YOUR DAY</span>
              <h2 id="hourly-title">The next 24 hours</h2>
            </div>
            <div className="hour-controls">
              <span>
                Local time
                {data ? " · " + data.timezone.replaceAll("_", " ") : ""}
              </span>
              <button
                aria-label="Earlier hours"
                onClick={() =>
                  hoursRef.current?.scrollBy({
                    left: -450,
                    behavior: reduced ? "instant" : "smooth",
                  })
                }
              >
                <ChevronLeft size={17} />
              </button>
              <button
                aria-label="Later hours"
                onClick={() =>
                  hoursRef.current?.scrollBy({
                    left: 450,
                    behavior: reduced ? "instant" : "smooth",
                  })
                }
              >
                <ChevronRight size={17} />
              </button>
            </div>
          </div>
          <div
            className="hour-scroll"
            ref={hoursRef}
            tabIndex={0}
            aria-label="Hourly forecast, scroll for more hours"
          >
            {hours.length ? (
              hours.map((h, i) => (
                <article
                  className={`hour-item ${i === 0 ? "now" : ""}`}
                  key={h.time}
                >
                  <span>{i === 0 ? "Now" : formatHour(h.time)}</span>
                  <WeatherIcon code={h.weathercode} isDay={h.isDay} size={28} />
                  <strong>{temp(h.temperature)}</strong>
                  <small>
                    <Droplets size={11} />
                    {h.precipitationProbability == null
                      ? "—"
                      : `${h.precipitationProbability}%`}
                  </small>
                </article>
              ))
            ) : (
              <p className="empty-state">
                {busy
                  ? "Loading your hourly outlook…"
                  : "Hourly weather will appear when connected."}
              </p>
            )}
          </div>
        </section>
        <section id="forecast" className="forecast-grid">
          <div className="weekly-panel surface">
            <div className="panel-heading">
              <div>
                <span className="eyebrow">A LITTLE FURTHER AHEAD</span>
                <h2>Your week, in weather</h2>
              </div>
              <span className="subtle-tag">7 days</span>
            </div>
            <div className="week-head" aria-hidden="true">
              <span>Day</span>
              <span>Forecast</span>
              <span>Low / High</span>
            </div>
            {data?.daily.map((d, i) => (
              <button
                key={d.date}
                className={`day-row ${selectedDay === i ? "chosen" : ""}`}
                aria-expanded={selectedDay === i}
                onClick={() => setSelectedDay(i)}
              >
                <strong>{i === 0 ? "Today" : weekday(d.date)}</strong>
                <span className="day-icon">
                  <WeatherIcon code={d.weathercode} size={22} />
                  <small>
                    {d.precipitationProbabilityMax == null
                      ? "—"
                      : d.precipitationProbabilityMax + "%"}
                  </small>
                </span>
                <span className="day-low">{temp(d.temperatureMin)}</span>
                <span className="temp-track" aria-hidden="true">
                  <i
                    style={{
                      left: `${d.temperatureMin == null ? 0 : ((d.temperatureMin - rangeMin) / Math.max(1, rangeMax - rangeMin)) * 100}%`,
                      width: `${d.temperatureMax == null || d.temperatureMin == null ? 0 : Math.max(3, ((d.temperatureMax - d.temperatureMin) / Math.max(1, rangeMax - rangeMin)) * 100)}%`,
                    }}
                  />
                </span>
                <b>{temp(d.temperatureMax)}</b>
                <ChevronRight size={14} />
              </button>
            )) || (
              <p className="empty-state">
                {busy
                  ? "Loading the week ahead…"
                  : "Connect to see your weekly forecast."}
              </p>
            )}
            {detailDay && (
              <div className="day-detail">
                <span>
                  <WeatherIcon code={detailDay.weathercode} size={18} />
                  {conditionFor(detailDay.weathercode).label}
                </span>
                <p>
                  {selectedDay === 0 ? "Today" : weekday(detailDay.date)} ·{" "}
                  {decimal(detailDay.precipitationSum, 1)} mm precipitation · Wind up to{" "}
                  {windSpeed(detailDay.windspeedMax, unit)}
                </p>
              </div>
            )}
          </div>
          <div className="details-column">
            <div className="details-heading">
              <h2>The finer details</h2>
              <span>Right now</span>
            </div>
            <div className="metric-grid">
              <Metric
                icon={<Wind size={17} />}
                title="Wind"
                value={windSpeed(current?.windspeed, unit)}
                detail={"Gusts " + windSpeed(current?.windGust, unit)}
              >
                <div className="wind-lines" aria-hidden="true">
                  <i />
                  <i />
                  <i />
                </div>
              </Metric>
              <Metric
                icon={<Droplets size={17} />}
                title="Humidity"
                value={
                  <>
                    {decimal(current?.humidity)}
                    <em>%</em>
                  </>
                }
                detail={"Dew point " + temp(current?.dewPoint)}
              >
                <div className="meter">
                  <i style={{ width: `${current?.humidity ?? 0}%` }} />
                </div>
              </Metric>
              <Metric
                icon={<Sun size={17} />}
                title="UV index"
                value={
                  <>
                    {decimal(current?.uvindex, 1)}
                    <em>{uvLabel(current?.uvindex)}</em>
                  </>
                }
                detail={"Today’s peak " + decimal(today?.uvIndexMax, 1)}
              >
                <div className="uv-meter">
                  <i
                    style={{
                      left: `${Math.min(100, ((current?.uvindex ?? 0) / 12) * 100)}%`,
                    }}
                  />
                </div>
              </Metric>
              <Metric
                icon={<Cloud size={17} />}
                title="Air quality"
                value={
                  <>
                    {decimal(data?.airQuality?.usAqi)}
                    <em>{aqiLabel(data?.airQuality?.usAqi)}</em>
                  </>
                }
                detail="US AQI · model estimate"
              >
                <div className="aq-dots" aria-hidden="true">
                  {Array.from({ length: 12 }, (_, i) => (
                    <i
                      key={i}
                      className={
                        data?.airQuality?.usAqi != null &&
                        i < Math.ceil(data.airQuality.usAqi / 25)
                          ? "filled"
                          : ""
                      }
                    />
                  ))}
                </div>
              </Metric>
            </div>
            <div className="daylight surface">
              <div>
                <Sunrise size={22} />
                <span>
                  Sunrise<strong>{clockTime(today?.sunrise)}</strong>
                </span>
              </div>
              <div className="sun-arc" aria-hidden="true">
                <Sun size={18} />
              </div>
              <div>
                <Sunset size={22} />
                <span>
                  Sunset<strong>{clockTime(today?.sunset)}</strong>
                </span>
              </div>
            </div>
          </div>
        </section>
        <section id="scenes" className="scene-gallery">
          <div className="panel-heading">
            <div>
              <span className="eyebrow">A WINDOW INTO EVERY SEASON</span>
              <h2>A change of scenery.</h2>
              <p>Five little escapes. One live forecast.</p>
            </div>
            <button className="text-button" onClick={() => {setScene("auto");openScreen("today");}}>
              {scene === "auto" ? <Check size={14} /> : <RefreshCw size={14} />}{" "}
              Follow the weather
            </button>
          </div>
          <div className="scene-cards">
            {scenes.map((s) => (
              <button
                className={`scene-card ${sceneId === s.id ? "selected" : ""}`}
                aria-pressed={scene === s.id}
                key={s.id}
                onClick={() => {
                  setScene(s.id);
                  openScreen("today");
                }}
              >
                <span className="scene-thumb">
                  <img
                    loading="lazy"
                    src={`/images/landscapes/${s.id}.jpg`}
                    width="1672"
                    height="941"
                    alt=""
                  />
                  {sceneId === s.id && (
                    <span className="scene-check">
                      <Check size={15} />
                    </span>
                  )}
                </span>
                <span className="scene-label">
                  {s.label}
                  <ArrowUpRight size={15} />
                </span>
                <small>{s.note}</small>
              </button>
            ))}
          </div>
          <p className="scene-disclosure">
            Scenery is an artistic interpretation. Previews change the
            atmosphere; your forecast stays in {place.name}.
          </p>
        </section>
        <footer className="app-footer">
          <span>
            <Sun size={16} /> Made for a moment outside.
          </span>
        </footer>
      </main>
      <nav className="phone-tabs" aria-label="App navigation">
        {[{id:"today",label:"Weather",icon:Sun},{id:"forecast",label:"Forecast",icon:CloudSun},{id:"scenes",label:"Scenery",icon:Sunrise}].map(({id,label,icon:Icon})=><button key={id} aria-current={activeNav===id&&!searchOpen?"page":undefined} className={activeNav===id&&!searchOpen?"selected":""} onClick={()=>openScreen(id)}><Icon size={22} strokeWidth={1.6}/><span>{label}</span></button>)}
        <button className={searchOpen?"selected":""} onClick={()=>setSearchOpen(true)} aria-label="Places"><MapPin size={22} strokeWidth={1.6}/><span>Places</span></button>
      </nav>
      <dialog
        className="search-dialog"
        aria-labelledby="search-dialog-title"
        ref={dialog}
        onCancel={() => setSearchOpen(false)}
        onClick={(e) => {
          if (e.target === dialog.current) setSearchOpen(false);
        }}
      >
        <div className="dialog-inner">
          <div className="dialog-heading">
            <div>
              <span className="eyebrow">SOMEWHERE IN THE WORLD</span>
              <h2 id="search-dialog-title">Find your forecast.</h2>
            </div>
            <button
              className="icon-button"
              aria-label="Close search"
              onClick={() => setSearchOpen(false)}
            >
              <X size={20} />
            </button>
          </div>
          <div className="search-input-wrap">
            <Search size={21} />
            <input
              ref={searchInput}
              aria-label="Search city"
              role="combobox"
              aria-expanded={results.length > 0}
              aria-controls="city-results"
              aria-activedescendant={
                selectedResult >= 0 ? `city-${selectedResult}` : undefined
              }
              autoComplete="off"
              placeholder="City or place name"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  setSelectedResult((i) => Math.min(results.length - 1, i + 1));
                }
                if (e.key === "ArrowUp") {
                  e.preventDefault();
                  setSelectedResult((i) => Math.max(-1, i - 1));
                }
                if (e.key === "Enter" && results.length) {
                  e.preventDefault();
                  choose(results[Math.max(0, selectedResult)]);
                }
              }}
            />
            {query && (
              <button aria-label="Clear search" onClick={() => setQuery("")}>
                <X size={16} />
              </button>
            )}
          </div>
          <button className="use-location" onClick={locate} disabled={locating}>
            <LocateFixed size={19} />
            {locating ? "Finding your location…" : "Use my current location"}
            <ArrowUpRight size={16} />
          </button>
          <div
            className="search-results"
            id="city-results"
            role="listbox"
            aria-label="Places"
          >
            {results.map((p, i) => (
              <button
                id={`city-${i}`}
                role="option"
                aria-selected={selectedResult === i}
                key={`${p.latitude},${p.longitude}`}
                onClick={() => choose(p)}
              >
                <MapPin size={19} />
                <span>
                  <strong>{p.name}</strong>
                  <small>
                    {[p.region, p.country].filter(Boolean).join(", ")}
                  </small>
                </span>
                <ChevronRight size={16} />
              </button>
            ))}
          </div>
          <p className="search-message" aria-live="polite">
            {searchStatus ||
              (!query ? "Search for a city, or let the weather find you." : "")}
          </p>
          {!query && saved.length > 0 && (
            <div className="dialog-saved">
              <span className="eyebrow">YOUR SAVED PLACES</span>
              {saved.map((p) => (
                <button
                  key={`${p.latitude},${p.longitude}`}
                  onClick={() => choose(p)}
                >
                  <Bookmark size={16} />
                  {p.name}
                  <ChevronRight size={15} />
                </button>
              ))}
            </div>
          )}
        </div>
      </dialog>
      {notice && (
        <div className="toast" role="status">
          <Check size={16} />
          {notice}
        </div>
      )}
    </div>
  );
}
