import { type SQL, sql } from 'drizzle-orm'

export type SqlClient = {
  $raw: (query: SQL) => Promise<{ rows: unknown[] }>
  $executeRaw: (query: SQL) => Promise<{ rowsAffected: number }>
  transaction: <T>(fn: (tx: SqlClient) => Promise<T>) => Promise<T>
  afterCommit: (callback: () => void | Promise<void>) => void
  rollback?: (reason?: string) => never
}

export const raw = async <T>(client: SqlClient, query: SQL) => {
  const result = await client.$raw(query)
  return result.rows as T[]
}

export const execute = async (client: SqlClient, query: SQL) => {
  const result = await client.$executeRaw(query)
  return result.rowsAffected
}

export const pgTextArray = (values: string[]) =>
  `{${values
    .map(value => `"${value.replaceAll('\\', '\\\\').replaceAll('"', '\\"')}"`)
    .join(',')}}`

export { sql }
