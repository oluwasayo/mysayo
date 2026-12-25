import { type BlobStore, DuplicatePublishSignal } from './blobs'
import {
  currentHandling,
  currentTransaction,
  type HandlingContext,
  runWithHandling,
  transactional,
} from './db'
import type { MemoryQueue, QueueBody } from './queue'
import { execute, pgTextArray, raw, type SqlClient, sql } from './sql'

export class TerminalError extends Error {}
export class RetryableError extends Error {
  delayMs: number
  constructor(message: string, delayMs = 0) {
    super(message)
    this.delayMs = delayMs
  }
}
export class IdempotencyError extends Error {}
export class LineageError extends Error {}
export class CrashError extends Error {}

export type Envelope = QueueBody

export type PublishableMessage = {
  type: string
  payload: unknown
  scope?: Record<string, unknown>
  idempotencyKey?: string
}

export type PublishOptions = {
  delayUntilCompleted?: string | null
  delayUntilTimestamp?: Date
}

export type HandlerSpec = {
  type: string
  idempotencyKey?: (message: Envelope) => string
  handler: (message: Envelope, api: HandlerApi) => Promise<void>
}

export type HandlerApi = {
  publishMessage: (
    message: PublishableMessage,
    options?: PublishOptions,
  ) => Promise<Envelope>
  idempotent: (key: string, fn: () => Promise<void>) => Promise<void>
}

type MessageRow = {
  id: string
  message_type: string
  payload: unknown
  blob_storage_key: string | null
  scope: Record<string, unknown>
  idempotency_key: string | null
  metadata_root_message_id: string
  metadata_parent_message_id: string | null
  metadata_publish_chain: string[]
  metadata_attempts: number
  metadata_conflict_reschedules: number
  delay_until_timestamp: Date | null
  delay_until_completed: string | null
  dispatch_claim_token: string | null
  dispatched_at: Date | null
  handler_claim_token: string | null
  handler_claim_expires_at: Date | null
  handler_completed_at: Date | null
  subtree_completed_at: Date | null
  failed_at: Date | null
  created_at: Date
}

export type ProcessResult = {
  batchItemFailures: { itemIdentifier: string }[]
}

const LARGE_PAYLOAD_THRESHOLD_BYTES = 900 * 1024
const SQS_MAX_BODY_BYTES = 1024 * 1024
const MAX_ATTEMPTS = 5
const CONFLICT_CAP = 5
const DISPATCH_LEASE_MS = 30_000
const HANDLER_LEASE_MS = 30_000
const IDEMPOTENCY_LEASE_MS = 30_000

const jsonb = (value: unknown) => JSON.stringify(value)

const unwrapError = (error: unknown) => {
  let current = error
  while (
    current &&
    typeof current === 'object' &&
    'cause' in current &&
    current.cause
  ) {
    current = current.cause
  }
  return current
}

