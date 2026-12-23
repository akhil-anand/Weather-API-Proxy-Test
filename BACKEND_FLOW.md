# Weather proxy request flow

[server.js](src/server.js) validates settings, starts the HTTP listener and handles shutdown. [app.js](src/app.js) connects middleware, routes and the weather module. Health checks and Swagger requests never contact the provider.

```mermaid
flowchart TD
  A[GET /weather] --> B[Log request and apply security headers and CORS]
  B --> C{IP rate limit exceeded?}
  C -->|Yes| D[429]
  C -->|No| E{Valid query?}
  E -->|No| F[400]
  E -->|Yes| G{Fresh cache entry?}
  G -->|Yes| H[200 HIT]
  G -->|No| I{Same lookup in progress?}
  I -->|Yes| J[Wait for shared result]
  J -->|Success| K[200 SHARED]
  I -->|No| L{50 distinct lookups active?}
  L -->|Yes| M[503 Busy]
  L -->|No| N[Geocode city and optional country]
  N -->|No match| O[404]
  N -->|Match| P[Fetch conditions for coordinates]
  P --> Q[Validate and normalize response]
  Q --> R[Cache successful result]
  R --> S[200 MISS]
  N -->|Failure| T[Central error handler]
  P -->|Failure| T
  Q -->|Invalid| T
  J -->|Failure| T
  T --> U[502, 503 or 504]
```

## Trace a request

1. The [controller](src/modules/weather/weather.controller.js) checks city, country and units. Unknown keys are rejected.
2. The [service](src/modules/weather/weather.service.js) builds a key from the normalized city, country and units. Equivalent requests reuse one promise until it resolves or fails.
3. The [repository](src/modules/weather/weather.repository.js) calls the fixed Open-Meteo geocoding and forecast endpoints. A single abort signal covers both. Client input can only change query values.
4. The [cache](src/common/utils/cache.js) moves a hit to the most recently used position without extending its expiry. At capacity, it evicts the least recently used entry. Only successful responses are cached.
5. The service removes the pending lookup even after failure. The [error middleware](src/common/middleware/errors.js) returns a safe message. A later request can retry.

```mermaid
sequenceDiagram
  participant A as Client A
  participant B as Client B
  participant S as Weather service
  participant P as Open-Meteo
  A->>S: Hyderabad, IN, metric
  S->>P: Search location
  B->>S: Same city, country and units
  P-->>S: Coordinates
  S->>P: Current conditions
  P-->>S: Weather data
  S->>S: Store response for 600 seconds by default
  S-->>A: MISS
  S-->>B: SHARED
  A->>S: Repeat before expiry
  S-->>A: HIT
```
