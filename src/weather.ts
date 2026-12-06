export type Unit = "metric" | "imperial";
export type Season = "spring" | "summer" | "autumn" | "winter";
export type SceneOverride = "auto" | Season | "rain";
export type WeatherKind =
  "clear" | "cloudy" | "rain" | "snow" | "fog" | "storm";
export type Reading = number | null;

/** Avoid showing a storm icon when the live observation is dry and lightly cloudy. */
export function displayCurrentCode(code: Reading | undefined, precipitation: Reading | undefined, cloudcover: Reading | undefined): Reading | undefined {
  if ([95, 96, 99].includes(code ?? -1) && (precipitation ?? 0) <= 0.1 && (cloudcover ?? 100) < 60) return 2;
  return code;
}

export interface Location {
  name: string;
  region?: string;
  country?: string;
  countryCode?: string;
  latitude: number;
  longitude: number;
}

export interface CurrentWeather {
  temperature: Reading;
  apparentTemperature: Reading;
  humidity: Reading;
  windspeed: Reading;
  winddirection: Reading;
  windGust: Reading;
  weathercode: Reading;
  cloudcover: Reading;
  pressure: Reading;
  dewPoint: Reading;
  visibility: Reading;
  precipitation: Reading;
  uvindex: Reading;
  isDay: boolean | number | null;
  /** ISO date and time in the location's timezone, as returned by the API. */
  time: string;
}

export interface HourlyWeather {
  time: string;
  temperature: Reading;
  weathercode: Reading;
  precipitationProbability: Reading;
  precipitationAmount: Reading;
  windspeed: Reading;
  uvIndex: Reading;
  isDay: boolean | number | null;
}

export interface DailyWeather {
  date: string;
  temperatureMax: Reading;
  temperatureMin: Reading;
  weathercode: Reading;
  precipitationProbabilityMax: Reading;
  precipitationSum: Reading;
  uvIndexMax: Reading;
  sunrise: string;
  sunset: string;
  windspeedMax: Reading;
}

export interface WeatherData {
  latitude: number;
  longitude: number;
  timezone: string;
  current: CurrentWeather;
  hourly: HourlyWeather[];
  daily: DailyWeather[];
  airQuality?: { usAqi: Reading; pm25: Reading; pm10: Reading } | null;
  /** Timestamp recording when these readings were fetched. */
  updatedAt: string;
  stale?: boolean;
}

export interface WeatherCondition {
  label: string;
  kind: WeatherKind;
  icon:
    | "sun"
    | "cloud-sun"
    | "cloud"
    | "cloud-fog"
    | "cloud-drizzle"
    | "cloud-rain"
    | "cloud-snow"
    | "cloud-lightning";
}

const conditions: Record<number, WeatherCondition> = {
  0: { label: "Clear sky", kind: "clear", icon: "sun" },
  1: { label: "Mostly clear", kind: "clear", icon: "cloud-sun" },
  2: { label: "Partly cloudy", kind: "cloudy", icon: "cloud-sun" },
  3: { label: "Overcast", kind: "cloudy", icon: "cloud" },
  45: { label: "Fog", kind: "fog", icon: "cloud-fog" },
  48: { label: "Freezing fog", kind: "fog", icon: "cloud-fog" },
  51: { label: "Light drizzle", kind: "rain", icon: "cloud-drizzle" },
  53: { label: "Drizzle", kind: "rain", icon: "cloud-drizzle" },
  55: { label: "Heavy drizzle", kind: "rain", icon: "cloud-drizzle" },
  56: { label: "Freezing drizzle", kind: "rain", icon: "cloud-drizzle" },
  57: { label: "Heavy freezing drizzle", kind: "rain", icon: "cloud-drizzle" },
  61: { label: "Light rain", kind: "rain", icon: "cloud-rain" },
  63: { label: "Rain", kind: "rain", icon: "cloud-rain" },
  65: { label: "Heavy rain", kind: "rain", icon: "cloud-rain" },
  66: { label: "Light freezing rain", kind: "rain", icon: "cloud-rain" },
  67: { label: "Freezing rain", kind: "rain", icon: "cloud-rain" },
  71: { label: "Light snow", kind: "snow", icon: "cloud-snow" },
  73: { label: "Snow", kind: "snow", icon: "cloud-snow" },
  75: { label: "Heavy snow", kind: "snow", icon: "cloud-snow" },
  77: { label: "Snow grains", kind: "snow", icon: "cloud-snow" },
  80: { label: "Light showers", kind: "rain", icon: "cloud-rain" },
  81: { label: "Rain showers", kind: "rain", icon: "cloud-rain" },
  82: { label: "Heavy showers", kind: "rain", icon: "cloud-rain" },
  85: { label: "Snow showers", kind: "snow", icon: "cloud-snow" },
  86: { label: "Heavy snow showers", kind: "snow", icon: "cloud-snow" },
  95: { label: "Thunderstorm", kind: "storm", icon: "cloud-lightning" },
  96: {
    label: "Thunderstorm with hail",
    kind: "storm",
    icon: "cloud-lightning",
  },
  99: {
    label: "Heavy thunderstorm with hail",
    kind: "storm",
    icon: "cloud-lightning",
  },
};

