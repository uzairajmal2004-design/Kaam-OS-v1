export type WeatherResult =
  | {
      ok: true;
      city: string;
      current: {
        time: string;
        temperature_c: number;
        feels_like_c: number;
        humidity_percent: number;
        wind_kmh: number;
        precipitation_mm: number;
        condition: string;
      };
      today: {
        max_c: number | null;
        min_c: number | null;
        rain_chance_percent: number | null;
        condition: string;
      };
    }
  | { ok: false; error: string };

const GEO_URL = 'https://geocoding-api.open-meteo.com/v1/search';
const FORECAST_URL = 'https://api.open-meteo.com/v1/forecast';
const GEO_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const FORECAST_CACHE_TTL_MS = 5 * 60 * 1000;
const WEATHER_TIMEOUT_MS = 7000;
const CACHE_MAX_ENTRIES = 60;

const WEATHER_CODES: Record<number, string> = {
  0: 'Clear sky',
  1: 'Mainly clear',
  2: 'Partly cloudy',
  3: 'Overcast',
  45: 'Fog',
  48: 'Depositing rime fog',
  51: 'Light drizzle',
  53: 'Moderate drizzle',
  55: 'Dense drizzle',
  56: 'Light freezing drizzle',
  57: 'Dense freezing drizzle',
  61: 'Slight rain',
  63: 'Moderate rain',
  65: 'Heavy rain',
  66: 'Light freezing rain',
  67: 'Heavy freezing rain',
  71: 'Slight snow',
  73: 'Moderate snow',
  75: 'Heavy snow',
  77: 'Snow grains',
  80: 'Slight rain showers',
  81: 'Moderate rain showers',
  82: 'Violent rain showers',
  85: 'Slight snow showers',
  86: 'Heavy snow showers',
  95: 'Thunderstorm',
  96: 'Thunderstorm with slight hail',
  99: 'Thunderstorm with heavy hail',
};

function weatherLabel(code: number | undefined): string {
  if (typeof code !== 'number') return 'Unknown';
  return WEATHER_CODES[code] ?? `Weather code ${code}`;
}

function round(value: number | undefined | null, digits = 1): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

type GeocodingResponse = {
  results?: {
    name: string;
    latitude: number;
    longitude: number;
    country?: string;
    admin1?: string;
  }[];
};

type ForecastResponse = {
  current?: {
    time?: string;
    temperature_2m?: number;
    apparent_temperature?: number;
    relative_humidity_2m?: number;
    wind_speed_10m?: number;
    precipitation?: number;
    weather_code?: number;
  };
  daily?: {
    weather_code?: (number | null)[];
    temperature_2m_max?: (number | null)[];
    temperature_2m_min?: (number | null)[];
    precipitation_probability_max?: (number | null)[];
  };
};

type GeoPlace = NonNullable<GeocodingResponse['results']>[number];
type CachedValue<T> = { expiresAt: number; value: T };

const geoCache = new Map<string, CachedValue<GeoPlace>>();
const forecastCache = new Map<string, CachedValue<Extract<WeatherResult, { ok: true }>>>();

function readCache<T>(cache: Map<string, CachedValue<T>>, key: string): T | null {
  const entry = cache.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    cache.delete(key);
    return null;
  }
  return entry.value;
}

function writeCache<T>(
  cache: Map<string, CachedValue<T>>,
  key: string,
  value: T,
  ttlMs: number,
): void {
  if (cache.size >= CACHE_MAX_ENTRIES) {
    const oldestKey = cache.keys().next().value;
    if (typeof oldestKey === 'string') cache.delete(oldestKey);
  }
  cache.set(key, { expiresAt: Date.now() + ttlMs, value });
}

export function getDefaultCity(): string {
  const configured = (process.env.AASHI_DEFAULT_CITY ?? '').trim();
  return configured.length > 0 ? configured : 'Lahore';
}

