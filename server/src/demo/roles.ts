import { z } from 'zod'

export const roleBody = z.object({ role: z.enum(['admin', 'office', 'sales', 'teacher', 'affairs', 'student']) })
export type Role = z.infer<typeof roleBody>['role']
