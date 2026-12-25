import { raw, type SqlClient, sql } from './sql'

export type BlobHead = { contentType: string; size: number }

export class DuplicatePublishSignal extends Error {
  constructor() {
    super('duplicate publish')
    this.name = 'DuplicatePublishSignal'
  }
}

export const createBlobStore = (db: SqlClient) => {
  const objects = new Map<string, { bytes: Uint8Array; contentType: string }>()
  const pendingPuts = new Map<string, string>()

  const store = {
    async adopt(
      key: string,
      bind: (key: string, head: BlobHead) => Promise<void>,
      tx: SqlClient,
    ) {
      const head = await store.metadata(key)
      await tx.transaction(async nested => {
        await bind(key, head)
        await nested.$executeRaw(sql`
          UPDATE blob
          SET state = 'COMMITTED',
              content_type = ${head.contentType},
              size_bytes = ${head.size},
              committed_at = COALESCE(committed_at, NOW())
          WHERE id = ${key}
        `)
      })
    },
    async blobRow(client: SqlClient, key: string) {
      const rows = await raw<{
        id: string
        state: string
        durability: string
      }>(client, sql`SELECT id, state, durability FROM blob WHERE id = ${key}`)
      return rows[0] ?? null
    },
    async metadata(key: string): Promise<BlobHead> {
      const object = objects.get(key)
      if (!object) {
        throw new Error('blob missing')
      }
      return { contentType: object.contentType, size: object.bytes.byteLength }
    },
    objects,
    async presign(key: string, opts: { operation: 'WRITE' | 'READ' }) {
      if (opts.operation === 'WRITE') {
        const durability = key.startsWith('LARGE_QUEUE_PAYLOADS/')
          ? 'EPHEMERAL'
          : 'DURABLE'
        const deleteAfter =
          durability === 'EPHEMERAL'
            ? new Date(Date.now() + 15 * 24 * 3600 * 1000).toISOString()
            : null
        await db.$executeRaw(sql`
          INSERT INTO blob (id, state, durability, delete_after)
          VALUES (${key}, 'PENDING', ${durability}, ${deleteAfter}::timestamptz)
        `)
        const token = crypto.randomUUID()
        pendingPuts.set(token, key)
        return `memory://put/${token}`
      }
      return `memory://get/${key}`
    },
    async put(
      url: string,
      bytes: Uint8Array,
      contentType: string,
      ifNoneMatch?: string,
    ) {
      const token = url.replace('memory://put/', '')
      const key = pendingPuts.get(token)
      if (!key) {
        throw new Error('unknown presign token')
      }
      if (ifNoneMatch === '*' && objects.has(key)) {
        throw new Error('412 Precondition Failed')
      }
      objects.set(key, { bytes, contentType })
      return { ok: true as const }
    },
    async read(key: string) {
      const object = objects.get(key)
      if (!object) {
        throw new Error('blob missing')
      }
      return object.bytes
    },
  }

  return store
}

export type BlobStore = ReturnType<typeof createBlobStore>
