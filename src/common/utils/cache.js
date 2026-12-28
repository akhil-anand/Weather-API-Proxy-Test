// Entries move to the end on access. Reads never extend the freshness interval.
export function createCache(
  { CACHE_TTL_SECONDS, CACHE_MAX_ENTRIES, CACHE_STALE_SECONDS = 0 },
  now = Date.now,
) {
  const entries = new Map()
  return {
    get(key) {
      const entry = entries.get(key)
      if (!entry) return
      entries.delete(key)
      if (entry.until + CACHE_STALE_SECONDS * 1000 <= now()) return
      entries.set(key, entry)
      if (entry.until > now()) return entry.value
    },
    stale(key) {
      const entry = entries.get(key)
      if (entry && entry.until <= now() && now() < entry.until + CACHE_STALE_SECONDS * 1000)
        return entry.value
    },
    set(key, value) {
      entries.delete(key)
      if (entries.size >= CACHE_MAX_ENTRIES) entries.delete(entries.keys().next().value)
      entries.set(key, { value, until: now() + CACHE_TTL_SECONDS * 1000 })
    },
  }
}
