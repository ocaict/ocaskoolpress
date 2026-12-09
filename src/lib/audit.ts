import type { Database } from '@/db'
import { auditLogs } from '@/db/schema'

/**
 * Either the pool or a transaction inside it — an audit row should land with
 * the change it describes, so callers pass their transaction handle.
 */
type Executor = Pick<Database, 'insert'>

export type AuditEntry = {
  schoolId: string
  actorId?: string | null
  /** Dotted verb, e.g. `invoice.generate`, `invoice.adjust`, `payment.record`. */
  action: string
  entity?: string
  entityId?: string
  meta?: Record<string, unknown>
  ipAddress?: string | null
}

/** Write one audit row. Never throws into the caller's money path. */
export async function writeAuditLog(executor: Executor, entry: AuditEntry): Promise<void> {
  try {
    await executor.insert(auditLogs).values({
      schoolId: entry.schoolId,
      actorId: entry.actorId ?? null,
      action: entry.action,
      entity: entry.entity ?? null,
      entityId: entry.entityId ?? null,
      meta: entry.meta ?? null,
      ipAddress: entry.ipAddress ?? null,
    })
  } catch (error) {
    console.error('audit log write failed', entry.action, error)
  }
}
