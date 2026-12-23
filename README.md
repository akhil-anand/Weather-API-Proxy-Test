# Weather API Proxy

Get current weather by city through a Node.js 24 Express API. The proxy resolves the city, requests conditions for its coordinates, and caches successful responses in memory. Read the [request flow](BACKEND_FLOW.md) for details.

## Run locally

From the repository root with Node.js 24 or newer and npm installed, run these Bash commands.

```bash
npm ci
npm start
```

Open [Swagger UI](http://127.0.0.1:3000/docs/) or run the same request twice in a second terminal. Look for `X-Cache: MISS` on the first request and `X-Cache: HIT` on the second.

```bash
curl -i 'http://127.0.0.1:3000/weather?city=Hyderabad&country=IN'
curl -i 'http://127.0.0.1:3000/weather?city=Hyderabad&country=IN'
curl -i 'http://127.0.0.1:3000/weather?city=New%20York&country=US&units=imperial'
```

For automatic restarts use `npm run dev`. Use `npm run dev | npx pino-pretty` for readable logs. To run in Docker instead, stop the local server and use

```bash
docker compose up --build --wait
curl -fsS http://127.0.0.1:3000/health
docker compose down
```

## API

| GET path      | Result                                                        |
| ------------- | ------------------------------------------------------------- |
| /weather      | Current conditions. Requires city, accepts country and units. |
| /health       | Local liveness check. Makes no external requests.             |
| /docs/        | Interactive Swagger UI                                        |
| /openapi.json | OpenAPI specification                                         |

Use a city name of 2–100 characters, an optional two-letter country code and either `metric` (default) or `imperial` units. The first matching location wins. Check the returned location when a city name is ambiguous. The time is in UTC. Weather codes follow [Open-Meteo's interpretation table](https://open-meteo.com/en/docs).

Example response

```json
{
  "location": {
    "name": "Hyderabad",
    "country": "India",
    "latitude": 17.38405,
    "longitude": 78.45636
  },
  "timeUtc": "2026-12-23T09:30",
  "temperature": 28.5,
  "temperatureUnit": "C",
  "humidityPercent": 32,
  "windSpeed": 6.9,
  "windUnit": "km/h",
  "weatherCode": 1,
  "source": "https://open-meteo.com/"
}
```

Errors use a JSON object such as `{"error":"City not found"}`.

| Status | Meaning                                                      |
| ------ | ------------------------------------------------------------ |
| 400    | Invalid, duplicate or unexpected query parameter             |
| 404    | No matching city or route                                    |
| 429    | Local request limit reached                                  |
| 500    | Unexpected application error                                 |
| 502    | Upstream network, HTTP or response validation failure        |
| 503    | Provider quota reached or too many distinct pending requests |
| 504    | Combined upstream deadline expired                           |

## Configuration and deployment

Defaults work without an environment file. To override them, copy `.env.example` to `.env` and edit it locally. Never commit credentials.

| Setting             | Default   | Use                                                                                                |
| ------------------- | --------- | -------------------------------------------------------------------------------------------------- |
| HOST                | 127.0.0.1 | Local bind address. The container listens on all interfaces internally.                            |
| PORT                | 3000      | Local port or Compose host port                                                                    |
| CACHE_TTL_SECONDS   | 600       | Freshness from successful retrieval                                                                |
| CACHE_MAX_ENTRIES   | 500       | Maximum responses retained per process                                                             |
| UPSTREAM_TIMEOUT_MS | 5000      | Deadline for both upstream requests together                                                       |
| RATE_LIMIT          | 60        | Weather requests per IP per minute, including cache hits                                           |
| CORS_ORIGIN         | unset     | One exact HTTP(S) browser origin, without trailing slash. Cross-origin access disabled by default. |
| LOG_LEVEL           | info      | silent, error, warn, info or debug                                                                 |

Weather data comes from [Open-Meteo](https://open-meteo.com/) and location data from [GeoNames via Open-Meteo](https://open-meteo.com/en/docs/geocoding-api). The configured public endpoints require no key and are for non-commercial use. Review [provider terms and quotas](https://open-meteo.com/en/pricing) before deployment. Each successful cache miss uses two upstream calls.

This is a public read-only proxy with no accounts or persistent data. Each process has its own cache and rate limit. For public deployment, use TLS, enforce upstream quotas at the gateway, configure trusted reverse proxy addresses for correct IP limits, and use shared limits across replicas. Restarting clears the cache. SIGINT and SIGTERM stop new connections and allow pending requests to drain.

## Development and automation

```bash
npm run lint
npm run format:check
npm test
npm run coverage
npm run audit:deps
```

Run `npm run lint:fix` or `npm run format` for fixes and `npm run test:watch` for continuous tests. Tests use simulated provider responses. Node checks loaded files under src against 90% line, branch and function thresholds and writes coverage.info. The standalone server is exercised separately.

Husky installs during npm ci. Pre-commit runs lint-staged and pre-push checks coverage. CI disables hooks, runs checks on pushes and pull requests to main, uploads LCOV, and builds and health-checks Docker. Only pushes to main publish the tested image to GHCR with commit and latest tags.

## Package setup

The lockfile is authoritative for this repository. The following Bash commands show how to reproduce the package choices with the supplied package.json. The scoped glob override addresses npm advisories in swagger-jsdoc's dependency tree. Recheck it when upgrading Swagger.

```bash
npm pkg set overrides.swagger-jsdoc.glob=^15.0.10
npm install express@5 cors helmet express-rate-limit zod swagger-ui-express swagger-jsdoc pino pino-http
npm install -D eslint@10 @eslint/js@10 globals prettier eslint-config-prettier husky@9 lint-staged supertest pino-pretty
npm run prepare
```

| Packages                          | Purpose                                                     |
| --------------------------------- | ----------------------------------------------------------- |
| express, cors                     | HTTP routing and browser origin controls                    |
| helmet, express-rate-limit        | Security headers and per-IP request limits                  |
| zod                               | Configuration, query and external response validation       |
| swagger-jsdoc, swagger-ui-express | Build OpenAPI from annotations and serve interactive docs   |
| pino, pino-http, pino-pretty      | Structured logs, request logging and local formatting       |
| eslint, @eslint/js, globals       | JavaScript linting, recommended rules and Node global names |
| prettier, eslint-config-prettier  | Formatting and disabling competing lint rules               |
| husky, lint-staged                | Install Git hooks and run checks against staged files       |
| supertest                         | Exercise the Express app with HTTP requests                 |

Node provides fetch, abort signals, crypto request IDs, environment loading, the test runner, assertions, watch mode and coverage.
