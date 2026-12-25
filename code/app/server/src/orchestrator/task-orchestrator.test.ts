import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from 'vitest'
import { createBlobStore } from './blobs'
import {
  connectOrchestratorDb,
  resetSchema,
  transactional,
  withSavepoint,
} from './db'
import {
  CrashError,
  createOrchestrator,
  type HandlerSpec,
  IdempotencyError,
  LineageError,
  RetryableError,
  TerminalError,
} from './orchestrator'
import { startPostgresContainer } from './postgres'
import { MemoryQueue } from './queue'
import { execute, raw, type SqlClient, sql } from './sql'

type ProofState = {
  compiled: string[]
  fetched: string[]
  synthesized: string[]
  notified: string[]
  failFetchOnce: Set<string>
  failFetchForever: Set<string>
}

const handlersFor = (state: ProofState): HandlerSpec[] => [
  {
    handler: async (message, api) => {
      const payload = message.payload as { briefId: string; sources: string[] }
      state.compiled.push(payload.briefId)
      for (const sourceId of payload.sources) {
        await api.publishMessage({
          payload: { briefId: payload.briefId, sourceId },
          type: 'brief/fetchSource',
        })
      }
      await api.publishMessage(
        {
          payload: { briefId: payload.briefId },
          type: 'brief/synthesize',
        },
        { delayUntilCompleted: message.metadata.messageId },
      )
    },
    type: 'brief/compile',
  },
  {
    handler: async message => {
      const payload = message.payload as { sourceId: string }
      if (state.failFetchForever.has(payload.sourceId)) {
        throw new TerminalError('source gone')
      }
      if (state.failFetchOnce.has(payload.sourceId)) {
        state.failFetchOnce.delete(payload.sourceId)
        throw new RetryableError('fetch failed', 5)
      }
      state.fetched.push(payload.sourceId)
    },
    idempotencyKey: message => {
      const payload = message.payload as { briefId: string; sourceId: string }
      return `${payload.briefId}:${payload.sourceId}`
    },
    type: 'brief/fetchSource',
  },
  {
    handler: async (message, api) => {
      const payload = message.payload as { briefId: string }
      state.synthesized.push(payload.briefId)
      await api.publishMessage(
        {
          payload: { briefId: payload.briefId },
          type: 'brief/notify',
        },
        { delayUntilCompleted: message.metadata.messageId },
      )
    },
    idempotencyKey: message => {
      const payload = message.payload as { briefId: string }
      return payload.briefId
    },
    type: 'brief/synthesize',
  },
  {
    handler: async (message, api) => {
      const payload = message.payload as { briefId: string }
      await api.idempotent(
        `brief:${payload.briefId}:notify-email`,
        async () => {
          state.notified.push(payload.briefId)
        },
      )
    },
    idempotencyKey: message => {
      const payload = message.payload as { briefId: string }
      return payload.briefId
    },
    type: 'brief/notify',
  },
  { handler: async () => undefined, type: 'test/ok' },
  {
    handler: async () => {
      throw new RetryableError('try later', 25)
    },
    type: 'test/retryable',
  },
  {
    handler: async () => {
      throw new RetryableError('always', 5)
    },
    type: 'test/always-retry',
  },
  {
    handler: async (message, api) => {
      const payload = message.payload as { waitOn: string }
      await api.publishMessage(
        { payload: { n: 1 }, type: 'test/ok' },
        { delayUntilCompleted: payload.waitOn },
      )
    },
    type: 'test/cross-wait',
  },
  {
    handler: async () => {
      throw new TerminalError('poison')
    },
    type: 'test/terminal',
  },
  {
    handler: async (_message, api) => {
      await api.idempotent('held-key', async () => {
        throw new IdempotencyError('should not run')
      })
    },
    type: 'test/conflict',
  },
  {
    handler: async (_message, api) => {
      await api.publishMessage({
        payload: { from: 'ingress' },
        type: 'test/ok',
      })
    },
    type: 'ingress/webhook',
  },
  {
    handler: async (message, api) => {
      await api.publishMessage(
        { payload: { from: 'ingress' }, type: 'test/ok' },
        { delayUntilCompleted: message.metadata.messageId },
      )
    },
    type: 'ingress/wait',
  },
]

