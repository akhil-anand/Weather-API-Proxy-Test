// Entries move to the end on access. Reads never extend the freshness interval.
export function createCache({ CACHE_TTL_SECONDS, CACHE_MAX_ENTRIES }, now = Date.now) {
  const entries = new Map()
  return {
    get(key) {
      const entry = entries.get(key)
      if (!entry) return
      entries.delete(key)
      if (entry.until <= now()) return
      entries.set(key, entry)
      return entry.value
    },
    set(key, value) {
      if (entries.size >= CACHE_MAX_ENTRIES) entries.delete(entries.keys().next().value)
      entries.set(key, { value, until: now() + CACHE_TTL_SECONDS * 1000 })
    },
  }
}
