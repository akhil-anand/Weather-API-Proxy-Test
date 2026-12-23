import { HttpError } from '../../common/errors/http-error.js'
export function weatherService(load, cache) {
  const pending = new Map()
  return async (input) => {
    const key = JSON.stringify([input.city.toLowerCase(), input.country, input.units])
    const cached = cache.get(key)
    if (cached) return { data: cached, status: 'HIT' }
    if (pending.has(key)) return { data: await pending.get(key), status: 'SHARED' }
    if (pending.size >= 50) throw new HttpError(503, 'Weather service busy')
    const result = load(input)
    pending.set(key, result)
    try {
      const data = await result
      cache.set(key, data)
      return { data, status: 'MISS' }
    } finally {
      pending.delete(key)
    }
  }
}