describe('task orchestrator correctness proof', () => {
  let stopPostgres: () => Promise<void>
  let db: SqlClient
  let poolEnd: () => Promise<void>
  let reset: () => Promise<void>

  beforeAll(async () => {
    const postgres = await startPostgresContainer()
    stopPostgres = postgres.stop
    const connected = await connectOrchestratorDb(postgres.connectionString)
    db = connected.client
    poolEnd = connected.close
    reset = () => resetSchema(connected.pool)
  })

  afterAll(async () => {
    await poolEnd()
    await stopPostgres()
  })

  beforeEach(async () => {
    await reset()
  })

  afterEach(async () => {
    await assertLegalState()
  })

  const setup = (overrides?: {
    skipAfterCommit?: boolean
    skipMark?: boolean
    crashAfterHandlerCommit?: boolean
    beforeHandlerCommit?: () => Promise<void>
    beforeComplete?: () => Promise<void>
    queue?: MemoryQueue
    handlers?: HandlerSpec[]
  }) => {
    const queue =
      overrides?.queue ?? new MemoryQueue({ expiredReceiptsMayDelete: true })
    const blobs = createBlobStore(db)
    const state: ProofState = {
      compiled: [],
      failFetchForever: new Set(),
      failFetchOnce: new Set(),
      fetched: [],
      notified: [],
      synthesized: [],
    }
    const orchestrator = createOrchestrator({
      beforeComplete: overrides?.beforeComplete,
      beforeHandlerCommit: overrides?.beforeHandlerCommit,
      blobs,
      crashAfterHandlerCommit: overrides?.crashAfterHandlerCommit,
      db,
      handlers: overrides?.handlers ?? handlersFor(state),
      queue,
      skipAfterCommit: overrides?.skipAfterCommit,
      skipMark: overrides?.skipMark,
    })
    return { blobs, orchestrator, queue, state }
  }

  const rows = async <T>(query: ReturnType<typeof sql>) => raw<T>(db, query)

  const message = async (id: string) => {
    const found = await rows<{
      id: string
      dispatched_at: Date | string | null
      dispatch_claim_token: string | null
      handler_claim_token: string | null
      handler_completed_at: Date | string | null
      subtree_completed_at: Date | string | null
      failed_at: Date | string | null
      metadata_attempts: number
      metadata_conflict_reschedules: number
      delay_until_timestamp: Date | string | null
      metadata_parent_message_id: string | null
      metadata_root_message_id: string | null
      blob_storage_key: string | null
    }>(sql`SELECT * FROM queue_message WHERE id = ${id}::uuid`)
    return found[0] ?? null
  }

  const assertLegalState = async () => {
    const illegal = await rows(sql`
      SELECT id FROM queue_message
      WHERE (dispatched_at IS NOT NULL AND dispatch_claim_token IS NOT NULL)
         OR (handler_completed_at IS NOT NULL AND failed_at IS NOT NULL)
         OR (subtree_completed_at IS NOT NULL AND handler_completed_at IS NULL)
         OR ((handler_completed_at IS NOT NULL OR failed_at IS NOT NULL)
             AND handler_claim_token IS NOT NULL)
    `)
    expect(illegal).toEqual([])
    const unreapable = await rows(sql`
      SELECT id FROM idempotency
      WHERE completed_at IS NULL AND claim_token IS NULL
    `)
    expect(unreapable).toEqual([])
  }

  const drain = async (
    orchestrator: ReturnType<typeof createOrchestrator>,
    queue: MemoryQueue,
  ) => {
    for (let i = 0; i < 30; i += 1) {
      await orchestrator.sweep()
      await orchestrator.consume(10)
      const pending = await rows(sql`
        SELECT id FROM queue_message
        WHERE failed_at IS NULL
          AND subtree_completed_at IS NULL
      `)
      if (pending.length === 0 && queue.inflightCount() === 0) {
        await assertLegalState()
        return
      }
    }
    throw new Error('drain did not finish the tree')
  }

  describe('outbox and afterCommit', () => {
    it('commits the brief and intent together, then sends only after commit', async () => {
      const { orchestrator, queue } = setup()
      const { briefId, published } =
        await orchestrator.createBriefAndPublish('alpha')
      expect(
        await rows(sql`SELECT id FROM brief WHERE id = ${briefId}::uuid`),
      ).toHaveLength(1)
      expect(
        (await message(published.metadata.messageId))?.dispatched_at,
      ).not.toBeNull()
      expect(queue.inflightCount()).toBe(1)
      await assertLegalState()
    })

    it('rolls back the brief and never sends when the transaction throws', async () => {
      const { orchestrator, queue } = setup()
      await expect(
        transactional(db, async () => {
          await orchestrator.createBriefAndPublish('rollback')
          throw new Error('abort')
        }),
      ).rejects.toThrow('abort')
      expect(await rows(sql`SELECT id FROM brief`)).toHaveLength(0)
      expect(await rows(sql`SELECT id FROM queue_message`)).toHaveLength(0)
      expect(queue.inflightCount()).toBe(0)
    })

    it('drops a savepoint publish on rollback and holds a released savepoint until the outer commit', async () => {
      const { orchestrator, queue } = setup()
      await transactional(db, async () => {
        await expect(
          withSavepoint(async () => {
            await orchestrator.publishMessage({
              payload: { n: 1 },
              type: 'test/ok',
            })
            throw new Error('savepoint abort')
          }),
        ).rejects.toThrow('savepoint abort')
        expect(queue.inflightCount()).toBe(0)
        expect(await rows(sql`SELECT id FROM queue_message`)).toHaveLength(0)
        await withSavepoint(async () => {
          await orchestrator.publishMessage({
            payload: { n: 2 },
            type: 'test/ok',
          })
        })
        expect(queue.inflightCount()).toBe(0)
      })
      expect(queue.inflightCount()).toBe(1)
    })

    it('leaves a committed undispatched row for the sweeper when afterCommit never runs', async () => {
      const { orchestrator, queue } = setup({ skipAfterCommit: true })
      const published = await orchestrator.publishMessage({
        payload: { n: 1 },
        type: 'test/ok',
      })
      const row = await message(published.metadata.messageId)
      expect(row?.dispatched_at).toBeNull()
      expect(queue.inflightCount()).toBe(0)
      await orchestrator.sweep()
      expect(
        (await message(published.metadata.messageId))?.dispatched_at,
      ).not.toBeNull()
      expect(queue.inflightCount()).toBe(1)
    })

    it('keeps the row undispatched when the send fails, then the sweeper retries', async () => {
      const { orchestrator, queue } = setup()
      queue.failNextSend = true
      const published = await orchestrator.publishMessage({
        payload: { n: 1 },
        type: 'test/ok',
      })
      expect(
        (await message(published.metadata.messageId))?.dispatched_at,
      ).toBeNull()
      expect(queue.inflightCount()).toBe(0)
      await execute(
        db,
        sql`
          UPDATE queue_message
          SET dispatch_claim_expires_at = NOW() - INTERVAL '1 second'
          WHERE id = ${published.metadata.messageId}::uuid
        `,
      )
      await orchestrator.sweep()
      expect(
        (await message(published.metadata.messageId))?.dispatched_at,
      ).not.toBeNull()
      expect(queue.inflightCount()).toBe(1)
    })
  })

  describe('publish identity and lineage', () => {
    it('returns the persisted id on duplicate root publish and rejects a lineage mismatch', async () => {
      const { orchestrator } = setup()
      const first = await orchestrator.publishMessage({
        idempotencyKey: 'same-root',
        payload: { n: 1 },
        type: 'test/ok',
      })
      const second = await orchestrator.publishMessage({
        idempotencyKey: 'same-root',
        payload: { n: 2 },
        type: 'test/ok',
      })
      expect(second.metadata.messageId).toBe(first.metadata.messageId)
      const childId = crypto.randomUUID()
      await execute(
        db,
        sql`
          INSERT INTO queue_message (
            id, message_type, payload, scope, idempotency_key,
            metadata_root_message_id, metadata_parent_message_id, metadata_publish_chain
          ) VALUES (
            ${childId}::uuid, 'test/ok', '{}'::jsonb, '{}'::jsonb, 'child-key',
            ${first.metadata.messageId}::uuid, ${first.metadata.messageId}::uuid, '{}'::text[]
          )
        `,
      )
      await expect(
        orchestrator.publishMessage({
          idempotencyKey: 'child-key',
          payload: { n: 3 },
          type: 'test/ok',
        }),
      ).rejects.toBeInstanceOf(LineageError)
    })

    it('dedupes child publishes on handler retry and starts a new tree on recompile', async () => {
      const first = setup({ crashAfterHandlerCommit: true })
      const briefId = crypto.randomUUID()
      const compile = await first.orchestrator.publishMessage({
        payload: { briefId, sources: ['s1'] },
        type: 'brief/compile',
      })
      await expect(first.orchestrator.consume()).rejects.toBeInstanceOf(
        CrashError,
      )
      const childrenAfterCrash = await rows<{ id: string }>(sql`
        SELECT id FROM queue_message WHERE message_type = 'brief/fetchSource'
      `)
      expect(childrenAfterCrash).toHaveLength(1)
      await execute(
        db,
        sql`
          UPDATE queue_message
          SET handler_claim_expires_at = NOW() - INTERVAL '1 second'
          WHERE id = ${compile.metadata.messageId}::uuid
        `,
      )

      first.queue.records.forEach(record => {
        record.visibleAt = 0
      })
      const retry = setup({
        handlers: handlersFor(first.state),
        queue: first.queue,
      })
      await retry.orchestrator.consume()
      const childrenAfterRetry = await rows<{ id: string }>(sql`
        SELECT id FROM queue_message WHERE message_type = 'brief/fetchSource'
      `)
      expect(childrenAfterRetry.map(row => row.id)).toEqual(
        childrenAfterCrash.map(row => row.id),
      )

      const recompile = await retry.orchestrator.publishMessage({
        payload: { briefId, sources: ['s1'] },
        type: 'brief/compile',
      })
      expect(recompile.metadata.messageId).not.toBe(compile.metadata.messageId)
      await drain(retry.orchestrator, retry.queue)
      expect(first.state.compiled).toContain(briefId)
      expect(first.state.notified).toEqual([briefId])
    })
  })

  describe('dispatch fencing and handler claims', () => {
    it('stamps dispatched_at on handler claim and fences a late mark', async () => {
      const { orchestrator, queue } = setup({ skipMark: true })
      const published = await orchestrator.publishMessage({
        payload: { n: 1 },
        type: 'test/ok',
      })
      const before = await message(published.metadata.messageId)
      expect(before?.dispatched_at).toBeNull()
      expect(before?.dispatch_claim_token).not.toBeNull()
      await orchestrator.consume()
      const after = await message(published.metadata.messageId)
      expect(after?.handler_completed_at).not.toBeNull()
      expect(after?.dispatched_at).not.toBeNull()
      expect(after?.dispatch_claim_token).toBeNull()
      expect(
        await orchestrator.markDispatched(
          published.metadata.messageId,
          before?.dispatch_claim_token ?? '',
        ),
      ).toBe(0)
      await orchestrator.sweep()
      expect(queue.inflightCount()).toBe(0)
    })

    it('treats a completed redelivery as success and a live lease as a batch failure', async () => {
      const { orchestrator, queue } = setup()
      const published = await orchestrator.publishMessage({
        payload: { n: 1 },
        type: 'test/ok',
      })
      const first = queue.receive(1)[0]
      expect(first).toBeDefined()
      queue.send(first!.body)
      await orchestrator.handle(first!)
      expect(
        (await message(published.metadata.messageId))?.handler_completed_at,
      ).not.toBeNull()
      const duplicate = await orchestrator.consume()
      expect(duplicate.batchItemFailures).toHaveLength(0)
      expect(queue.inflightCount()).toBe(0)

      const leased = await orchestrator.publishMessage({
        payload: { n: 2 },
        type: 'test/ok',
      })
      await execute(
        db,
        sql`
          UPDATE queue_message
          SET handler_claim_token = ${crypto.randomUUID()}::uuid,
              handler_claim_expires_at = NOW() + INTERVAL '30 seconds',
              dispatched_at = COALESCE(dispatched_at, NOW()),
              dispatch_claim_token = NULL,
              dispatch_claim_expires_at = NULL
          WHERE id = ${leased.metadata.messageId}::uuid
        `,
      )
      const result = await orchestrator.consume()
      expect(result.batchItemFailures).toHaveLength(1)
      expect(queue.inflightCount()).toBe(1)
      expect(
        (await message(leased.metadata.messageId))?.handler_completed_at,
      ).toBeNull()
    })

    it('handles all three early-receipt states', async () => {
      const { orchestrator, queue } = setup()
      const published = await orchestrator.publishMessage({
        payload: { n: 1 },
        type: 'test/ok',
      })
      await execute(
        db,
        sql`
          UPDATE queue_message
          SET delay_until_timestamp = NOW() + INTERVAL '10 minutes'
          WHERE id = ${published.metadata.messageId}::uuid
        `,
      )
      const dispatchedEarly = await orchestrator.consume()
      expect(dispatchedEarly.batchItemFailures).toHaveLength(1)
      expect(queue.inflightCount()).toBe(1)

      await execute(
        db,
        sql`
          UPDATE queue_message
          SET dispatched_at = NULL,
              dispatch_claim_token = ${crypto.randomUUID()}::uuid,
              dispatch_claim_expires_at = NOW() + INTERVAL '30 seconds'
          WHERE id = ${published.metadata.messageId}::uuid
        `,
      )
      queue.records.forEach(record => {
        record.visibleAt = 0
      })
      const claimedEarly = await orchestrator.consume()
      expect(claimedEarly.batchItemFailures).toHaveLength(1)
      expect(queue.inflightCount()).toBe(1)

      await execute(
        db,
        sql`
          UPDATE queue_message
          SET dispatched_at = NULL,
              dispatch_claim_token = NULL,
              dispatch_claim_expires_at = NULL
          WHERE id = ${published.metadata.messageId}::uuid
        `,
      )
      queue.records.forEach(record => {
        record.visibleAt = 0
      })
      const clearedEarly = await orchestrator.consume()
      expect(clearedEarly.batchItemFailures).toHaveLength(0)
      expect(queue.inflightCount()).toBe(0)
    })

    it('does not let an expired SQS Standard receipt delete the new owner message', async () => {
      const queue = new MemoryQueue({
        expiredReceiptsMayDelete: true,
        visibilityMs: 30_000,
      })
      let releaseFirst: () => void = () => undefined
      const firstGate = new Promise<void>(resolve => {
        releaseFirst = resolve
      })
      let enteredFirst: () => void = () => undefined
      const firstStarted = new Promise<void>(resolve => {
        enteredFirst = resolve
      })
      let releaseSecond: () => void = () => undefined
      const secondGate = new Promise<void>(resolve => {
        releaseSecond = resolve
      })
      let enteredSecond: () => void = () => undefined
      const secondStarted = new Promise<void>(resolve => {
        enteredSecond = resolve
      })
      const firstOwner = setup({
        beforeComplete: async () => {
          enteredFirst()
          await firstGate
        },
        queue,
      })
      const published = await firstOwner.orchestrator.publishMessage({
        payload: { n: 1 },
        type: 'test/ok',
      })
      const first = queue.receive(1)[0]
      expect(first).toBeDefined()
      const firstHandle = firstOwner.orchestrator.handle(first!)
      await firstStarted
      await execute(
        db,
        sql`
          UPDATE queue_message
          SET handler_claim_expires_at = NOW() - INTERVAL '1 second'
          WHERE id = ${published.metadata.messageId}::uuid
        `,
      )
      queue.expireCurrentReceipt(queue.records[0]!)
      const second = queue.receive(1)[0]
      expect(second).toBeDefined()
      expect(second!.receipt).not.toBe(first!.receipt)
      const secondOwner = setup({
        beforeComplete: async () => {
          enteredSecond()
          await secondGate
        },
        queue,
      })
      const secondHandle = secondOwner.orchestrator.handle(second!)
      await secondStarted
      releaseFirst()
      const lost = await firstHandle
      expect(lost.failed).toBe(true)
      expect(queue.records[0]?.deleted).toBe(false)
      expect(
        (await message(published.metadata.messageId))?.handler_completed_at,
      ).toBeNull()
      releaseSecond()
      await secondHandle
      expect(
        (await message(published.metadata.messageId))?.handler_completed_at,
      ).not.toBeNull()
      expect(queue.records[0]?.deleted).toBe(true)
    })

    it('redelivers after a successful handle whose SQS delete failed', async () => {
      const { orchestrator, queue } = setup()
      const published = await orchestrator.publishMessage({
        payload: { n: 1 },
        type: 'test/ok',
      })
      queue.failNextDelete = true
      const first = await orchestrator.consume()
      expect(first.batchItemFailures).toHaveLength(1)
      expect(
        (await message(published.metadata.messageId))?.handler_completed_at,
      ).not.toBeNull()
      queue.records.forEach(record => {
        record.visibleAt = 0
      })
      const second = await orchestrator.consume()
      expect(second.batchItemFailures).toHaveLength(0)
      expect(queue.inflightCount()).toBe(0)
    })
  })

  describe('retries, failures, and side effects', () => {
    it('increments metadata_attempts and parks a delayed retry in Postgres before delivery', async () => {
      const { orchestrator, queue } = setup()
      const published = await orchestrator.publishMessage({
        payload: { n: 1 },
        type: 'test/retryable',
      })
      await orchestrator.consume()
      const row = await message(published.metadata.messageId)
      expect(row?.metadata_attempts).toBe(2)
      expect(new Date(row!.delay_until_timestamp!).getTime()).toBeGreaterThan(
        Date.now(),
      )
      expect(row?.handler_completed_at).toBeNull()
      expect(queue.receive(1)).toHaveLength(0)
    })

    it('records a terminal failure and deletes the receipt', async () => {
      const { orchestrator, queue } = setup()
      const published = await orchestrator.publishMessage({
        payload: { n: 1 },
        type: 'test/terminal',
      })
      await orchestrator.consume()
      const row = await message(published.metadata.messageId)
      expect(row?.failed_at).not.toBeNull()
      expect(row?.handler_completed_at).toBeNull()
      expect(row?.subtree_completed_at).toBeNull()
      expect(queue.inflightCount()).toBe(0)
    })

    it('reschedules IdempotencyError without burning attempts and dead-letters at the cap', async () => {
      const { orchestrator } = setup()
      await execute(
        db,
        sql`
          INSERT INTO idempotency (id, claim_token, claim_expires_at)
          VALUES ('held-key', ${crypto.randomUUID()}::uuid, NOW() + INTERVAL '1 hour')
        `,
      )
      const published = await orchestrator.publishMessage({
        payload: { n: 1 },
        type: 'test/conflict',
      })
      await orchestrator.consume()
      let row = await message(published.metadata.messageId)
      expect(row?.metadata_attempts).toBe(1)
      expect(row?.metadata_conflict_reschedules).toBe(1)
      for (let i = 0; i < 6; i += 1) {
        await execute(
          db,
          sql`
            UPDATE queue_message
            SET delay_until_timestamp = NOW() - INTERVAL '1 second'
            WHERE id = ${published.metadata.messageId}::uuid
          `,
        )
        await orchestrator.sweep()
        await orchestrator.consume()
      }
      row = await message(published.metadata.messageId)
      expect(row?.failed_at).not.toBeNull()
      expect(row?.metadata_attempts).toBe(1)
    })

    it('skips a completed side effect and deletes an unfinished claim on throw', async () => {
      const { orchestrator } = setup()
      let runs = 0
      await orchestrator.idempotent('email-1', async () => {
        runs += 1
      })
      await orchestrator.idempotent('email-1', async () => {
        runs += 1
      })
      expect(runs).toBe(1)
      await expect(
        orchestrator.idempotent('email-2', async () => {
          throw new Error('smtp down')
        }),
      ).rejects.toThrow('smtp down')
      expect(
        await rows(sql`SELECT id FROM idempotency WHERE id = 'email-2'`),
      ).toHaveLength(0)
      await assertLegalState()
    })
  })

  describe('fan-out, joins, and stale handlers', () => {
    it('fans out a brief, waits for children, then synthesizes and notifies once per brief', async () => {
      const { orchestrator, queue, state } = setup()
      const briefId = crypto.randomUUID()
      await orchestrator.publishMessage({
        payload: { briefId, sources: ['s1', 's2'] },
        type: 'brief/compile',
      })
      await drain(orchestrator, queue)
      expect(state.fetched.sort()).toEqual(['s1', 's2'])
      expect(state.synthesized).toEqual([briefId])
      expect(state.notified).toEqual([briefId])
      const compile = await rows<{
        handler_completed_at: Date | null
        subtree_completed_at: Date | null
      }>(sql`
        SELECT handler_completed_at, subtree_completed_at
        FROM queue_message WHERE message_type = 'brief/compile'
      `)
      expect(compile[0]?.handler_completed_at).not.toBeNull()
      expect(compile[0]?.subtree_completed_at).not.toBeNull()
      const waiter = await rows<{
        delay_until_completed: string | null
        metadata_parent_message_id: string | null
        metadata_root_message_id: string
      }>(sql`
        SELECT delay_until_completed, metadata_parent_message_id, metadata_root_message_id
        FROM queue_message WHERE message_type = 'brief/synthesize'
      `)
      const compileId = await rows<{ id: string }>(sql`
        SELECT id FROM queue_message WHERE message_type = 'brief/compile'
      `)
      expect(waiter[0]?.delay_until_completed).toBe(compileId[0]?.id)
      expect(waiter[0]?.metadata_parent_message_id).toBeNull()
      expect(waiter[0]?.metadata_root_message_id).toBe(compileId[0]?.id)
    })

    it('lets two last children race and still completes the parent once', async () => {
      const { orchestrator, queue, state } = setup()
      const briefId = crypto.randomUUID()
      await orchestrator.publishMessage({
        payload: { briefId, sources: ['s1', 's2'] },
        type: 'brief/compile',
      })
      await orchestrator.consume()
      const fetches = queue.receive(2)
      expect(fetches).toHaveLength(2)
      await Promise.all(fetches.map(record => orchestrator.handle(record)))
      const compile = await rows<{ subtree_completed_at: Date | null }>(sql`
        SELECT subtree_completed_at FROM queue_message WHERE message_type = 'brief/compile'
      `)
      expect(compile[0]?.subtree_completed_at).not.toBeNull()
      await drain(orchestrator, queue)
      expect(state.synthesized).toEqual([briefId])
    })

    it('rolls back a stale handler fan-out after the lease is lost', async () => {
      let release: () => void = () => undefined
      const gate = new Promise<void>(resolve => {
        release = resolve
      })
      let entered: () => void = () => undefined
      const started = new Promise<void>(resolve => {
        entered = resolve
      })
      const first = setup({
        beforeHandlerCommit: async () => {
          entered()
          await gate
        },
      })
      const briefId = crypto.randomUUID()
      await first.orchestrator.publishMessage({
        payload: { briefId, sources: ['s1'] },
        type: 'brief/compile',
      })
      const compile = await rows<{
        id: string
        handler_claim_token: string | null
      }>(sql`
        SELECT id, handler_claim_token FROM queue_message WHERE message_type = 'brief/compile'
      `)
      const received = first.queue.receive(1)[0]
      const stale = first.orchestrator.handle(received!)
      await started
      const claimed = await rows<{ handler_claim_token: string | null }>(sql`
        SELECT handler_claim_token FROM queue_message WHERE id = ${compile[0]!.id}::uuid
      `)
      expect(
        await rows(
          sql`SELECT id FROM queue_message WHERE message_type = 'brief/fetchSource'`,
        ),
      ).toHaveLength(0)
      await execute(
        db,
        sql`
          UPDATE queue_message
          SET handler_claim_expires_at = NOW() - INTERVAL '1 second'
          WHERE id = ${compile[0]!.id}::uuid
        `,
      )
      first.queue.expireCurrentReceipt(first.queue.records[0]!)
      const second = setup({
        handlers: handlersFor(first.state),
        queue: first.queue,
      })
      const secondRun = second.orchestrator.consume()
      for (let i = 0; i < 50; i += 1) {
        const latest = await rows<{ handler_claim_token: string | null }>(sql`
          SELECT handler_claim_token FROM queue_message WHERE id = ${compile[0]!.id}::uuid
        `)
        if (
          latest[0]?.handler_claim_token &&
          latest[0].handler_claim_token !== claimed[0]?.handler_claim_token
        ) {
          break
        }
        await new Promise(resolve => setTimeout(resolve, 20))
      }
      release()
      await stale
      await secondRun
      const fetches = await rows(sql`
        SELECT id FROM queue_message WHERE message_type = 'brief/fetchSource'
      `)
      expect(fetches).toHaveLength(1)
    })

    it('keeps the waiter parked while a child is failed, then releases it after retry', async () => {
      const { orchestrator, queue, state } = setup()
      state.failFetchOnce.add('s1')
      const briefId = crypto.randomUUID()
      await orchestrator.publishMessage({
        payload: { briefId, sources: ['s1'] },
        type: 'brief/compile',
      })
      await orchestrator.consume()
      await orchestrator.consume()
      const fetch = await rows<{ id: string; metadata_attempts: number }>(sql`
        SELECT id, metadata_attempts FROM queue_message WHERE message_type = 'brief/fetchSource'
      `)
      expect(fetch[0]?.metadata_attempts).toBe(2)
      const synthesize = await rows<{ dispatched_at: Date | null }>(sql`
        SELECT dispatched_at FROM queue_message WHERE message_type = 'brief/synthesize'
      `)
      expect(synthesize[0]?.dispatched_at).toBeNull()
      expect(state.synthesized).toEqual([])
      await execute(
        db,
        sql`
          UPDATE queue_message
          SET delay_until_timestamp = NOW() - INTERVAL '1 second'
          WHERE id = ${fetch[0]!.id}::uuid
        `,
      )
      await drain(orchestrator, queue)
      expect(state.synthesized).toEqual([briefId])
    })

    it('does not release the waiter when a child dead-letters', async () => {
      const { orchestrator, state } = setup()
      state.failFetchForever.add('s1')
      const briefId = crypto.randomUUID()
      await orchestrator.publishMessage({
        payload: { briefId, sources: ['s1'] },
        type: 'brief/compile',
      })
      await orchestrator.consume()
      await orchestrator.consume()
      const fetch = await rows<{
        failed_at: Date | null
        subtree_completed_at: Date | null
      }>(sql`
        SELECT failed_at, subtree_completed_at
        FROM queue_message WHERE message_type = 'brief/fetchSource'
      `)
      expect(fetch[0]?.failed_at).not.toBeNull()
      expect(fetch[0]?.subtree_completed_at).toBeNull()
      await orchestrator.sweep()
      await orchestrator.consume()
      expect(state.synthesized).toEqual([])
    })

    it('lets the sweeper dispatch a waiter whose completion send never marked', async () => {
      const { orchestrator, queue } = setup()
      const briefId = crypto.randomUUID()
      await orchestrator.publishMessage({
        payload: { briefId, sources: ['s1'] },
        type: 'brief/compile',
      })
      await orchestrator.consume()
      await orchestrator.consume()
      const synthesize = await rows<{
        id: string
        dispatched_at: Date | string | null
      }>(sql`
        SELECT id, dispatched_at FROM queue_message WHERE message_type = 'brief/synthesize'
      `)
      expect(synthesize[0]?.dispatched_at).not.toBeNull()
      await execute(
        db,
        sql`
          UPDATE queue_message
          SET dispatched_at = NULL,
              dispatch_claim_token = NULL,
              dispatch_claim_expires_at = NULL
          WHERE id = ${synthesize[0]!.id}::uuid
        `,
      )
      queue.records.forEach(record => {
        record.deleted = true
      })
      await orchestrator.sweep()
      expect((await message(synthesize[0]!.id))?.dispatched_at).not.toBeNull()
      expect(queue.inflightCount()).toBe(1)
    })
  })

  describe('ingress, blobs, replay, and retention', () => {
    it('starts a new root from no-row ingress and fails closed when waiting on that ingress id', async () => {
      const { orchestrator, queue } = setup()
      const ingressId = crypto.randomUUID()
      queue.send({
        metadata: {
          attempts: 1,
          messageId: ingressId,
          publishChain: ['ingress'],
          rootMessageId: ingressId,
          timestamp: new Date().toISOString(),
        },
        payload: { ok: true },
        scope: {},
        type: 'ingress/webhook',
      })
      await orchestrator.consume()
      const roots = await rows<{
        id: string
        metadata_parent_message_id: string | null
        metadata_publish_chain: string[]
      }>(sql`
        SELECT id, metadata_parent_message_id, metadata_publish_chain
        FROM queue_message WHERE message_type = 'test/ok'
      `)
      expect(roots[0]?.metadata_parent_message_id).toBeNull()
      expect(roots[0]?.id).not.toBe(ingressId)
      expect(roots[0]?.metadata_publish_chain).toContain('ingress')

      queue.send({
        metadata: {
          attempts: 1,
          messageId: crypto.randomUUID(),
          publishChain: ['ingress'],
          rootMessageId: crypto.randomUUID(),
          timestamp: new Date().toISOString(),
        },
        payload: { ok: true },
        scope: {},
        type: 'ingress/wait',
      })
      await expect(orchestrator.consume()).rejects.toThrow(
        'delayUntilCompleted cannot wait on a no-row ingress id',
      )
    })

    it('adopts a large payload and serializes duplicate large publishes onto one row', async () => {
      const { orchestrator, blobs } = setup()
      const payload = { blob: 'x'.repeat(910 * 1024) }
      const published = await orchestrator.publishMessage({
        payload,
        type: 'test/ok',
      })
      const row = await message(published.metadata.messageId)
      expect(row?.blob_storage_key).toMatch(/^OUTBOX_QUEUE_PAYLOADS\//)
      expect((await blobs.blobRow(db, row!.blob_storage_key!))?.state).toBe(
        'COMMITTED',
      )

      const [first, second] = await transactional(db, () =>
        Promise.all([
          orchestrator.publishMessage({
            idempotencyKey: 'large-dup',
            payload,
            type: 'test/ok',
          }),
          orchestrator.publishMessage({
            idempotencyKey: 'large-dup',
            payload,
            type: 'test/ok',
          }),
        ]),
      )
      expect(first.metadata.messageId).toBe(second.metadata.messageId)
      expect(
        await rows(sql`
          SELECT id FROM queue_message WHERE idempotency_key = 'large-dup'
        `),
      ).toHaveLength(1)
    })

    it('records an unparseable body as a dispatched failure root', async () => {
      const { orchestrator, queue } = setup()
      queue.send('not-json')
      await orchestrator.consume()
      const found = await rows<{
        dispatched_at: Date | null
        failed_at: Date | null
        payload: { raw: string }
      }>(sql`
        SELECT dispatched_at, failed_at, payload
        FROM queue_message WHERE message_type = 'unparseable'
      `)
      expect(found[0]?.failed_at).not.toBeNull()
      expect(found[0]?.dispatched_at).not.toBeNull()
      expect(found[0]?.payload.raw).toBe('not-json')
    })

    it('replays a failed row on the same id and resets conflict reschedules', async () => {
      const { orchestrator } = setup()
      const published = await orchestrator.publishMessage({
        payload: { n: 1 },
        type: 'test/terminal',
      })
      await orchestrator.consume()
      await orchestrator.replay(published.metadata.messageId)
      const row = await message(published.metadata.messageId)
      expect(row?.failed_at).toBeNull()
      expect(row?.metadata_attempts).toBe(1)
      expect(row?.metadata_conflict_reschedules).toBe(0)
    })

    it('reaps a finished tree only after every sibling is older than thirty days', async () => {
      const { orchestrator, queue } = setup()
      const published = await orchestrator.publishMessage({
        payload: { n: 1 },
        type: 'test/ok',
      })
      await orchestrator.consume()
      await orchestrator.reap()
      expect(await message(published.metadata.messageId)).not.toBeNull()

      await execute(
        db,
        sql`
          UPDATE queue_message
          SET handler_completed_at = NOW() - INTERVAL '31 days',
              subtree_completed_at = NOW() - INTERVAL '31 days'
          WHERE id = ${published.metadata.messageId}::uuid
        `,
      )
      const continuationId = crypto.randomUUID()
      await execute(
        db,
        sql`
          INSERT INTO queue_message (
            id, message_type, payload, scope, metadata_root_message_id,
            metadata_publish_chain, handler_completed_at, subtree_completed_at
          ) VALUES (
            ${continuationId}::uuid, 'test/ok', '{}'::jsonb, '{}'::jsonb,
            ${published.metadata.messageId}::uuid, '{}'::text[], NOW(), NOW()
          )
        `,
      )
      await orchestrator.reap()
      expect(await message(published.metadata.messageId)).not.toBeNull()

      await execute(
        db,
        sql`
          UPDATE queue_message
          SET handler_completed_at = NOW() - INTERVAL '31 days',
              subtree_completed_at = NOW() - INTERVAL '31 days'
          WHERE metadata_root_message_id = ${published.metadata.messageId}::uuid
        `,
      )
      await orchestrator.reap()
      expect(await message(published.metadata.messageId)).toBeNull()
      expect(queue.inflightCount()).toBe(0)
    })

    it('lets a side effect run again after the thirty-day idempotency horizon', async () => {
      const { orchestrator } = setup()
      let runs = 0
      await orchestrator.idempotent('horizon', async () => {
        runs += 1
      })
      await execute(
        db,
        sql`
          UPDATE idempotency
          SET completed_at = NOW() - INTERVAL '31 days'
          WHERE id = 'horizon'
        `,
      )
      await orchestrator.reap()
      await orchestrator.idempotent('horizon', async () => {
        runs += 1
      })
      expect(runs).toBe(2)
    })
  })

  describe('remaining load-bearing invariants', () => {
    it('returns one identity when two transactions publish the same root key', async () => {
      const { orchestrator } = setup()
      const [first, second] = await Promise.all([
        orchestrator.publishMessage({
          idempotencyKey: 'race-root',
          payload: { n: 1 },
          type: 'test/ok',
        }),
        orchestrator.publishMessage({
          idempotencyKey: 'race-root',
          payload: { n: 2 },
          type: 'test/ok',
        }),
      ])
      expect(first.metadata.messageId).toBe(second.metadata.messageId)
      expect(
        await rows(
          sql`SELECT id FROM queue_message WHERE idempotency_key = 'race-root'`,
        ),
      ).toHaveLength(1)
    })

    it('leaves compile subtree open after the parent returns and keeps the waiter parked', async () => {
      const { orchestrator, queue } = setup()
      const briefId = crypto.randomUUID()
      await orchestrator.publishMessage({
        payload: { briefId, sources: ['s1'] },
        type: 'brief/compile',
      })
      await orchestrator.consume()
      const compile = await rows<{
        handler_completed_at: Date | null
        subtree_completed_at: Date | null
      }>(sql`
        SELECT handler_completed_at, subtree_completed_at
        FROM queue_message WHERE message_type = 'brief/compile'
      `)
      expect(compile[0]?.handler_completed_at).not.toBeNull()
      expect(compile[0]?.subtree_completed_at).toBeNull()
      const synthesize = await rows<{ dispatched_at: Date | null }>(sql`
        SELECT dispatched_at FROM queue_message WHERE message_type = 'brief/synthesize'
      `)
      expect(synthesize[0]?.dispatched_at).toBeNull()
      await orchestrator.sweep()
      expect(
        (
          await rows<{ dispatched_at: Date | null }>(sql`
            SELECT dispatched_at FROM queue_message WHERE message_type = 'brief/synthesize'
          `)
        )[0]?.dispatched_at,
      ).toBeNull()
      expect(queue.inflightCount()).toBe(1)
    })

    it('replays a dead-lettered child on the same id and then releases the waiter', async () => {
      const { orchestrator, queue, state } = setup()
      state.failFetchForever.add('s1')
      const briefId = crypto.randomUUID()
      await orchestrator.publishMessage({
        payload: { briefId, sources: ['s1'] },
        type: 'brief/compile',
      })
      await orchestrator.consume()
      await orchestrator.consume()
      const fetch = await rows<{ id: string; failed_at: Date | null }>(sql`
        SELECT id, failed_at FROM queue_message WHERE message_type = 'brief/fetchSource'
      `)
      expect(fetch[0]?.failed_at).not.toBeNull()
      state.failFetchForever.delete('s1')
      await orchestrator.replay(fetch[0]!.id)
      const replayed = await message(fetch[0]!.id)
      expect(replayed?.failed_at).toBeNull()
      expect(replayed?.id).toBe(fetch[0]?.id)
      await drain(orchestrator, queue)
      expect(state.synthesized).toEqual([briefId])
    })

    it('redelivers a recorded failure whose SQS delete failed and then deletes the receipt', async () => {
      const { orchestrator, queue } = setup()
      const published = await orchestrator.publishMessage({
        payload: { n: 1 },
        type: 'test/terminal',
      })
      queue.failNextDelete = true
      const first = await orchestrator.consume()
      expect(first.batchItemFailures).toHaveLength(1)
      expect(
        (await message(published.metadata.messageId))?.failed_at,
      ).not.toBeNull()
      queue.records.forEach(record => {
        record.visibleAt = 0
      })
      const second = await orchestrator.consume()
      expect(second.batchItemFailures).toHaveLength(0)
      expect(queue.inflightCount()).toBe(0)
    })

    it('dead-letters after the attempt budget is exhausted', async () => {
      const { orchestrator, queue } = setup()
      const published = await orchestrator.publishMessage({
        payload: { n: 1 },
        type: 'test/always-retry',
      })
      for (let i = 0; i < 5; i += 1) {
        await execute(
          db,
          sql`
            UPDATE queue_message
            SET delay_until_timestamp = NOW() - INTERVAL '1 second'
            WHERE id = ${published.metadata.messageId}::uuid
          `,
        )
        await orchestrator.sweep()
        queue.records.forEach(record => {
          record.visibleAt = 0
        })
        await orchestrator.consume()
      }
      const row = await message(published.metadata.messageId)
      expect(row?.failed_at).not.toBeNull()
      expect(row?.metadata_attempts).toBe(5)
      expect(row?.subtree_completed_at).toBeNull()
    })

    it('keeps a delay longer than fifteen minutes undispatched for the sweeper', async () => {
      const { orchestrator, queue } = setup()
      const published = await orchestrator.publishMessage(
        { payload: { n: 1 }, type: 'test/ok' },
        { delayUntilTimestamp: new Date(Date.now() + 20 * 60 * 1000) },
      )
      const row = await message(published.metadata.messageId)
      expect(row?.dispatched_at).toBeNull()
      expect(queue.inflightCount()).toBe(0)
      await orchestrator.sweep()
      expect(
        (await message(published.metadata.messageId))?.dispatched_at,
      ).toBeNull()
    })

    it('rejects a wait that names a row in another tree', async () => {
      const { orchestrator } = setup()
      const other = await orchestrator.publishMessage({
        payload: { n: 1 },
        type: 'test/ok',
      })
      const published = await orchestrator.publishMessage({
        payload: { waitOn: other.metadata.messageId },
        type: 'test/cross-wait',
      })
      await orchestrator.consume()
      const row = await message(published.metadata.messageId)
      expect(row?.failed_at ?? row?.metadata_attempts).toBeTruthy()
      expect(
        await rows(sql`
          SELECT id FROM queue_message
          WHERE delay_until_completed = ${other.metadata.messageId}::uuid
        `),
      ).toHaveLength(0)
    })
  })
})
