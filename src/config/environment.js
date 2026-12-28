import { z } from 'zod'
const positive = (max) => z.coerce.number().int().positive().max(max)
const settings = z.object({
  HOST: z.string().trim().min(1).default('127.0.0.1'),
  PORT: positive(65535).default(3000),
  CACHE_TTL_SECONDS: positive(86400).default(600),
  CACHE_STALE_SECONDS: z.coerce.number().int().min(0).max(3600).default(0),
  CACHE_MAX_ENTRIES: positive(100000).default(500),
  UPSTREAM_TIMEOUT_MS: positive(30000).default(5000),
  RATE_LIMIT: positive(10000).default(60),
  LOG_LEVEL: z.enum(['silent', 'error', 'warn', 'info', 'debug']).default('info'),
  CORS_ORIGIN: z
    .url({ protocol: /^https?$/ })
    .refine((v) => new URL(v).origin === v)
    .optional(),
})
export function readEnvironment(env = process.env) {
  return settings.parse(env)
}