export const createOrchestrator = (options: {
  db: SqlClient
  queue: MemoryQueue
  blobs: BlobStore
  handlers: HandlerSpec[]
  skipAfterCommit?: boolean
  skipMark?: boolean
  beforeHandlerCommit?: () => Promise<void>
  beforeComplete?: () => Promise<void>
  crashAfterHandlerCommit?: boolean
}) => {
  const { db, queue, blobs } = options
  const handlers = new Map(options.handlers.map(spec => [spec.type, spec]))
  let adoptChain = Promise.resolve()

  const tx = () => currentTransaction(db)

  const asDate = (value: Date | string | null) =>
    value === null ? null : value instanceof Date ? value : new Date(value)

  const normalizeRow = (row: MessageRow): MessageRow => ({
    ...row,
    created_at: asDate(row.created_at) ?? new Date(),
    delay_until_timestamp: asDate(row.delay_until_timestamp),
    dispatched_at: asDate(row.dispatched_at),
    failed_at: asDate(row.failed_at),
    handler_claim_expires_at: asDate(row.handler_claim_expires_at),
    handler_completed_at: asDate(row.handler_completed_at),
    subtree_completed_at: asDate(row.subtree_completed_at),
  })

  const getRowById = async (id: string, client: SqlClient = tx()) => {
    const rows = await raw<MessageRow>(
      client,
      sql`SELECT * FROM queue_message WHERE id = ${id}::uuid`,
    )
    return rows[0] ? normalizeRow(rows[0]) : null
  }

  const reconstruct = async (row: MessageRow): Promise<Envelope> => {
    let payload = row.payload
    if (row.blob_storage_key) {
      const bytes = await blobs.read(row.blob_storage_key)
      payload = JSON.parse(new TextDecoder().decode(bytes))
    }
    return {
      metadata: {
        attempts: row.metadata_attempts,
        messageId: row.id,
        parentMessageId: row.metadata_parent_message_id ?? undefined,
        publishChain: row.metadata_publish_chain,
        rootMessageId: row.metadata_root_message_id,
        timestamp: row.created_at.toISOString(),
      },
      payload,
      scope: row.scope,
      type: row.message_type,
    }
  }

  const stagePayload = async (payload: unknown) => {
    const encoded = JSON.stringify(payload)
    if (Buffer.byteLength(encoded, 'utf8') <= LARGE_PAYLOAD_THRESHOLD_BYTES) {
      return { blobStorageKey: null as string | null }
    }
    const key = `OUTBOX_QUEUE_PAYLOADS/${crypto.randomUUID()}`
    const url = await blobs.presign(key, { operation: 'WRITE' })
    const put = await blobs.put(
      url,
      new TextEncoder().encode(encoded),
      'application/json',
      '*',
    )
    if (!put.ok) {
      throw new Error('blob PUT failed')
    }
    return { blobStorageKey: key }
  }

  const serializeAdopt = async <T>(fn: () => Promise<T>) => {
    const run = adoptChain.then(fn, fn)
    adoptChain = run.then(
      () => undefined,
      () => undefined,
    )
    return run
  }

  const lineageOk = (
    existing: MessageRow,
    expected: {
      root: boolean
      rootId: string
      parentId: string | null
      delayUntilCompleted: string | null
    },
  ) => {
    if (expected.root) {
      return (
        existing.id === existing.metadata_root_message_id &&
        existing.metadata_parent_message_id === null &&
        existing.delay_until_completed === null
      )
    }
    return (
      existing.metadata_root_message_id === expected.rootId &&
      existing.metadata_parent_message_id === expected.parentId &&
      existing.delay_until_completed === expected.delayUntilCompleted
    )
  }

  const dispatchIfReady = async (messageId: string) => {
    const claimed = await claimReadyUndispatched(messageId)
    if (!claimed) {
      return
    }
    await dispatchClaimed(claimed)
  }

  const claimReadyUndispatched = async (messageId: string) => {
    return db.transaction(async client => {
      const locked = await raw<{ id: string }>(
        client,
        sql`
          SELECT id FROM queue_message
          WHERE id = ${messageId}::uuid
            AND dispatched_at IS NULL
            AND failed_at IS NULL
            AND handler_completed_at IS NULL
            AND (delay_until_timestamp IS NULL OR delay_until_timestamp <= NOW())
            AND (
              delay_until_completed IS NULL
              OR EXISTS (
                SELECT 1 FROM queue_message target
                WHERE target.id = queue_message.delay_until_completed
                  AND target.subtree_completed_at IS NOT NULL
              )
            )
            AND (dispatch_claim_token IS NULL OR dispatch_claim_expires_at < NOW())
          FOR UPDATE SKIP LOCKED
        `,
      )
      if (!locked[0]) {
        return null
      }
      const token = crypto.randomUUID()
      const rows = await raw<MessageRow>(
        client,
        sql`
          UPDATE queue_message
          SET dispatch_claim_token = ${token}::uuid,
              dispatch_claim_expires_at = NOW() + (${DISPATCH_LEASE_MS}::int * INTERVAL '1 millisecond')
          WHERE id = ${messageId}::uuid
          RETURNING *
        `,
      )
      return rows[0] ? normalizeRow(rows[0]) : null
    })
  }

  const dispatchClaimed = async (claimed: MessageRow) => {
    try {
      const envelope = await reconstruct(claimed)
      const body = JSON.stringify(envelope)
      if (Buffer.byteLength(body, 'utf8') > SQS_MAX_BODY_BYTES) {
        throw new Error('SQS body exceeds 1 MiB')
      }
      const delayMs =
        claimed.delay_until_timestamp &&
        claimed.delay_until_timestamp.getTime() > Date.now()
          ? Math.min(
              15 * 60 * 1000,
              claimed.delay_until_timestamp.getTime() - Date.now(),
            )
          : 0
      const longDelay =
        claimed.delay_until_timestamp !== null &&
        claimed.delay_until_timestamp.getTime() - Date.now() > 15 * 60 * 1000
      if (longDelay) {
        return
      }
      queue.send(envelope, delayMs)
      if (!options.skipMark && claimed.dispatch_claim_token) {
        await execute(
          db,
          sql`
            UPDATE queue_message
            SET dispatched_at = NOW(),
                dispatch_claim_token = NULL,
                dispatch_claim_expires_at = NULL
            WHERE id = ${claimed.id}::uuid
              AND dispatch_claim_token = ${claimed.dispatch_claim_token}::uuid
              AND dispatched_at IS NULL
          `,
        )
      }
    } catch {
      // The catch does not rethrow. The brief has already committed.
    }
  }

  const publishMessage = async (
    message: PublishableMessage,
    publishOptions: PublishOptions = {},
  ) => {
    if (publishOptions.delayUntilCompleted === null) {
      throw new Error('delayUntilCompleted cannot wait on a missing row')
    }
    const handling = currentHandling()
    if (
      handling &&
      !handling.hasOutboxRow &&
      publishOptions.delayUntilCompleted === handling.messageId
    ) {
      throw new Error('delayUntilCompleted cannot wait on a no-row ingress id')
    }

    const staged = await stagePayload(message.payload)
    return transactional(db, async () => {
      const client = tx()
      const messageId: string = crypto.randomUUID()
      let parentId: string | null = null
      let rootId = messageId
      const delayUntilCompleted = publishOptions.delayUntilCompleted ?? null
      const publishChain = [
        ...(handling?.publishChain ?? []),
        'orchestrator.ts',
      ]

      if (handling?.hasOutboxRow) {
        parentId = handling.messageId
        rootId = handling.rootMessageId
      }

      if (delayUntilCompleted) {
        const target = await getRowById(delayUntilCompleted, client)
        if (!target) {
          throw new Error('delayUntilCompleted target does not exist')
        }
        if (
          handling?.hasOutboxRow &&
          target.metadata_root_message_id !== rootId
        ) {
          throw new Error(
            'delayUntilCompleted must stay inside the current tree',
          )
        }
        parentId = target.metadata_parent_message_id
        rootId = target.metadata_root_message_id
      }

      const spec = handlers.get(message.type)
      const specKey =
        message.idempotencyKey ??
        spec?.idempotencyKey?.({
          metadata: {
            attempts: 1,
            messageId,
            publishChain,
            rootMessageId: rootId,
            timestamp: new Date().toISOString(),
          },
          payload: message.payload,
          scope: message.scope ?? {},
          type: message.type,
        })
      const scopedKey = specKey
        ? handling
          ? `${handling.hasOutboxRow ? handling.rootMessageId : handling.ingressMessageId}:${specKey}`
          : specKey
        : null

      const insertRow = async () => {
        const inserted = await raw<{ id: string }>(
          client,
          sql`
            INSERT INTO queue_message (
              id, message_type, payload, blob_storage_key, scope, idempotency_key,
              metadata_root_message_id, metadata_parent_message_id, metadata_publish_chain,
              delay_until_timestamp, delay_until_completed
            ) VALUES (
              ${messageId}::uuid,
              ${message.type},
              ${staged.blobStorageKey ? null : jsonb(message.payload)}::jsonb,
              ${staged.blobStorageKey},
              ${jsonb(message.scope ?? {})}::jsonb,
              ${scopedKey},
              ${rootId}::uuid,
              ${parentId}::uuid,
              ${pgTextArray(publishChain)}::text[],
              ${publishOptions.delayUntilTimestamp?.toISOString() ?? null}::timestamptz,
              ${delayUntilCompleted}::uuid
            )
            ON CONFLICT (message_type, idempotency_key) WHERE idempotency_key IS NOT NULL
            DO NOTHING
            RETURNING id
          `,
        )
        return inserted[0]?.id ?? null
      }

      let persistedId: string | null = null
      if (staged.blobStorageKey) {
        try {
          await serializeAdopt(() =>
            blobs.adopt(
              staged.blobStorageKey as string,
              async () => {
                const id = await insertRow()
                if (!id) {
                  throw new DuplicatePublishSignal()
                }
                persistedId = id
              },
              client,
            ),
          )
        } catch (error) {
          if (!(unwrapError(error) instanceof DuplicatePublishSignal)) {
            throw error
          }
        }
      } else {
        persistedId = await insertRow()
      }

      if (!persistedId) {
        if (!scopedKey) {
          throw new Error('insert failed')
        }
        const existingRows = await raw<MessageRow>(
          client,
          sql`
            SELECT * FROM queue_message
            WHERE message_type = ${message.type}
              AND idempotency_key = ${scopedKey}
          `,
        )
        const existing = existingRows[0] ? normalizeRow(existingRows[0]) : null
        if (!existing) {
          throw new Error('conflict row missing')
        }
        const rootPublish = !handling?.hasOutboxRow
        if (
          !lineageOk(existing, {
            delayUntilCompleted,
            parentId,
            root: rootPublish,
            rootId,
          })
        ) {
          throw new LineageError('duplicate publish lineage mismatch')
        }
        persistedId = existing.id
      }

      const persisted = await getRowById(persistedId, client)
      if (!persisted) {
        throw new Error('persisted row missing')
      }
      if (!options.skipAfterCommit) {
        client.afterCommit(() => dispatchIfReady(persisted.id))
      }
      return reconstruct(persisted)
    })
  }

  const fenceAmbientHandler = async (client: SqlClient) => {
    const handling = currentHandling()
    if (!handling?.hasOutboxRow || !handling.claimToken) {
      return
    }
    const rows = await raw<{ id: string }>(
      client,
      sql`
        SELECT id FROM queue_message
        WHERE id = ${handling.messageId}::uuid
          AND handler_claim_token = ${handling.claimToken}::uuid
          AND handler_completed_at IS NULL
          AND failed_at IS NULL
        FOR NO KEY UPDATE
      `,
    )
    if (!rows[0]) {
      throw new Error('lost handler lease during fan-out')
    }
  }

  const releaseWaiters = async (client: SqlClient, completedId: string) => {
    const waiters = await raw<{ id: string }>(
      client,
      sql`
        SELECT id FROM queue_message
        WHERE delay_until_completed = ${completedId}::uuid
          AND dispatched_at IS NULL
          AND failed_at IS NULL
          AND handler_completed_at IS NULL
      `,
    )
    for (const waiter of waiters) {
      client.afterCommit(() => dispatchIfReady(waiter.id))
    }
  }

  const bubble = async (client: SqlClient, startParentId: string | null) => {
    let parentId = startParentId
    while (parentId) {
      const locked = await raw<MessageRow>(
        client,
        sql`
          SELECT * FROM queue_message
          WHERE id = ${parentId}::uuid
          FOR NO KEY UPDATE
        `,
      )
      const parent = locked[0] ? normalizeRow(locked[0]) : null
      if (!parent || parent.handler_completed_at === null) {
        return
      }
      const incomplete = await raw<{ one: number }>(
        client,
        sql`
          SELECT 1 AS one FROM queue_message
          WHERE metadata_parent_message_id = ${parentId}::uuid
            AND subtree_completed_at IS NULL
          LIMIT 1
        `,
      )
      if (incomplete[0] || parent.subtree_completed_at) {
        return
      }
      await execute(
        client,
        sql`
          UPDATE queue_message
          SET subtree_completed_at = NOW()
          WHERE id = ${parentId}::uuid
            AND subtree_completed_at IS NULL
        `,
      )
      await releaseWaiters(client, parentId)
      parentId = parent.metadata_parent_message_id
    }
  }

  const completeHandler = async (
    client: SqlClient,
    messageId: string,
    claimToken: string,
  ) => {
    const updated = await raw<MessageRow>(
      client,
      sql`
        UPDATE queue_message
        SET handler_completed_at = NOW(),
            handler_claim_token = NULL,
            handler_claim_expires_at = NULL
        WHERE id = ${messageId}::uuid
          AND handler_claim_token = ${claimToken}::uuid
          AND handler_completed_at IS NULL
          AND failed_at IS NULL
        RETURNING *
      `,
    )
    const row = updated[0] ? normalizeRow(updated[0]) : null
    if (!row) {
      return 0
    }
    const incomplete = await raw<{ one: number }>(
      client,
      sql`
        SELECT 1 AS one FROM queue_message
        WHERE metadata_parent_message_id = ${messageId}::uuid
          AND subtree_completed_at IS NULL
        LIMIT 1
      `,
    )
    if (!incomplete[0]) {
      await execute(
        client,
        sql`
          UPDATE queue_message
          SET subtree_completed_at = NOW()
          WHERE id = ${messageId}::uuid
            AND subtree_completed_at IS NULL
        `,
      )
      await releaseWaiters(client, messageId)
      await bubble(client, row.metadata_parent_message_id)
    }
    return 1
  }

  const retryMessage = async (
    messageId: string,
    claimToken: string,
    delayMs: number,
  ) => {
    const due = new Date(Date.now() + delayMs).toISOString()
    return execute(
      db,
      sql`
        UPDATE queue_message
        SET metadata_attempts = metadata_attempts + 1,
            delay_until_timestamp = ${due}::timestamptz,
            dispatched_at = NULL,
            handler_claim_token = NULL,
            handler_claim_expires_at = NULL,
            dispatch_claim_token = NULL,
            dispatch_claim_expires_at = NULL
        WHERE id = ${messageId}::uuid
          AND handler_claim_token = ${claimToken}::uuid
          AND handler_completed_at IS NULL
          AND failed_at IS NULL
      `,
    )
  }

  const failMessage = async (
    messageId: string,
    claimToken: string | null,
    error: string,
  ) => {
    if (!claimToken) {
      return 0
    }
    return execute(
      db,
      sql`
        UPDATE queue_message
        SET failed_at = NOW(),
            error_thrown = ${jsonb({ message: error })}::jsonb,
            handler_claim_token = NULL,
            handler_claim_expires_at = NULL
        WHERE id = ${messageId}::uuid
          AND handler_claim_token = ${claimToken}::uuid
          AND handler_completed_at IS NULL
          AND failed_at IS NULL
      `,
    )
  }

  const rescheduleConflict = async (messageId: string, claimToken: string) => {
    const row = await getRowById(messageId, db)
    if (!row) {
      return 0
    }
    if (row.metadata_conflict_reschedules + 1 >= CONFLICT_CAP) {
      return failMessage(messageId, claimToken, 'conflict reschedule cap')
    }
    const due = new Date(Date.now() + 50).toISOString()
    return execute(
      db,
      sql`
        UPDATE queue_message
        SET metadata_conflict_reschedules = metadata_conflict_reschedules + 1,
            delay_until_timestamp = ${due}::timestamptz,
            dispatched_at = NULL,
            handler_claim_token = NULL,
            handler_claim_expires_at = NULL,
            dispatch_claim_token = NULL,
            dispatch_claim_expires_at = NULL
        WHERE id = ${messageId}::uuid
          AND handler_claim_token = ${claimToken}::uuid
          AND handler_completed_at IS NULL
          AND failed_at IS NULL
      `,
    )
  }

  const lostLease = async (
    messageId: string,
    receipt: string,
    recordId: string,
  ) => {
    const row = await getRowById(messageId, db)
    if (!row) {
      queue.delete(receipt)
      return { failed: false }
    }
    const staleEarly =
      row.delay_until_timestamp !== null &&
      row.delay_until_timestamp.getTime() > Date.now() &&
      row.dispatched_at === null &&
      row.dispatch_claim_token === null
    if (row.handler_completed_at || row.failed_at || staleEarly) {
      queue.delete(receipt)
      return { failed: false }
    }
    return { failed: true, itemIdentifier: recordId }
  }

  const handleLostClaim = async (
    row: MessageRow,
    receipt: string,
    recordId: string,
  ) => {
    if (row.handler_completed_at || row.failed_at) {
      queue.delete(receipt)
      return { failed: false }
    }
    if (
      row.delay_until_timestamp &&
      row.delay_until_timestamp.getTime() > Date.now()
    ) {
      if (row.dispatched_at === null && row.dispatch_claim_token === null) {
        queue.delete(receipt)
        return { failed: false }
      }
      const remaining = Math.max(
        1000,
        Math.min(
          row.delay_until_timestamp.getTime() - Date.now(),
          12 * 3600 * 1000,
        ),
      )
      queue.changeVisibility(receipt, remaining)
      return { failed: true, itemIdentifier: recordId }
    }
    return { failed: true, itemIdentifier: recordId }
  }

  const claimHandler = async (messageId: string) => {
    const token = crypto.randomUUID()
    const rows = await raw<MessageRow>(
      db,
      sql`
        UPDATE queue_message
        SET handler_claim_token = ${token}::uuid,
            handler_claim_expires_at = NOW() + (${HANDLER_LEASE_MS}::int * INTERVAL '1 millisecond'),
            dispatched_at = COALESCE(dispatched_at, NOW()),
            dispatch_claim_token = NULL,
            dispatch_claim_expires_at = NULL
        WHERE id = ${messageId}::uuid
          AND handler_completed_at IS NULL
          AND failed_at IS NULL
          AND (delay_until_timestamp IS NULL OR delay_until_timestamp <= NOW())
          AND (
            handler_claim_token IS NULL
            OR handler_claim_expires_at < NOW()
            OR handler_claim_token = ${token}::uuid
          )
        RETURNING *
      `,
    )
    return rows[0] ? { row: normalizeRow(rows[0]), token } : null
  }

  const idempotent = async (key: string, fn: () => Promise<void>) => {
    const token = crypto.randomUUID()
    const existing = await raw<{
      id: string
      claim_token: string | null
      claim_expires_at: Date | null
      completed_at: Date | null
    }>(db, sql`SELECT * FROM idempotency WHERE id = ${key}`)
    const row = existing[0]
      ? {
          ...existing[0],
          claim_expires_at: asDate(existing[0].claim_expires_at),
          completed_at: asDate(existing[0].completed_at),
        }
      : undefined
    if (row?.completed_at) {
      return
    }
    if (row?.claim_expires_at && row.claim_expires_at.getTime() > Date.now()) {
      throw new IdempotencyError('in progress')
    }
    if (!row) {
      await execute(
        db,
        sql`
          INSERT INTO idempotency (id, claim_token, claim_expires_at)
          VALUES (
            ${key},
            ${token}::uuid,
            NOW() + (${IDEMPOTENCY_LEASE_MS}::int * INTERVAL '1 millisecond')
          )
        `,
      )
    } else {
      const taken = await execute(
        db,
        sql`
          UPDATE idempotency
          SET claim_token = ${token}::uuid,
              claim_expires_at = NOW() + (${IDEMPOTENCY_LEASE_MS}::int * INTERVAL '1 millisecond')
          WHERE id = ${key}
            AND completed_at IS NULL
            AND claim_expires_at < NOW()
        `,
      )
      if (taken === 0) {
        throw new IdempotencyError('in progress')
      }
    }
    try {
      await fn()
      await execute(
        db,
        sql`
          UPDATE idempotency
          SET completed_at = NOW(),
              claim_token = NULL,
              claim_expires_at = NULL
          WHERE id = ${key}
            AND claim_token = ${token}::uuid
        `,
      )
    } catch (error) {
      await execute(
        db,
        sql`
          DELETE FROM idempotency
          WHERE id = ${key}
            AND claim_token = ${token}::uuid
            AND completed_at IS NULL
        `,
      )
      throw error
    }
  }

  const deleteReceipt = (record: { messageId: string; receipt: string }) => {
    try {
      queue.delete(record.receipt)
      return { failed: false }
    } catch {
      return { failed: true, itemIdentifier: record.messageId }
    }
  }

  const processRecord = async (record: {
    messageId: string
    receipt: string
    body: QueueBody | string
  }): Promise<{ failed: boolean; itemIdentifier?: string }> => {
    if (typeof record.body === 'string') {
      const id = crypto.randomUUID()
      await execute(
        db,
        sql`
          INSERT INTO queue_message (
            id, message_type, payload, scope, metadata_root_message_id,
            metadata_publish_chain, dispatched_at, failed_at, error_thrown
          ) VALUES (
            ${id}::uuid,
            'unparseable',
            ${jsonb({ raw: record.body })}::jsonb,
            '{}'::jsonb,
            ${id}::uuid,
            '{}'::text[],
            NOW(),
            NOW(),
            ${jsonb({ message: 'unparseable body' })}::jsonb
          )
        `,
      )
      return deleteReceipt(record)
    }

    const envelope = record.body
    const row = await getRowById(envelope.metadata.messageId, db)
    if (!row) {
      const spec = handlers.get(envelope.type)
      if (!spec) {
        return deleteReceipt(record)
      }
      await transactional(db, () =>
        runWithHandling(
          {
            claimToken: null,
            hasOutboxRow: false,
            ingressMessageId: envelope.metadata.messageId,
            messageId: envelope.metadata.messageId,
            publishChain: envelope.metadata.publishChain,
            rootMessageId: envelope.metadata.rootMessageId,
          },
          () =>
            spec.handler(envelope, {
              idempotent,
              publishMessage,
            }),
        ),
      )
      return deleteReceipt(record)
    }

    const claimed = await claimHandler(row.id)
    if (!claimed) {
      const latest = await getRowById(row.id, db)
      if (!latest) {
        return deleteReceipt(record)
      }
      return handleLostClaim(latest, record.receipt, record.messageId)
    }

    const spec = handlers.get(claimed.row.message_type)
    if (!spec) {
      await failMessage(claimed.row.id, claimed.token, 'unknown type')
      return deleteReceipt(record)
    }

    const handling: HandlingContext = {
      claimToken: claimed.token,
      hasOutboxRow: true,
      ingressMessageId: claimed.row.id,
      messageId: claimed.row.id,
      publishChain: claimed.row.metadata_publish_chain,
      rootMessageId: claimed.row.metadata_root_message_id,
    }

    try {
      const live = await reconstruct(claimed.row)
      await transactional(db, async () => {
        await runWithHandling(handling, async () => {
          await spec.handler(live, { idempotent, publishMessage })
          await options.beforeHandlerCommit?.()
          await fenceAmbientHandler(tx())
        })
      })
      if (options.crashAfterHandlerCommit) {
        throw new CrashError('crash after handler commit')
      }
      await options.beforeComplete?.()
      const completed = await db.transaction(client =>
        completeHandler(client, claimed.row.id, claimed.token),
      )
      if (completed === 0) {
        return lostLease(claimed.row.id, record.receipt, record.messageId)
      }
      return deleteReceipt(record)
    } catch (caught) {
      const error = unwrapError(caught)
      if (error instanceof CrashError) {
        throw error
      }
      if (error instanceof IdempotencyError) {
        const updated = await rescheduleConflict(claimed.row.id, claimed.token)
        if (updated === 0) {
          return lostLease(claimed.row.id, record.receipt, record.messageId)
        }
        const deleted = deleteReceipt(record)
        const latest = await getRowById(claimed.row.id, db)
        if (latest && !latest.failed_at) {
          await dispatchIfReady(latest.id)
        }
        return deleted
      }
      if (error instanceof TerminalError) {
        const updated = await failMessage(
          claimed.row.id,
          claimed.token,
          error.message,
        )
        if (updated === 0) {
          return lostLease(claimed.row.id, record.receipt, record.messageId)
        }
        return deleteReceipt(record)
      }
      const attempts = claimed.row.metadata_attempts
      if (attempts >= MAX_ATTEMPTS) {
        const updated = await failMessage(
          claimed.row.id,
          claimed.token,
          error instanceof Error ? error.message : 'failed',
        )
        if (updated === 0) {
          return lostLease(claimed.row.id, record.receipt, record.messageId)
        }
        return deleteReceipt(record)
      }
      const delayMs =
        error instanceof RetryableError ? error.delayMs : 20 * attempts
      const updated = await retryMessage(claimed.row.id, claimed.token, delayMs)
      if (updated === 0) {
        return lostLease(claimed.row.id, record.receipt, record.messageId)
      }
      const deleted = deleteReceipt(record)
      await dispatchIfReady(claimed.row.id)
      return deleted
    }
  }

  const handle = async (record: {
    messageId: string
    receipt: string
    body: QueueBody | string
  }) => processRecord(record)

  const consume = async (max = 10): Promise<ProcessResult> => {
    const records = queue.receive(max)
    const batchItemFailures: { itemIdentifier: string }[] = []
    for (const record of records) {
      const result = await handle(record)
      if (result.failed && result.itemIdentifier) {
        batchItemFailures.push({ itemIdentifier: result.itemIdentifier })
      }
    }
    return { batchItemFailures }
  }

  const sweep = async () => {
    const due = await raw<{ id: string }>(
      db,
      sql`
        SELECT id FROM queue_message
        WHERE dispatched_at IS NULL
          AND delay_until_completed IS NULL
          AND failed_at IS NULL
          AND handler_completed_at IS NULL
          AND (delay_until_timestamp IS NULL OR delay_until_timestamp <= NOW())
          AND (dispatch_claim_token IS NULL OR dispatch_claim_expires_at < NOW())
      `,
    )
    for (const row of due) {
      await dispatchIfReady(row.id)
    }
    const waiters = await raw<{ id: string }>(
      db,
      sql`
        SELECT w.id
        FROM queue_message w
        JOIN queue_message target ON target.id = w.delay_until_completed
        WHERE w.dispatched_at IS NULL
          AND w.delay_until_completed IS NOT NULL
          AND w.failed_at IS NULL
          AND w.handler_completed_at IS NULL
          AND target.subtree_completed_at IS NOT NULL
          AND (w.delay_until_timestamp IS NULL OR w.delay_until_timestamp <= NOW())
          AND (w.dispatch_claim_token IS NULL OR w.dispatch_claim_expires_at < NOW())
      `,
    )
    for (const row of waiters) {
      await dispatchIfReady(row.id)
    }
  }

  const replay = async (messageId: string) => {
    await execute(
      db,
      sql`
        UPDATE queue_message
        SET failed_at = NULL,
            error_thrown = NULL,
            dispatched_at = NULL,
            handler_claim_token = NULL,
            handler_claim_expires_at = NULL,
            dispatch_claim_token = NULL,
            dispatch_claim_expires_at = NULL,
            delay_until_timestamp = NULL,
            metadata_attempts = 1,
            metadata_conflict_reschedules = 0
        WHERE id = ${messageId}::uuid
          AND failed_at IS NOT NULL
      `,
    )
    await dispatchIfReady(messageId)
  }

  const reap = async () => {
    const roots = await raw<{ id: string }>(
      db,
      sql`
        SELECT id
        FROM queue_message
        WHERE id = metadata_root_message_id
          AND subtree_completed_at < NOW() - INTERVAL '30 days'
          AND NOT EXISTS (
            SELECT 1
            FROM queue_message sibling
            WHERE sibling.metadata_root_message_id = queue_message.id
              AND (
                sibling.subtree_completed_at IS NULL
                OR sibling.subtree_completed_at >= NOW() - INTERVAL '30 days'
              )
          )
      `,
    )
    for (const root of roots) {
      await execute(
        db,
        sql`
          DELETE FROM queue_message
          WHERE metadata_root_message_id = ${root.id}::uuid
        `,
      )
    }
    await execute(
      db,
      sql`
        DELETE FROM idempotency
        WHERE completed_at < NOW() - INTERVAL '30 days'
      `,
    )
  }

  const createBriefAndPublish = async (title: string) => {
    return transactional(db, async () => {
      const briefId = crypto.randomUUID()
      await execute(
        tx(),
        sql`INSERT INTO brief (id, title) VALUES (${briefId}::uuid, ${title})`,
      )
      const published = await publishMessage({
        payload: { briefId, title },
        type: 'brief/compile',
      })
      return { briefId, published }
    })
  }

  return {
    consume,
    createBriefAndPublish,
    dispatchIfReady,
    getRow: (id: string) => getRowById(id, db),
    handle,
    idempotent,
    markDispatched: async (id: string, token: string) =>
      execute(
        db,
        sql`
          UPDATE queue_message
          SET dispatched_at = NOW(),
              dispatch_claim_token = NULL,
              dispatch_claim_expires_at = NULL
          WHERE id = ${id}::uuid
            AND dispatch_claim_token = ${token}::uuid
            AND dispatched_at IS NULL
        `,
      ),
    publishMessage,
    reap,
    replay,
    sweep,
  }
}