export async function getWeather(city?: string): Promise<WeatherResult> {
  const requested = (city ?? '').trim() || getDefaultCity();
  // "Lahore, Pakistan" -> search by the city part only.
  const searchName = requested.split(',')[0]?.trim() || requested;

  try {
    const geoKey = searchName.toLowerCase();
    let place = readCache(geoCache, geoKey);

    if (!place) {
      const geoUrl = new URL(GEO_URL);
      geoUrl.searchParams.set('name', searchName);
      geoUrl.searchParams.set('count', '1');
      geoUrl.searchParams.set('language', 'en');
      geoUrl.searchParams.set('format', 'json');

      const geoResponse = await fetch(geoUrl, {
        signal: AbortSignal.timeout(WEATHER_TIMEOUT_MS),
        cache: 'no-store',
      });
      if (!geoResponse.ok) {
        return { ok: false, error: `Weather service ne city search fail kar di (HTTP ${geoResponse.status}).` };
      }

      const geo = (await geoResponse.json()) as GeocodingResponse;
      place = geo.results?.[0] ?? null;
      if (!place) {
        return {
          ok: false,
          error: `"${requested}" naam ki koi jagah nahi mili. Sheher ka doosra naam try karein.`,
        };
      }
      writeCache(geoCache, geoKey, place, GEO_CACHE_TTL_MS);
    }

    const forecastKey = `${place.latitude.toFixed(2)},${place.longitude.toFixed(2)}`;
    const cachedForecast = readCache(forecastCache, forecastKey);
    if (cachedForecast) return cachedForecast;

    const forecastUrl = new URL(FORECAST_URL);
    forecastUrl.searchParams.set('latitude', String(place.latitude));
    forecastUrl.searchParams.set('longitude', String(place.longitude));
    forecastUrl.searchParams.set(
      'current',
      'temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,weather_code,wind_speed_10m',
    );
    forecastUrl.searchParams.set(
      'daily',
      'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max',
    );
    forecastUrl.searchParams.set('timezone', 'auto');
    forecastUrl.searchParams.set('forecast_days', '1');

    const forecastResponse = await fetch(forecastUrl, {
      signal: AbortSignal.timeout(WEATHER_TIMEOUT_MS),
      cache: 'no-store',
    });
    if (!forecastResponse.ok) {
      return { ok: false, error: `Weather forecast nahi mila (HTTP ${forecastResponse.status}).` };
    }

    const forecast = (await forecastResponse.json()) as ForecastResponse;
    const current = forecast.current;
    const daily = forecast.daily;

    if (!current || typeof current.temperature_2m !== 'number') {
      return { ok: false, error: 'Weather service se adhoora jawab aaya.' };
    }

    const displayCity = [place.name, place.admin1, place.country].filter(Boolean).join(', ');

    const result: Extract<WeatherResult, { ok: true }> = {
      ok: true,
      city: displayCity,
      current: {
        time: current.time ?? '',
        temperature_c: round(current.temperature_2m) ?? 0,
        feels_like_c: round(current.apparent_temperature) ?? 0,
        humidity_percent: round(current.relative_humidity_2m, 0) ?? 0,
        wind_kmh: round(current.wind_speed_10m) ?? 0,
        precipitation_mm: round(current.precipitation) ?? 0,
        condition: weatherLabel(current.weather_code),
      },
      today: {
        max_c: round(daily?.temperature_2m_max?.[0]),
        min_c: round(daily?.temperature_2m_min?.[0]),
        rain_chance_percent: round(daily?.precipitation_probability_max?.[0], 0),
        condition: weatherLabel(daily?.weather_code?.[0] ?? undefined),
      },
    };
    writeCache(forecastCache, forecastKey, result, FORECAST_CACHE_TTL_MS);
    return result;
  } catch (error) {
    const timedOut = error instanceof Error && error.name === 'TimeoutError';
    return {
      ok: false,
      error: timedOut
        ? 'Weather service ne jawab dene mein waqt laga diya.'
        : 'Weather service se rabta nahi ho raha. Internet check karein.',
    };
  }
}