export function conditionFor(code: Reading | undefined): WeatherCondition {
  return code != null && Object.hasOwn(conditions, code)
    ? { ...conditions[code] }
    : { label: "Weather unavailable", kind: "cloudy", icon: "cloud" };
}

/** Parse a calendar date without letting the browser's timezone shift its day. */
function localDate(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:T|\s|$)/.exec(value);
  if (!match) return null;
  const date = new Date(`${match[1]}-${match[2]}-${match[3]}T00:00:00Z`);
  if (
    !Number.isFinite(date.getTime()) ||
    date.toISOString().slice(0, 10) !== match[0].slice(0, 10)
  )
    return null;
  return date;
}

/** A comparable wall-clock value; this deliberately does not apply a timezone offset. */
function localHour(value: string): number | null {
  const date = localDate(value);
  const time = /^\d{4}-\d{2}-\d{2}[T\s](\d{2}):(\d{2})/.exec(value);
  if (!date || !time || Number(time[1]) > 23 || Number(time[2]) > 59)
    return null;
  return date.getTime() + Number(time[1]) * 60 * 60 * 1000;
}

/** Meteorological seasons, using the selected place's local month and hemisphere. */
export function getSeason(localTime: string, latitude: number): Season {
  const month = (localDate(localTime) ?? new Date()).getUTCMonth() + 1;
  const north: Season =
    month >= 3 && month <= 5
      ? "spring"
      : month >= 6 && month <= 8
        ? "summer"
        : month >= 9 && month <= 11
          ? "autumn"
          : "winter";
  if (latitude >= 0 || !Number.isFinite(latitude)) return north;
  const opposite: Record<Season, Season> = {
    spring: "autumn",
    summer: "winter",
    autumn: "spring",
    winter: "summer",
  };
  return opposite[north];
}

/** Preview changes artwork only; readings and actual weather conditions are untouched. */
export function sceneFor(
  data: WeatherData | null | undefined,
  override: SceneOverride = "auto",
): string {
  if (override !== "auto") return `/images/landscapes/${override}.jpg`;
  const condition = conditionFor(data?.current.weathercode);
  if (condition.kind === "rain" || condition.kind === "storm")
    return "/images/landscapes/rain.jpg";
  if (condition.kind === "snow") return "/images/landscapes/winter.jpg";
  const season = getSeason(
    data?.current.time ?? new Date().toISOString(),
    data?.latitude ?? 0,
  );
  return `/images/landscapes/${season}.jpg`;
}

export function formatTemperature(
  value: Reading | undefined,
  unit: Unit = "metric",
): string {
  if (value == null || !Number.isFinite(value)) return "—";
  return `${Math.round(unit === "imperial" ? (value * 9) / 5 + 32 : value)}°`;
}

/** The API always supplies wind in km/h. */
export function windSpeed(
  value: Reading | undefined,
  unit: Unit = "metric",
): string {
  if (value == null || !Number.isFinite(value) || value < 0) return "—";
  return `${Math.round(unit === "imperial" ? value / 1.609344 : value)} ${unit === "imperial" ? "mph" : "km/h"}`;
}

export function weekday(localDateString: string): string {
  const date = localDate(localDateString);
  return date
    ? new Intl.DateTimeFormat("en", {
        weekday: "short",
        timeZone: "UTC",
      }).format(date)
    : "—";
}

export function formatHour(localTime: string): string {
  const hour = localHour(localTime);
  if (hour === null) return "—";
  const clockHour = new Date(hour).getUTCHours();
  return `${clockHour % 12 || 12} ${clockHour >= 12 ? "PM" : "AM"}`;
}

/** Includes the current forecast hour, then future hours in the location's clock. */
export function upcomingHours(data: WeatherData, limit = 24): HourlyWeather[] {
  const currentHour = localHour(data.current.time);
  if (currentHour === null || !Number.isFinite(limit) || limit <= 0) return [];
  return data.hourly
    .map((hour) => ({ hour, timestamp: localHour(hour.time) }))
    .filter(
      (entry): entry is { hour: HourlyWeather; timestamp: number } =>
        entry.timestamp !== null && entry.timestamp >= currentHour,
    )
    .sort((a, b) => a.timestamp - b.timestamp)
    .slice(0, Math.floor(limit))
    .map((entry) => entry.hour);
}
