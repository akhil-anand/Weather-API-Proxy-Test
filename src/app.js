import { resilientFetch } from './modules/weather/resilience.js'
import express from 'express'
import cors from 'cors'
import helmet from 'helmet'
import { rateLimit } from 'express-rate-limit'
import swagger from 'swagger-ui-express'
import pinoHttp from 'pino-http'
import { randomUUID } from 'node:crypto'
import { createCache } from './common/utils/cache.js'
import { errors } from './common/middleware/errors.js'
import { weatherController } from './modules/weather/weather.controller.js'
import { weatherService } from './modules/weather/weather.service.js'
import { weatherRepository } from './modules/weather/weather.repository.js'
import { spec } from './docs/swagger.js'
export function createApp(env, { fetcher = fetch, now = Date.now } = {}) {
  const app = express()
  app.disable('x-powered-by')
  app.disable('etag')
  app.use(
    pinoHttp({
      level: env.LOG_LEVEL,
      genReqId: () => randomUUID(),
      serializers: {
        req: (r) => ({ id: r.id, method: r.method }),
        res: (r) => ({ status: r.statusCode }),
      },
    }),
  )
  app.use(helmet({ contentSecurityPolicy: { directives: { upgradeInsecureRequests: null } } }))
  app.use(cors({ origin: env.CORS_ORIGIN ?? false, exposedHeaders: ['X-Cache'] }))
  app.get('/health', (req, res) => res.json({ status: 'ok' }))
  app.get('/openapi.json', (req, res) => res.json(spec))
  app.use('/docs', swagger.serve, swagger.setup(spec))
  const limiter = rateLimit({
    windowMs: 60000,
    limit: env.RATE_LIMIT,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'Too many requests' },
  })
  const load = weatherRepository(resilientFetch(fetcher, now), env.UPSTREAM_TIMEOUT_MS)
  app.get('/weather', limiter, weatherController(weatherService(load, createCache(env, now))))
  app.use((req, res) => res.status(404).json({ error: 'Route not found' }))
  app.use(errors)
  return app
}
