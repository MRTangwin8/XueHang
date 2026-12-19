import type { FastifyInstance } from 'fastify'
import { RULES } from '../../dict'
import { forbidden } from '../../lib/errors'
import { registerTerms } from './terms'
import { registerCatalog } from './catalog'
import { registerSections } from './sections'
import { registerGeneration } from './generate'
import { registerTimetable } from './timetable'
import { registerRegistration } from './registration-routes'

export default async function (app: FastifyInstance) {
  app.addHook('preHandler', async () => {
    if (!RULES.academicEnabled) throw forbidden('学期制教务未开启')
  })
  registerTerms(app)
  registerCatalog(app)
  registerSections(app)
  registerGeneration(app)
  registerTimetable(app)
  registerRegistration(app)
}
