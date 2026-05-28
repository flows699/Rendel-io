import { z } from 'zod'

export const RoleSchema = z.enum(['admin', 'bartender', 'waiter'])
export type Role = z.infer<typeof RoleSchema>
