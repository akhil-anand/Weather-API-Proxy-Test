import pino from 'pino'
import { readEnvironment } from './config/environment.js'
import { createApp } from './app.js'
const env = readEnvironment()
const log = pino({ level: env.LOG_LEVEL })
const server = createApp(env).listen(env.PORT, env.HOST, (err) => {
  if (err) throw err
  log.info({ port: env.PORT, host: env.HOST }, 'Weather API ready')
})
function shutdown() {
  log.info('Closing HTTP server')
  server.close()
  setTimeout(() => server.closeAllConnections(), 35000).unref()
}
process.once('SIGINT', shutdown)
process.once('SIGTERM', shutdown)
