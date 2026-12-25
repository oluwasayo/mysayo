export type QueueBody = {
  type: string
  payload: unknown
  scope: Record<string, unknown>
  metadata: {
    messageId: string
    rootMessageId: string
    parentMessageId?: string
    publishChain: string[]
    attempts: number
    timestamp: string
  }
}

export type ReceivedRecord = {
  messageId: string
  receipt: string
  body: QueueBody | string
  receiveCount: number
}

export type QueueRecord = {
  id: string
  body: QueueBody | string
  visibleAt: number
  receipt: string | null
  receiptIssuedAt: number | null
  receiveCount: number
  deleted: boolean
}

export class MemoryQueue {
  readonly records: QueueRecord[] = []
  readonly receipts = new Map<string, QueueRecord>()
  visibilityMs: number
  expiredReceiptsMayDelete: boolean
  failNextSend = false
  failNextDelete = false
  now: () => number

  constructor(options?: {
    visibilityMs?: number
    expiredReceiptsMayDelete?: boolean
    now?: () => number
  }) {
    this.visibilityMs = options?.visibilityMs ?? 30_000
    this.expiredReceiptsMayDelete = options?.expiredReceiptsMayDelete ?? true
    this.now = options?.now ?? Date.now
  }

  send(body: QueueBody | string, delayMs = 0) {
    if (this.failNextSend) {
      this.failNextSend = false
      throw new Error('SQS send failed')
    }
    const record: QueueRecord = {
      body,
      deleted: false,
      id: crypto.randomUUID(),
      receipt: null,
      receiptIssuedAt: null,
      receiveCount: 0,
      visibleAt: this.now() + delayMs,
    }
    this.records.push(record)
    return record
  }

  receive(max = 10) {
    const now = this.now()
    const visible = this.records.filter(
      record => !record.deleted && record.visibleAt <= now,
    )
    return visible.slice(0, max).map(record => this.deliver(record, now))
  }

  redeliver(record: QueueRecord) {
    return this.deliver(record, this.now())
  }

  delete(receipt: string) {
    if (this.failNextDelete) {
      this.failNextDelete = false
      throw new Error('SQS delete failed')
    }
    const record = this.receipts.get(receipt)
    if (!record) {
      if (!this.expiredReceiptsMayDelete) {
        throw new Error('receipt expired')
      }
      return false
    }
    const expired =
      record.receipt !== receipt ||
      (record.receiptIssuedAt !== null &&
        this.now() - record.receiptIssuedAt >= this.visibilityMs)
    if (expired && !this.expiredReceiptsMayDelete) {
      throw new Error('receipt expired')
    }
    record.deleted = true
    return true
  }

  changeVisibility(receipt: string, visibilityMs: number) {
    const record = this.receipts.get(receipt)
    if (!record || record.deleted) {
      return
    }
    record.visibleAt = this.now() + visibilityMs
  }

  expireCurrentReceipt(record: QueueRecord) {
    record.visibleAt = this.now()
    if (record.receiptIssuedAt !== null) {
      record.receiptIssuedAt = this.now() - this.visibilityMs
    }
  }

  inflightCount() {
    return this.records.filter(record => !record.deleted).length
  }

  private deliver(record: QueueRecord, now: number): ReceivedRecord {
    record.receiveCount += 1
    record.receipt = crypto.randomUUID()
    record.receiptIssuedAt = now
    record.visibleAt = now + this.visibilityMs
    this.receipts.set(record.receipt, record)
    return {
      body: record.body,
      messageId: record.id,
      receipt: record.receipt,
      receiveCount: record.receiveCount,
    }
  }
}
