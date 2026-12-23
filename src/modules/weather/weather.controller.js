import { z } from 'zod'
import { HttpError } from '../../common/errors/http-error.js'
const query = z.strictObject({
  city: z
    .string()
    .trim()
    .min(2)
    .max(100)
    .regex(/^[\p{L}\p{M}\p{N} .,'’-]+$/u)
    .regex(/\p{L}/u)
    .transform((v) => v.normalize().replace(/ +/g, ' ')),
  country: z
    .string()
    .regex(/^[a-z]{2}$/i)
    .toUpperCase()
    .optional(),
  units: z.enum(['metric', 'imperial']).default('metric'),
})
export function weatherController(service) {
  return async (req, res) => {
    const parsed = query.safeParse(req.query)
    if (!parsed.success)
      throw new HttpError(
        400,
        'Provide a city (2-100 characters), optional two-letter country and metric or imperial units',
      )
    const { data, status } = await service(parsed.data)
    res.set('X-Cache', status).json(data)
  }
}
