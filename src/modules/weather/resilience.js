import { setTimeout as delay } from 'node:timers/promises'
import { HttpError } from '../../common/errors/http-error.js'

// A separate breaker per upstream host. A stale success cannot close a newer circuit.
export function resilientFetch(fetcher, now = Date.now, sleep = delay) {
  const circuits = new Map()
  return async (url, options) => {
    const key = url.origin
    if (!circuits.has(key)) circuits.set(key, { failures: 0 })
    const state = circuits.get(key)
    if (state.until > now() || state.probing)
      throw new HttpError(503, 'Weather provider unavailable')
    if ((state.active ?? 0) >= 32) throw new HttpError(503, 'Weather provider busy')
    state.active = (state.active ?? 0) + 1
    const probe = Boolean(state.until)
    if (probe) state.probing = true
    const fail = () => {
      if (++state.failures >= 3 && circuits.get(key) === state)
        circuits.set(key, { failures: 3, until: now() + 15000 })
    }
    try {
      for (let attempt = 0; ; attempt++) {
        let response
        try {
          response = await fetcher(url, options)
        } catch (error) {
          if (probe || attempt === 2 || options.signal.aborted) throw error
        }
        if (response && response.status < 500) {
          if (circuits.get(key) === state) {
            state.failures = 0
            state.until = 0
          }
          return response
        }
        if (response && (probe || attempt === 2)) {
          fail()
          return response
        }
        await response?.body?.cancel()
        await sleep(50 * 2 ** attempt, undefined, { signal: options.signal })
      }
    } catch (error) {
      fail()
      throw error
    } finally {
      state.active--
      state.probing = false
    }
  }
}
