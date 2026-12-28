import { HttpError } from '../../common/errors/http-error.js'
export function weatherService(load, cache) {
  const pending = new Map()
  return async (input) => {
    const key = JSON.stringify([input.city.toLowerCase(), input.country, input.units])
    const cached = cache.get(key)
    if (cached) return { data: cached, status: 'HIT' }
    const stale = cache.stale(key)
    if (pending.has(key))
      return stale
        ? { data: stale, status: 'STALE' }
        : { data: await pending.get(key), status: 'SHARED' }
    if (pending.size >= 50) {
      if (stale) return { data: stale, status: 'STALE' }
      throw new HttpError(503, 'Weather service busy')
    }
    const result = Promise.resolve()
      .then(() => load(input))
      .then((data) => {
        cache.set(key, data)
        return data
      })
      .finally(() => pending.delete(key))
    pending.set(key, result)
    if (stale) {
      result.catch(() => {}) // Keep the original expiry on refresh failure.
      return { data: stale, status: 'STALE' }
    }
    return { data: await result, status: 'MISS' }
  }
}
