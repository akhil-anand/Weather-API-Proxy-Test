import test from 'node:test'
import assert from 'node:assert/strict'
import request from 'supertest'
import { createApp } from '../src/app.js'
import { readEnvironment } from '../src/config/environment.js'
import { weatherService } from '../src/modules/weather/weather.service.js'
import { createCache } from '../src/common/utils/cache.js'
import { errors } from '../src/common/middleware/errors.js'

const place = { name: 'Hyderabad', country: 'India', latitude: 17.38, longitude: 78.46 }
const forecast = {
  current: {
    time: '2026-01-01T10:00',
    temperature_2m: 25,
    relative_humidity_2m: 70,
    wind_speed_10m: 9,
    weather_code: 2,
  },
}
const path = '/weather?city=Hyderabad'
function api(fetcher, env = {}, now) {
  return request(createApp(readEnvironment({ LOG_LEVEL: 'silent', ...env }), { fetcher, now }))
}
test('environment validation', () => {
  assert.equal(readEnvironment({}).PORT, 3000)
  for (const config of [
    { PORT: '0' },
    { CACHE_MAX_ENTRIES: -1 },
    { UPSTREAM_TIMEOUT_MS: 'bad' },
    { CORS_ORIGIN: '*' },
    { CACHE_TTL_SECONDS: 0 },
  ])
    assert.throws(() => readEnvironment(config))
})
test('health, headers, documentation and missing routes', async () => {
  const origin = 'https://example.com'
  const client = api(undefined, { CORS_ORIGIN: origin })
  await client
    .get('/health')
    .set('Origin', origin)
    .expect('Access-Control-Allow-Origin', origin)
    .expect('X-Content-Type-Options', 'nosniff')
    .expect(200, { status: 'ok' })
  await client.get('/docs/').expect(200)
  const { body } = await client.get('/openapi.json').expect(200)
  assert.equal(body.paths['/weather'].get.parameters.length, 3)
  await client.get('/unknown').expect(404)
})
test('invalid queries never reach the provider and share the IP limit', async () => {
  const client = api(async () => assert.fail(), { RATE_LIMIT: 6 })
  for (const q of [
    '',
    'city=x',
    'city=Roma&country=987',
    'city=Rome&units=bad',
    'city=Rome&city=Bari',
    'city=Paris&extra=1',
  ])
    await client.get('/weather?' + q).expect(400)
  await client.get(path).expect(429)
  await client.get('/health').expect(200)
})
test('cache normalizes city, separates country and units, expires and evicts', async () => {
  let time = 0
  const calls = []
  const client = api(
    async (url) => {
      calls.push(url)
      return Response.json(url.pathname.endsWith('search') ? { results: [place] } : forecast)
    },
    { CACHE_TTL_SECONDS: 1, CACHE_MAX_ENTRIES: 2 },
    () => time,
  )
  const first = await client.get(path).expect(200).expect('X-Cache', 'MISS')
  assert.equal(first.body.temperature, 25)
  assert.equal(first.body.temperatureUnit, 'C')
  assert.equal(calls[0].hostname, 'geocoding-api.open-meteo.com')
  assert.equal(calls[1].searchParams.get('latitude'), '17.38')
  await client.get('/weather?city=%20hyderabad%20').expect('X-Cache', 'HIT')
  assert.equal(calls.length, 2)
  await client.get(path + '&country=in').expect('X-Cache', 'MISS')
  assert.equal(calls[2].searchParams.get('countryCode'), 'IN')
  const us = await client.get(path + '&units=imperial').expect('X-Cache', 'MISS')
  assert.equal(us.body.windUnit, 'mph')
  assert.equal(calls[5].searchParams.get('temperature_unit'), 'fahrenheit')
  await client.get(path).expect('X-Cache', 'MISS')
  time = 1000
  await client.get(path).expect('X-Cache', 'MISS')
})
test('concurrent misses share one result and distinct requests are bounded', async () => {
  const deferred = Promise.withResolvers()
  const service = weatherService(() => deferred.promise, createCache(readEnvironment({})))
  const pending = Array.from({ length: 50 }, (_, i) => service({ city: 'city' + i }))
  const shared = service({ city: 'City0' })
  await assert.rejects(service({ city: 'overflow' }), { status: 503 })
  deferred.resolve(forecast)
  await Promise.all(pending)
  assert.deepEqual(await shared, { status: 'SHARED', data: forecast })
})
test('provider errors and missing cities are never cached', async () => {
  const replies = [
    Response.json({ generationtime_ms: 1 }),
    new Response('', { status: 429 }),
    new Response('', { status: 500 }),
    new Response('invalid'),
    Response.json({ results: [place] }),
    Response.json({ current: {} }),
  ]
  const client = api(async () => {
    if (replies.length) return replies.shift()
    throw Error('private error')
  })
  for (const code of [404, 503, 502, 502, 502]) {
    const response = await client.get(path).expect(code)
    assert.ok(!response.text.includes('private error'))
  }
})
test('timeout is reported as 504', async () => {
  const client = api(
    (url, { signal }) =>
      new Promise((resolve, reject) =>
        signal.addEventListener('abort', () => reject(signal.reason)),
      ),
    { UPSTREAM_TIMEOUT_MS: 10 },
  )
  await client.get(path).expect(504)
})
test('unexpected errors are sanitized or delegated after headers', () => {
  const err = Error('secret')
  errors(err, {}, { headersSent: true }, (next) => assert.equal(next, err))
  errors(
    err,
    { log: { error() {} } },
    {
      status(code) {
        assert.equal(code, 500)
        return this
      },
      json(body) {
        assert.equal(body.error, 'Internal server error')
      },
    },
  )
})

