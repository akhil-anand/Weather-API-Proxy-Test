import { z } from 'zod'
import { HttpError } from '../../common/errors/http-error.js'
const location = z.object({
  name: z.string().min(1),
  country: z.string().optional(),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
})
const places = z
  .object({ results: z.array(location).optional(), generationtime_ms: z.number().optional() })
  .refine((v) => v.results !== undefined || v.generationtime_ms !== undefined)
const conditions = z.object({
  current: z.object({
    time: z.iso.datetime({ local: true }),
    temperature_2m: z.number(),
    relative_humidity_2m: z.number().min(0).max(100),
    wind_speed_10m: z.number().nonnegative(),
    weather_code: z.number().int(),
  }),
})
async function read(fetcher, endpoint, params, schema, signal) {
  const url = new URL(endpoint)
  url.search = new URLSearchParams(params)
  const response = await fetcher(url, { signal, redirect: 'error' })
  if (response.status === 429) throw new HttpError(503, 'Weather provider rate limit reached')
  if (!response.ok) throw new HttpError(502, 'Weather provider failed')
  return schema.parse(await response.json())
}
export function weatherRepository(fetcher, timeout) {
  return async ({ city, country, units }) => {
    const signal = AbortSignal.timeout(timeout)
    try {
      const { results } = await read(
        fetcher,
        'https://geocoding-api.open-meteo.com/v1/search',
        { name: city, count: 1, ...(country && { countryCode: country }) },
        places,
        signal,
      )
      const place = results?.[0]
      if (!place) throw new HttpError(404, 'City not found')
      const metric = units === 'metric'
      const { current } = await read(
        fetcher,
        'https://api.open-meteo.com/v1/forecast',
        {
          latitude: place.latitude,
          longitude: place.longitude,
          current: 'temperature_2m,relative_humidity_2m,wind_speed_10m,weather_code',
          timezone: 'UTC',
          temperature_unit: metric ? 'celsius' : 'fahrenheit',
          wind_speed_unit: metric ? 'kmh' : 'mph',
        },
        conditions,
        signal,
      )
      return {
        location: place,
        timeUtc: current.time,
        temperature: current.temperature_2m,
        temperatureUnit: metric ? 'C' : 'F',
        humidityPercent: current.relative_humidity_2m,
        windSpeed: current.wind_speed_10m,
        windUnit: metric ? 'km/h' : 'mph',
        weatherCode: current.weather_code,
        source: 'https://open-meteo.com/',
      }
    } catch (err) {
      if (err instanceof HttpError) throw err
      if (signal.aborted) throw new HttpError(504, 'Weather provider timed out')
      throw new HttpError(502, 'Invalid or unavailable weather provider response')
    }
  }
}
