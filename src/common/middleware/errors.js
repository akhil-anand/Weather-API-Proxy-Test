import { HttpError } from '../errors/http-error.js'
export function errors(err, req, res, next) {
  if (res.headersSent) return next(err)
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message })
  req.log.error({ type: err.name }, 'Unexpected request failure')
  res.status(500).json({ error: 'Internal server error' })
}
