import swaggerJsdoc from 'swagger-jsdoc'
import { fileURLToPath } from 'node:url'
export const spec = swaggerJsdoc({
  failOnErrors: true,
  definition: {
    openapi: '3.0.3',
    info: {
      title: 'Weather API Proxy',
      version: '1.0.0',
      description:
        'Current conditions from [Open-Meteo](https://open-meteo.com/). City search uses the first matching location.',
    },
  },
  apis: [fileURLToPath(import.meta.url).replaceAll('\\', '/')],
})
/**
 * @openapi
 * /health:
 *   get:
 *     summary: Check proxy liveness
 *     responses:
 *       200:
 *         description: Proxy is running
 * /weather:
 *   get:
 *     summary: Get current conditions for a city
 *     parameters:
 *       - in: query
 *         name: city
 *         required: true
 *         schema: {type: string, minLength: 2, maxLength: 100}
 *         example: Hyderabad
 *       - in: query
 *         name: country
 *         schema: {type: string, pattern: '^[A-Za-z]{2}$'}
 *         example: IN
 *       - in: query
 *         name: units
 *         schema: {type: string, enum: [metric, imperial], default: metric}
 *     responses:
 *       200:
 *         description: Current weather
 *         headers:
 *           X-Cache:
 *             schema: {type: string, enum: [HIT, MISS, SHARED, STALE]}
 *         content:
 *           application/json:
 *             example:
 *               location: {name: Hyderabad, country: India, latitude: 17.38, longitude: 78.46}
 *               timeUtc: '2026-01-01T10:00'
 *               temperature: 25
 *               temperatureUnit: C
 *               humidityPercent: 60
 *               windSpeed: 12
 *               windUnit: km/h
 *               weatherCode: 0
 *               source: https://open-meteo.com/
 *       400: {description: Invalid query}
 *       404: {description: No matching location}
 *       429: {description: Too many requests}
 *       502: {description: Upstream error}
 *       503: {description: Capacity or provider quota reached}
 *       504: {description: Upstream timeout}
 */