test('backoff, isolation and a single half-open probe', async () => {
  const { resilientFetch } = await import('../src/modules/weather/resilience.js')
  let now = 0,
    calls = 0,
    release
  const waits = []
  const load = resilientFetch(
    async (url) => {
      calls++
      if (url.hostname === 'other.test') return new Response()
      if (now)
        return new Promise((resolve) => {
          release = resolve
        })
      return new Response('', { status: 502 })
    },
    () => now,
    async (ms) => waits.push(ms),
  )
  const run = (host = 'example.test') =>
    load(new URL('https://' + host), { signal: new AbortController().signal })
  for (let i = 0; i < 3; i++) assert.equal((await run()).status, 502)
  assert.deepEqual(waits, [50, 100, 50, 100, 50, 100])
  await assert.rejects(run(), { status: 503 })
  assert.equal(calls, 9)
  assert.ok((await run('other.test')).ok)
  now = 15001
  const probe = run()
  await assert.rejects(run(), { status: 503 })
  release(new Response())
  assert.ok((await probe).ok)
})

test('one saturated host leaves capacity for another provider', async () => {
  const { resilientFetch } = await import('../src/modules/weather/resilience.js')
  let release
  const blocked = new Promise((resolve) => {
    release = resolve
  })
  const load = resilientFetch((url) => (url.hostname === 'slow.test' ? blocked : new Response()))
  const slow = () => load(new URL('https://slow.test'), {})
  const requests = Array.from({ length: 32 }, slow)
  await assert.rejects(slow(), { status: 503 })
  assert.ok((await load(new URL('https://other.test'), {})).ok)
  release(new Response())
  await Promise.all(requests)
})

test('stale reads share one background refresh and expire on failure', async () => {
  let now = 0,
    calls = 0
  const refresh = Promise.withResolvers()
  const cache = createCache(
    { CACHE_TTL_SECONDS: 1, CACHE_STALE_SECONDS: 2, CACHE_MAX_ENTRIES: 2 },
    () => now,
  )
  const service = weatherService(() => (++calls === 1 ? forecast : refresh.promise), cache)
  const input = { city: 'Rome' }
  await service(input)
  now = 1000
  assert.equal((await service(input)).status, 'STALE')
  assert.equal((await service(input)).status, 'STALE')
  assert.equal(calls, 2)
  refresh.reject(Error('offline'))
  await new Promise((resolve) => setImmediate(resolve))
  now = 3000
  await assert.rejects(service(input), /offline/)
})

test('a completed background refresh replaces the stale forecast', async () => {
  let now = 0,
    temperature = 10
  const cache = createCache(
    { CACHE_TTL_SECONDS: 1, CACHE_STALE_SECONDS: 2, CACHE_MAX_ENTRIES: 2 },
    () => now,
  )
  const service = weatherService(async () => ({ temperature }), cache)
  const input = { city: 'Rome' }
  await service(input)
  now = 1500
  temperature = 20
  assert.deepEqual(await service(input), { status: 'STALE', data: { temperature: 10 } })
  await new Promise((resolve) => setImmediate(resolve))
  assert.deepEqual(await service(input), { status: 'HIT', data: { temperature: 20 } })
})
