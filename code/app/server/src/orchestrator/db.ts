import { AsyncLocalStorage } from 'node:async_hooks'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { better } from 'better-drizzle'
import { defineRelations } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/node-postgres'
import { pgTable, text } from 'drizzle-orm/pg-core'
import pg from 'pg'
import type { SqlClient } from './sql'

const schema = {
  queueMessage: pgTable('queue_message', { id: text('id') }),
}

const relations = defineRelations(schema)

type Store = {
  tx: SqlClient
  handling: HandlingContext | null
}

export type HandlingContext = {
  messageId: string
  rootMessageId: string
  ingressMessageId: string
  hasOutboxRow: boolean
  claimToken: string | null
  publishChain: string[]
}

const als = new AsyncLocalStorage<Store>()

export type OrchestratorDb = {
  pool: pg.Pool
  client: SqlClient
  close: () => Promise<void>
}

export const connectOrchestratorDb = async (connectionString: string) => {
  const pool = new pg.Pool({ connectionString, max: 10 })
  const db = drizzle({ client: pool, relations })
  const client = better(db) as unknown as SqlClient
  const schemaSql = await readFile(
    path.join(import.meta.dirname, 'schema.sql'),
    'utf8',
  )
  await pool.query(schemaSql)
  return {
    client,
    close: async () => {
      await pool.end()
    },
    pool,
  } satisfies OrchestratorDb
}

export const currentTransaction = (root: SqlClient) =>
  als.getStore()?.tx ?? root

export const currentHandling = () => als.getStore()?.handling ?? null

const unwrap = (error: unknown) => {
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

export const transactional = async <T>(
  root: SqlClient,
  fn: () => Promise<T>,
) => {
  const current = als.getStore()
  if (current) {
    return fn()
  }
  try {
    return await root.transaction(tx => als.run({ handling: null, tx }, fn))
  } catch (error) {
    throw unwrap(error)
  }
}

export const withSavepoint = async <T>(fn: () => Promise<T>) => {
  const current = als.getStore()
  if (!current) {
    throw new Error('savepoint requires an open transaction')
  }
  try {
    return await current.tx.transaction(tx =>
      als.run({ handling: current.handling, tx }, fn),
    )
  } catch (error) {
    throw unwrap(error)
  }
}

export const runWithHandling = async <T>(
  handling: HandlingContext,
  fn: () => Promise<T>,
) => {
  const current = als.getStore()
  if (!current) {
    return als.run({ handling, tx: undefined as unknown as SqlClient }, fn)
  }
  return als.run({ handling, tx: current.tx }, fn)
}

export const resetSchema = async (pool: pg.Pool) => {
  await pool.query(`
    DROP TABLE IF EXISTS idempotency, queue_message, blob, brief CASCADE
  `)
  const schemaSql = await readFile(
    path.join(import.meta.dirname, 'schema.sql'),
    'utf8',
  )
  await pool.query(schemaSql)
}
