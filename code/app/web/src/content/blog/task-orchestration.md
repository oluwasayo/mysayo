---

title: 'Task Orchestration: A Tree of Tasks'
description: 'Why durable task orchestration exists: when the thinking loop moves from the human to the server, request/response stops being enough.'
slug: task-orchestration
pubDate: 2026-12-13
draft: false
tags:

- ARCHITECTURE
- BACKEND
- DISTRIBUTED_SYSTEMS
- LAMBDA
- POSTGRES
- SQS

---

For most of the history of the web, a request was a conversation turn and a response was the end of the thought. The browser sent a form. The server inserted a database row, maybe sent an email, and returned HTML or JSON. If anything took longer than a few seconds, we pretended it didn't: a spinner, a "we'll email you," a cron that ran overnight. The interesting loop (decide, act, observe, decide again) lived in a person's head: the user filled the next field, clicked the next button, supplied the next prompt. The server was an executor; the person was the agent.

<figure class="work-diagram">
<svg viewBox="0 0 720 340" role="img" aria-labelledby="d1-title d1-desc">
<title id="d1-title">Human-in-the-loop orchestration</title>
<desc id="d1-desc">A person makes three separate requests: open a page, save a file, send a link. Each response returns to the person, who chooses the next request. The server answers each call and keeps nothing between them.</desc>
<defs><filter id="rgh-w1" x="-5%" y="-5%" width="110%" height="110%"><feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="2" seed="3" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="2.5"/></filter></defs>
<g class="d-ink" filter="url(#rgh-w1)">
<rect class="d-fill" x="28" y="36" width="188" height="52"/>
<rect class="d-fill" x="28" y="144" width="188" height="52"/>
<rect class="d-fill" x="28" y="252" width="188" height="52"/>
<rect class="d-fill" x="504" y="36" width="188" height="52"/>
<rect class="d-fill" x="504" y="144" width="188" height="52"/>
<rect class="d-fill" x="504" y="252" width="188" height="52"/>
<path d="M216 62 C 320 50 400 50 502 62"/>
<path d="M502 62 l -11 -4 m 11 4 l -11 5"/>
<path d="M216 170 C 320 158 400 158 502 170"/>
<path d="M502 170 l -11 -4 m 11 4 l -11 5"/>
<path d="M216 278 C 320 266 400 266 502 278"/>
<path d="M502 278 l -11 -4 m 11 4 l -11 5"/>
<path d="M504 78 C 420 108 300 140 218 158"/>
<path d="M218 158 l 12 -2 m -12 2 l 8 9"/>
<path d="M504 186 C 420 216 300 248 218 266"/>
<path d="M218 266 l 12 -2 m -12 2 l 8 9"/>
</g>
<text x="28" y="24" class="d-t-label">human</text>
<text x="44" y="68">open this page</text>
<text x="44" y="176">save this file</text>
<text x="44" y="284">send this link</text>
<text x="504" y="24" class="d-t-label">server</text>
<text x="520" y="68">returns it</text>
<text x="520" y="176">stores it</text>
<text x="520" y="284">accepts it</text>
<text x="520" y="118" class="d-t-muted">forgets</text>
<text x="520" y="226" class="d-t-muted">forgets</text>
<text x="300" y="48" class="d-t-muted">request</text>
<text x="300" y="128" class="d-t-muted">next step</text>
</svg>
<figcaption>The person carries the plan from one turn to the next. The server answers the call in front of it and keeps nothing.</figcaption>
</figure>

That split is dissolving. Products now fetch a dozen sources, summarize each in parallel, wait on an external model, stitch a report, notify a teammate, and retry a step that timed out, all without a human driving the workflow. Coding agents open pull requests. Support agents handle tickets. Background work fans out into smaller pieces of work, each of which potentially also fans out, and so forth, forming trees that take minutes, hours, or even days. The interface still looks like request/response at the boundary, but the thinking and looping have moved onto the server.

Let's take the production of a research report on a topic as our running example. A person browsed the internet, downloaded materials from the sources worth keeping, distilled them into a document, then uploaded that document and shared it. Those steps lived in the person's head between short requests: open this page, save this file, write this section, send this link. Once an agent produces the report, the same plan has to live somewhere a process can crash and resume.

<figure class="work-diagram">
<svg viewBox="0 0 720 320" role="img" aria-labelledby="d2-title d2-desc">
<title id="d2-title">Server-side orchestration as a tree</title>
<desc id="d2-desc">A root task fans out into parallel source fetches, then fans in to a synthesize step, then a notify step.</desc>
<defs><filter id="rgh-w2" x="-5%" y="-5%" width="110%" height="110%"><feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="2" seed="11" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="2.5"/></filter></defs>
<g class="d-ink" filter="url(#rgh-w2)">
<rect class="d-fill" x="280" y="20" width="160" height="44"/>
<rect class="d-fill" x="40" y="120" width="140" height="44"/>
<rect class="d-fill" x="220" y="120" width="140" height="44"/>
<rect class="d-fill" x="400" y="120" width="140" height="44"/>
<rect class="d-fill" x="580" y="120" width="120" height="44"/>
<rect class="d-fill" x="250" y="220" width="220" height="44"/>
<rect class="d-dash" x="250" y="280" width="220" height="36"/>
<path d="M360 64 L 110 120"/>
<path d="M110 120 l 10.5 -8.0 m -10.5 8.0 l 12.9 2.7"/>
<path d="M360 64 L 290 120"/>
<path d="M290 120 l 5.9 -11.8 m -5.9 11.8 l 12.8 -3.2"/>
<path d="M360 64 L 470 120"/>
<path d="M470 120 l -13.2 -0.5 m 13.2 0.5 l -8.2 -10.3"/>
<path d="M360 64 L 640 120"/>
<path d="M640 120 l -12.8 3.0 m 12.8 -3.0 l -10.7 -7.7"/>
<path d="M110 164 L 300 220"/>
<path d="M300 220 l -13.1 1.9 m 13.1 -1.9 l -10.0 -8.7"/>
<path d="M290 164 L 340 220"/>
<path d="M340 220 l -12.1 -5.3 m 12.1 5.3 l -3.9 -12.6"/>
<path d="M470 164 L 380 220"/>
<path d="M380 220 l 7.3 -11.0 m -7.3 11.0 l 13.1 -1.7"/>
<path d="M640 164 L 420 220"/>
<path d="M420 220 l 10.3 -8.3 m -10.3 8.3 l 13.0 2.4"/>
<path d="M360 264 L 360 280"/>
<path d="M360 280 l -4.5 -9.0 m 4.5 9.0 l 4.5 -9.0"/>
</g>
<text x="304" y="48" class="d-t-accent">brief/compile</text>
<text x="58" y="148">source A</text>
<text x="238" y="148">source B</text>
<text x="418" y="148">source C</text>
<text x="598" y="148">source N</text>
<text x="278" y="248" class="d-t-accent">synthesize (fan-in)</text>
<text x="300" y="304" class="d-t-muted">notify / share</text>
</svg>
<figcaption>A root brief/compile fans out into parallel source fetches, then fans in to synthesize, then notify.</figcaption>
</figure>

Just as files deserved a [blob primitive](/writing/everything-is-a-blob), asynchronous work deserves an infrastructural one: a small abstraction for publishing typed tasks, surviving retries, joining fan-outs, and monitoring failures. I've built and operated a system very close to the one described here in production, so this isn't hypothetical. Shoutout to my former employer whose internal task engine inspired what I'm describing, and theirs is more sophisticated in plenty of ways. That said, this essay is about how I reason about the design from first principles.

<aside class="callout">

One note before we start: the examples use SQS for the work queue, Lambda for consumers, Postgres for control-plane state, S3 for oversized payloads, EventBridge for scheduled release, Terraform for infrastructure, TypeScript with Zod for contracts, and [better-drizzle](https://better-drizzle.com/docs/advanced/transactions) `afterCommit` for the send that follows a commit. None of those choices are essential. Any durable queue with visibility timeouts, any worker runtime with bounded concurrency, any relational database, any object store, any scheduler, any typed schema library, and any transaction client that runs callbacks after the outermost commit can sit behind the same ideas.

</aside>

What follows is fourteen acts. Each one starts from a failure the previous design still has, and adds the smallest piece that closes it. The requirements (survive the process, join a fan-out, stay operable, test the real path) show up when the brief breaks.

## Act I: do the work in the request

Start with the simplest possible implementation. Compile the brief inside the HTTP handler:

```ts
app.post('/briefs', async (req, res) => {
  const brief = await createBrief(req.body)
  await fetchAllSources(brief) // Minutes.
  await synthesizeBrief(brief) // More minutes.
  await notifyStakeholders(brief)
  res.json({ ok: true })
})
```

The load balancer times out. The client retries and you repeat the same work multiple times. A deploy crashes the process halfway through: maybe the sources are fetched and synthesize never runs, with no checkpoint to resume from. There is no DLQ, only logs, if you are lucky. When a person drove the loop, at least somebody noticed; here nobody does.

Request/response is still the right pattern for "read this row" and "save this form." It is the wrong one for "keep thinking until the brief is done," because the unit of work has outlived the request.

## Act II: reply, and leave a promise running

The first instinct is to just stop awaiting:

```ts
app.post('/briefs', async (req, res) => {
  const brief = await createBrief(req.body)

  // No queue, no await: respond now, work "later".
  void compileBrief(brief)
    .catch(error => log.error('compile failed', error))

  res
    .status(202)
    .json({ briefId: brief.id })
})
```

A floating promise, or a `setTimeout`, a `queueMicrotask`, an `EventEmitter` in a corner of the codebase. It works in demos because a warm dev server finishes the work every time.

In production the work exists only in one process's memory. A deploy rotates the container mid-compile and the brief silently never finishes; an autoscaler scaling in does the same. On serverless it's worse: Lambda freezes the execution environment as soon as the handler returns, so the floating promise may never run at all. There is no durability, because the intent to work is lost when the process crashes. There is no idempotency, so the user clicks again and you compile twice. There is no observability: no depth to graph, no age to alarm on, no retry budget, no record that work was ever owed. Act I at least failed inside the request, where someone was watching; this fails after the response, where nobody is.

The requirement this crash forces: **persist the intent somewhere that outlives the process**, then return.

## Act III: accept the command, then queue the job

```ts
app.post('/briefs', async (req, res) => {
  const brief = await createBrief(req.body)

  await sqs.send(
    new SendMessageCommand({
      QueueUrl: briefsQueueUrl,
      MessageBody: JSON.stringify({ briefId: brief.id }),
    }),
  )

  res
    .status(202)
    .location(`/briefs/${brief.id}`)
    .json({ briefId: brief.id })
})
```

That call resolves when SQS accepts the message, not when a consumer has handled it. The `202` states the new contract: **the HTTP request is no longer the unit of work.** The `Location` header gives the caller a status URL to poll; if the message is later lost, that status page is how you learn the brief is stuck in "pending," not the HTTP response.

The brief and the queue are still two commits. But what if the process crashes after the row lands and before SQS accepts anything? Nobody will compile that brief. And what if the send happens first, so a worker runs before the write is visible, or after it rolls back, or against a record still in the old state? A third gap sits with the client: SQS can accept the message and the `202` can still fail to arrive, so a retry creates a second brief unless create is idempotent on a client key. The state now lives in the client, the web server, the database, the queue, and the worker.

<details class="callout">
<summary>Alternative: keep the queue in Postgres</summary>

A `jobs` table with `SKIP LOCKED` is a legitimate broker. Enqueue can share a transaction with "create the brief," which eliminates the "row committed, message lost" window above. For many products that is enough.

What pushed me off a pure Postgres queue: worker fleets that poll, visibility semantics you end up reimplementing, and the way a burst of fetch jobs turns into a connection and lock storm next to OLTP traffic. A managed queue absorbs the delivery spikes. Workers stop dequeuing from Postgres, and visibility stays with the broker. Postgres still holds the _control plane_: the state that needs queries and transactions. The hybrid solution does not fully resolve this problem. The intent rows, the claims, and the joins still write next to the brief. That is the price of durability guarantees when coordinating distributed writes.

</details>

SQS gives you a queue, a consumer, a visibility timeout, and a redrive policy. In Terraform it looks roughly like this:

```hcl
resource "aws_sqs_queue" "main_dlq" {
  name                       = "${var.project}-${var.environment}-sqs-main-dlq"
  message_retention_seconds  = 1209600 # 14 days, longer than the source queue
  max_message_size           = 1048576
  sqs_managed_sse_enabled    = true
}

resource "aws_sqs_queue" "main" {
  name                       = "${var.project}-${var.environment}-sqs-main-queue"
  max_message_size           = 1048576
  message_retention_seconds  = 345600 # 4 days; age carries into the DLQ, so keep the source shorter
  visibility_timeout_seconds = 5400 # 6x the function timeout, per AWS guidance for Lambda sources
  receive_wait_time_seconds  = 20 # Long polling.
  sqs_managed_sse_enabled    = true

  redrive_policy = jsonencode({
    deadLetterTargetArn = aws_sqs_queue.main_dlq.arn
    maxReceiveCount     = var.sqs_max_receive_count
  })
}
```

Wire Lambda with an event source mapping, reserved concurrency, and permission to receive/delete/send:

```hcl
resource "aws_lambda_function" "queue_handler" {
  function_name                  = "${var.project}-${var.environment}-queue-handler"
  role                           = aws_iam_role.lambda_queue_handler.arn
  runtime                        = "nodejs24.x"
  timeout                        = 900
  memory_size                    = 2048
  reserved_concurrent_executions = 300
  # . . .
}

resource "aws_lambda_event_source_mapping" "queue_handler_trigger" {
  event_source_arn        = aws_sqs_queue.main.arn
  function_name           = aws_lambda_function.queue_handler.arn
  batch_size              = 10
  function_response_types = ["ReportBatchItemFailures"]

  scaling_config {
    maximum_concurrency = 300
  }
}

# Handlers publish children back onto the same queue on purpose.
resource "aws_lambda_function_recursion_config" "queue_handler" {
  function_name  = aws_lambda_function.queue_handler.function_name
  recursive_loop = "Allow"
}
```

Allowing recursion switches off Lambda's own loop detector. But what if a handler publishes a child that publishes a child, and a bug never stops? Something on the publish path has to cap the depth, or the loop runs until the account throttles.

Basic monitoring is not optional. Depth tells you about backlog. Age of the oldest message tells you about stuck work. DLQ depth tells you about poison:

```hcl
resource "aws_cloudwatch_metric_alarm" "dlq_messages" {
  alarm_name          = "${var.project}-${var.environment}-dlq-messages"
  namespace           = "AWS/SQS"
  metric_name         = "ApproximateNumberOfMessagesVisible"
  comparison_operator = "GreaterThanThreshold"
  threshold           = 0
  period              = 300
  evaluation_periods  = 1
  statistic           = "Maximum" # Any non-zero sample. Average can smear a blip toward 0.
  dimensions          = { QueueName = aws_sqs_queue.main_dlq.name }
}

resource "aws_cloudwatch_metric_alarm" "main_queue_depth" {
  alarm_name          = "${var.project}-${var.environment}-main-queue-depth"
  namespace           = "AWS/SQS"
  metric_name         = "ApproximateNumberOfMessagesVisible"
  comparison_operator = "GreaterThanThreshold"
  threshold           = var.sqs_queue_depth_threshold
  period              = 300
  evaluation_periods  = 2
  statistic           = "Maximum" # Catch spikes. Use Average only if you mean sustained backlog.
  dimensions          = { QueueName = aws_sqs_queue.main.name }
}

resource "aws_cloudwatch_metric_alarm" "main_queue_age" {
  alarm_name          = "${var.project}-${var.environment}-main-queue-age"
  namespace           = "AWS/SQS"
  metric_name         = "ApproximateAgeOfOldestMessage"
  comparison_operator = "GreaterThanThreshold"
  threshold           = var.sqs_queue_age_threshold
  period              = 300
  evaluation_periods  = 2
  statistic           = "Maximum" # Each sample is already oldest-age. Average masks a stuck message.
  dimensions          = { QueueName = aws_sqs_queue.main.name }
}
```

At this point you have distributed delivery, but not yet a system. Visibility timeouts misaligned with handler timeouts double-execute work. Partial batch failures need `ReportBatchItemFailures` enabled on the mapping _and_ an explicit `batchItemFailures` response keyed by the SQS record's `messageId`, or one bad record retries the whole batch. Hit the reserved-concurrency or account concurrency ceiling and messages age in the queue while looking "stuck" even though nothing is poisoned. Leave a message longer than retention and SQS deletes it with no handler ever seeing it. Allowing recursion without a depth guard turns a bug into a self-amplifying publish loop until you hit cost or throttling. A burst of Lambdas each open a database connection, and the primary's connection limit becomes the fuse. Fairness between tenants is something you must opt into, and priority does not exist at all. And every producer is still inventing its own JSON structure.

<figure class="work-diagram">
<svg viewBox="0 0 720 220" role="img" aria-labelledby="d3-title d3-desc">
<title id="d3-title">Publish path from API to worker</title>
<desc id="d3-desc">API publishes to SQS; Lambda consumes via event source mapping; workers talk to Postgres.</desc>
<defs><filter id="rgh-w3" x="-5%" y="-5%" width="110%" height="110%"><feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="2" seed="5" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="2.5"/></filter></defs>
<g class="d-ink" filter="url(#rgh-w3)">
<rect class="d-fill" x="40" y="70" width="130" height="70"/>
<rect class="d-fill" x="210" y="70" width="130" height="70"/>
<rect class="d-fill" x="380" y="70" width="140" height="70"/>
<rect class="d-fill" x="560" y="70" width="120" height="70"/>
<path d="M170 105 L 206 105"/>
<path d="M206 105 l -8 -5 m 8 5 l -8 5"/>
<path d="M340 105 L 376 105"/>
<path d="M376 105 l -8 -5 m 8 5 l -8 5"/>
<path d="M520 105 L 556 105"/>
<path d="M556 105 l -8 -5 m 8 5 l -8 5"/>
</g>
<text x="56" y="100">API</text>
<text x="56" y="124" class="d-t-muted">202 + publish</text>
<text x="226" y="100">SQS</text>
<text x="226" y="124" class="d-t-muted">visibility</text>
<text x="396" y="100">Lambda</text>
<text x="396" y="124" class="d-t-muted">batch ≤10</text>
<text x="580" y="100">RDS</text>
<text x="578" y="124" class="d-t-muted">OLTP</text>
</svg>
<figcaption>Delivery is SQS. Authority and control-plane state stay in Postgres.</figcaption>
</figure>

Six months of "just use SQS" usually looks like five slightly different retry helpers, three notions of a dead letter, payloads that are `Record<string, unknown>`, no parent pointers when a child fails, and a Slack thread titled _"did synthesize ever run?"_

## Act IV: record the intent, then send

SQS cannot join a Postgres transaction. If you commit the brief and then publish, a deploy in between leaves a row nobody will compile. If you publish and then commit, a worker can run before the write is visible, or after it has rolled back. A missing row is bad enough: the handler throws, retries, or dead-letters. The poisonous case is an update. The worker reads the record in the old state and acts on it: a "payment received" email goes out while the row still says awaiting payment, or the update never lands and the email still went. What can commit with the brief is the intent to send.

```ts
app.post('/briefs', async (req, res) => {
  const brief = await db.transaction(async () => {
    const created = await createBrief(req.body)

    await publishMessage({
      type: 'brief/compile',
      payload: { briefId: created.id },
    })

    return created
  })

  res
    .status(202)
    .location(`/briefs/${brief.id}`)
    .json({ briefId: brief.id })
})
```

`publishMessage` inserts a `queue_message` row on that transaction — the envelope, the payload, `dispatched_at` null — and registers the SQS send for after the commit. This makes `queue_message` an outbox. The business write and the outbox insert share one transaction. A later throw rolls both back, and the send never runs. When `db.transaction` resolves, the brief and the intent are durable and the SQS send has been attempted. The `202` means that. If the send failed, the row is still there, undispatched, for a later retry.

`db` is a [better-drizzle](https://better-drizzle.com/docs/advanced/transactions) client. `db.transaction` binds a CLS transaction, so `currentTransaction()` is that client for the rest of the transaction body:

```ts
const publishMessage = async (message: PublishableMessage) => {
  const tx = currentTransaction()
  const enriched = enrichPublishableMessage(message)

  // Same transaction as the brief. A second connection would commit
  // this row on its own, before the brief is visible or after it rolls back.
  await insertMessage(tx, enriched)

  tx.afterCommit(() => dispatchIfReady(enriched.metadata.messageId))
  return enriched
}
```

`afterCommit` runs when the outermost transaction commits. Register the send on that ambient transaction. A nested `tx.transaction` is a savepoint, and its `afterCommit` is not documented to wait for the outer commit. The transaction promise waits for those hooks. If one throws, the rows stay committed. On Lambda, where the runtime freezes when the handler returns, that wait is what ensures the SQS send actually runs. A send left scheduled is the floating promise from Act II.

```ts
const dispatchIfReady = async (messageId: string) => {
  // Undispatched, claim free, and ready.
  const claimed = await claimReadyUndispatched(messageId)
  if (!claimed) return

  try {
    await sendMessageToQueue(reconstruct(claimed))
    await markDispatched(messageId, claimed.claimToken)
  } catch (error) {
    log.error({ error, messageId }, 'dispatch failed; cron will retry')
  }
}
```

Claim, send, then mark, and the mark has to present the claim token. The claim is `FOR UPDATE SKIP LOCKED`: the row is undispatched, ready, and any previous claim is old enough to treat as abandoned. Ready means the row is not waiting. A second copy can also land on the queue. A timeout can mean SQS already accepted, so a later claim sends again. What stops the handler from doing the work twice?

If you mark `dispatched_at` before the send, the row looks finished and SQS never accepted it, so the sweeper will not send it. If the send fails and the row stays undispatched, a client that missed the `202` retries and creates a second brief beside the row a later sweep will still send. A failed send keeps the claim until it expires, which holds the duplicate off the hot path until the lease is over. The `catch` does not rethrow. The brief has already committed.

The hook is how a healthy process gets the message onto SQS quickly. A cron is how a crashed process does: rows that are ready and still unsent. That cron is the sweeper. An expired dispatch lease is the same predicate: undispatched, claim free, and ready. Commit can succeed and the runtime can crash before `afterCommit`, during the send, or after SQS accepts and before the mark. The row is already durable. The sweeper claims those rows and calls `dispatchIfReady`. Alarm on the age of `dispatched_at is null`.

Those claims and inserts share the brief's database. A managed queue absorbed the poll storm; this table is the remaining lock traffic next to OLTP.

<details class="callout">
<summary>When the outbox is the wrong tool</summary>

Not every path to the queue is coordinating a business write with a send. A webhook ingress for example might have only one write: accept the payload and put it on SQS. There is no business row to keep in sync, and no distributed commit for the outbox to protect. If that single SQS send fails, fail the request and let the caller retry with its own backoff.

For that path, skip `queue_message`. Publish straight to SQS. Let the worker run handlers for bodies that have no matching row. Keep that ingress Lambda off the database: tests that refuse to load the DB module, and an IAM role with no RDS access, so a regression cannot quietly put OLTP back on the hot path. You give up the sweeper, the handler lease, lineage, and fan-in for those messages. You keep availability when an unmanaged burst would otherwise crush the primary database. Use it only where coordinated durability is not needed.

</details>

But what if the send should wait until a time that has not arrived yet?

<figure class="work-diagram">
<svg viewBox="0 0 720 320" role="img" aria-labelledby="d6-title d6-desc">
<title id="d6-title">One transaction, three outcomes</title>
<desc id="d6-desc">The brief and the queue message commit together. If the process crashes before commit, both rows roll back. If the hook runs, it sends to SQS and marks the row. If the process crashes after commit, a cron sends the unsent row.</desc>
<defs><filter id="rgh-w6" x="-5%" y="-5%" width="110%" height="110%"><feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="2" seed="21" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="2.5"/></filter></defs>
<g class="d-ink" filter="url(#rgh-w6)">
<rect class="d-fill" x="230" y="28" width="260" height="100"/>
<rect class="d-fill" x="28" y="196" width="196" height="100"/>
<rect class="d-fill" x="262" y="196" width="196" height="100"/>
<rect class="d-fill" x="496" y="196" width="196" height="100"/>
<path d="M300 128 L 126 196"/>
<path d="M126 196 l 11 -4 m -11 4 l 3 -12"/>
<path class="d-accent d-thick" d="M360 128 L 360 196"/>
<path class="d-accent d-thick" d="M360 196 l -6 -11 m 6 11 l 6 -11"/>
<path d="M420 128 L 594 196"/>
<path d="M594 196 l -11 -4 m 11 4 l -3 -12"/>
</g>
<text x="246" y="18" class="d-t-label">one transaction</text>
<text x="248" y="62">brief row</text>
<text x="248" y="90">queue_message</text>
<text x="248" y="114" class="d-t-muted">commit together</text>
<text x="36" y="184" class="d-t-label">crash first</text>
<text x="44" y="230">rollback</text>
<text x="44" y="258">both rows gone</text>
<text x="44" y="282" class="d-t-muted">nothing owed</text>
<text x="300" y="184" class="d-t-label">hook</text>
<text x="278" y="230" class="d-t-accent">send to SQS</text>
<text x="278" y="258">then mark</text>
<text x="278" y="282" class="d-t-muted">fast path</text>
<text x="504" y="184" class="d-t-label">crash after</text>
<text x="512" y="230">row still unsent</text>
<text x="512" y="258">cron sends</text>
<text x="512" y="282" class="d-t-muted">sweeper</text>
</svg>
<figcaption>One commit, three endings. The hook sends when the process survives. The cron sends when it does not. A crash before commit leaves nothing to send.</figcaption>
</figure>

The send runs after the connection is back in the pool, so the round trip does not hold the brief's locks. The cost is one insert on the transaction you already opened.

Called with no transaction open, `publishMessage` starts one around its own row. That is enough for a script. That transaction only covers the outbox insert. It cannot join a brief write that has already committed.

## Act V: strongly type the message

The smallest high-leverage move is to stop treating queue bodies as anonymous JSON. A message has a **type**, a **payload schema**, and an envelope the framework owns:

```ts
const BaseMessage = z.object({
  type: z.string(), // Each spec narrows this to its own literal.
  payload: z.looseObject({}), // Each spec narrows this to its own schema.
  scope: z.object({
    tenantId: z.string().optional(),
    // Other discriminators you care about for fairness,
    // blast radius, log aggregation, etc.
  }),
  metadata: z.object({
    messageId: z.uuid(),
    rootMessageId: z.uuid(),
    parentMessageId: z.uuid().optional(),
    publishChain: z.array(z.string()),
    attempts: z.int().min(1).default(1),
    timestamp: z.iso.datetime(),
  }),
})
```

`scope` is not the work; it is the partition the work belongs to. Fair queues, per-tenant concurrency, and "which customer blew up the queue" all want the same axes, so stamp them once at publish time rather than burying them in each payload schema. Producers do not fill in the rest of the envelope by hand. They publish a minimal `{ type, payload, scope? }`. The framework stamps identity (its own `messageId`, distinct from the transport-level SQS record id), parent linkage, root id, and a **publish chain** of stack-frame breadcrumbs so ops can see the call path that created a child. The chain is also the depth budget we needed once Lambda's loop detector was turned off: cap its length, and alarm when a publish hits the cap. Handlers are specs: schema plus function, optionally an idempotency key extractor:

```ts
const schema = defineMessageSchema(
  'brief/fetchSource',
  z.object({
    briefId: z.uuid(),
    sourceId: z.uuid(),
    url: z.httpUrl(),
  }),
)

export const spec = defineMessageSpec({
  schema,
  source: fileURLToPath(import.meta.url),
  idempotencyKey: ({ payload }) => `${payload.briefId}:${payload.sourceId}`,
  async handler(message) {
    // Fetch source data.
    // Write to blob storage.
  },
})
```

Two conventions carry most of the weight. First, **path equals type**: `brief/fetchSource` lives in `queue/message/brief/fetchSource.ts`, asserted at boot outside the Lambda bundle. Second, a codegen step builds a discriminated union of every publishable message so `publishMessage({ type: 'brief/compile', payload: { … } })` is checked at compile time. Wrong payload fields become compile errors instead of poison messages discovered in the DLQ.

Typing does not remove schema evolution. A payload schema you tighten today will Zod-fail messages already on the queue that were published under yesterday's schema; those become failure rows in Postgres you must decide to migrate, replay with a shim, or drop. That is also the first place a quiet failure mode shows up: the processor records the failure, deletes from SQS, and moves on, so the Act III CloudWatch alarm on the _AWS_ DLQ never fires. But what if a bad deploy parks a whole class of work in Postgres while every SQS graph stays green? Who finds out? Remove or rename a type while old bodies still sit in SQS or on an undispatched row and consumers get "unknown type" at runtime; same sink, same silence. Treat in-flight messages as part of the deploy: expand schemas before you tighten them, and keep handlers for retired types until retention and undispatched rows drain.

That is the entire producer surface for most features: one typed publish. The framework owns enrichment.

## Act VI: name the failure, then retry

At-least-once delivery is the contract that queues like SQS promise. Duplicate delivery is normal; the framework's job is to make the _kinds_ of failure explicit when the thrower knows them:

```ts
class TerminalError extends QueueError {}
class RetryableError extends QueueError {} // Optional custom delay.
```

Queue-aware handlers can throw those directly. Shared domain code should not: a service reachable from both a worker and a web request has no business importing `TerminalError`, and forcing every call site to wrap throws in framework types just leaks the queue into the wrong layer. The processor owns a **default classification** for everything that is not a `QueueError` subclass:

| Outcome                                                                 | Behavior                                                                                      |
| ----------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Success                                                                 | Delete from SQS; mark the message completed                                                   |
| `TerminalError`                                                         | Record the failure in Postgres; delete from SQS                                               |
| `RetryableError` with delay                                             | Retry with that delay + jitter; budget of N attempts                                          |
| Known non-retryable (`ZodError`, obvious poison, selected DB errors, …) | Same as `TerminalError`                                                                       |
| Everything else                                                         | Same as `RetryableError`: exponential backoff + jitter up to a cap; then record the failure   |

The allowlist of "known non-retryable" is a product decision you keep short and simple: schema failures and constraint violations that will not heal on retry are good examples. The idempotency key's unique violation is not one of them; re-read and map it to skip or `IdempotencyError`. The distinction between "this work is impossible" and "try again in 30 seconds" sounds pedantic until you have watched a misconfigured API key generate five exponential retries and a DLQ entry that should have been a `TerminalError` on the first throw. The opposite mistake is as bad: classifying an overloaded dependency as a `TerminalError` and DLQ-ing work that would have succeeded ten seconds later. Prefer explicit `QueueError` subclasses at the worker boundary when you know; otherwise throw ordinary domain errors and let the processor map them. In-progress conflicts from the next act's `idempotent` helper are one of those mapped errors: retryable, not fatal.

Error _messages_ stay fixed strings: `"Source fetch returned 404"`, not `` `Source ${url} returned ${status}` ``. Variable detail belongs in structured fields on the error (and then in `error_thrown` on the message). But what if an alert is keyed on that text? If you interpolate the URL, every brief will become its own incident.

Retry budgets also come in pairs. The envelope's `attempts` is how many times this message has been tried, starting at one on the first delivery. A budget of N means stop after attempt N, not after N retries. SQS separately counts every receive that ends without a delete toward `maxReceiveCount`. Retries in this design are republish-then-delete rather than throw-and-let-SQS-redeliver, which keeps the AWS counter at one and leaves redrive as a second line of defense rather than a competing policy. The republish bumps `attempts` and calls `dispatchIfReady` after that update commits, and the old receipt is deleted only once that send is marked, so a crash still has the receipt or the undispatched row. Without that discipline, a transient outage burns `maxReceiveCount`, the AWS DLQ fills, and you lose the structured error payload a Postgres failure row would have stored. Retries also amplify load: a dependency that is already failing gets N times the traffic from every in-flight tree, which is why backoff and concurrency caps belong in the same design.

The timeouts also have to agree with each other. Lambda refuses an event source mapping whose queue visibility timeout is shorter than the function timeout, and AWS recommends visibility of at least six times the function timeout so throttled or retried batches do not resurface mid-run. The handler's own deadline should sit just under the Lambda timeout. If visibility still expires while a handler runs, SQS redelivers, and a second invocation needs a defined conflict path. That path is the next act.

Aligned clocks still leave a harder failure mode: **the work itself does not fit in one Lambda invocation** (thirty minutes on demand since November 2026; the sample's `timeout = 900` is a budget). A soft deadline just under that limit is how you keep the failure meaningful instead of the runtime cutting the invocation off mid-flight; it does not make a forty-minute synthesize fit. Miss the wall, retry, and you burn the budget on a message that was never going to finish in one shot, then land looking like a flaky handler. The design answer is almost always to stop treating "one long function" as the unit of work: fan out into smaller typed children, checkpoint progress and publish a continuation message that resumes from stored state, or park on a vendor with a delayed retry while something else runs. If a single step truly needs hours of CPU in one process, that consumer should not be this Lambda path; move it to a long-lived worker and keep the queue contract (typed publish, retries, DLQ) in front of it. The tree exists partly so wall-clock limits become structural, not something you negotiate by raising the function timeout.

## Act VII: claim the handler, then the side effect

A sweeper retry, a visibility timeout, and a client who never saw the `202` can all deliver the same work twice. Every serious queue tutorial ends with "make your handlers idempotent." Most codebases interpret that as "try to remember." The better move is to **claim the message row before side effects**, keyed by something the feature understands:

```ts
// UPDATE queue_message. Win if completed_at is null and the lease is
// free, expired, or already ours. A worker that lost its lease
// updates zero rows.
```

The handler declares the key; the framework prefixes it with the message type so namespaces do not collide. A unique `(message_type, idempotency_key)` makes a second publish of the same operation keep the existing row. That pair names one `queue_message.id`. It is not `idempotency.id`. The claim is a lease on that row, long enough to cover the worker timeout, and `completed_at` is the done mark. Concurrent deliveries either skip (already done), wait (lease held), or proceed (won the claim), and every completion or release must present the claim token, so a worker that lost its lease cannot clobber the new owner. Key granularity is a product decision with failure modes on both sides: too coarse (one key for a whole brief) and unrelated work blocks on a false conflict; too fine (a new key every attempt) and you lose protection and double-apply side effects.

That lease is only the handler. It does not record that one email already went out while the handler is still in flight, and one handler may send an email and take a charge. Those side effects need their own guard: `idempotent(key, f)`.

```ts
class IdempotencyError extends Error {} // Lives with idempotent(), not under QueueError.

await idempotent(`brief:${briefId}:notify-email`, async () => {
  await sendEmail(...)
})
```

Its contract is three states on `key`:

| State | Behavior |
| --- | --- |
| Absent | Insert an in-progress claim, run `f`, mark `done_at` |
| Present, completed (`done_at` set) | Skip `f` (success) |
| Present, in progress (claim held, not expired) | Throw `IdempotencyError` |

A second call after success is a no-op, not an error: treating "already done" as failure creates a poison loop when SQS redelivers. `IdempotencyError` means only **in progress**. The queue processor maps that like `RetryableError`: delay and try again, do not record a failure. Prefer not burning `attempts` for it; the other caller may still finish. Web requests use the same helper and the same error without importing queue types.

How the claim becomes visible is an important design decision. There are two options:

1. **Join the ambient transaction** (or start one if none is open). The guard and `f` commit or roll back together. If `f` throws, the claim disappears and the next caller is free. Postgres will not let other sessions dirty-read that uncommitted row: a concurrent `idempotent` on the same key **blocks** on the unique index until you commit or roll back. There is no `IdempotencyError` mid-flight, only a wait. A crash before commit rolls the claim back; nothing to heal. The cost is holding the business connection for the whole of `f`. That is fine for a short DB-only body. It is a poor choice for slower operations like remote network calls: you pin a pooled DB connection and turn a slow operation into connection exhaustion.

2. **Commit the guard on its own session.** Postgres has no autonomous transaction on one connection. For the claim (and later `done_at`) to commit irrespective of the ambient business transaction, `idempotent` must use a **second connection** from the pool. Commit an in-progress claim, run `f`, then commit `done_at` (and clear the claim). Other transactions can see the lease and throw `IdempotencyError`. A crash after the claim commit and before `done_at` leaves a row that looks in progress until `claim_expires_at`. That lease window is what makes the subsystem self-healing: after expiry, a new caller may take the key and run `f` again. Ambient rollback will not remove a claim you already committed on the other session. If `f` throws, clear the claim on that session explicitly, or wait for expiry. If you set `done_at` and the ambient business transaction later rolls back, the key still says the side effect finished, which is true.

Irrespective of your choice, `idempotent` still cannot make the remote call exactly once. The request can reach the service and the response can be lost on the way back, and from here those two look the same. If you write `done_at` before the call, a partition after the write skips the retry, and a customer charge may never happen. If you write `done_at` after the call, a partition after the service accepted it charges again—and a lease expiry that re-runs `f` does the same. A sweeper repeats the call too. What truly protects us here is idempotency support on the remote service itself.

<figure class="work-diagram">
<svg viewBox="0 0 720 360" role="img" aria-labelledby="d7-title d7-desc">
<title id="d7-title">Three claims, and the partition</title>
<desc id="d7-desc">The handler lease, the idempotency row, and the provider idempotency key are three different claims. After the request leaves and the response never returns, writing the row first can skip the call, writing it after can charge twice, and a sweeper can charge again.</desc>
<defs><filter id="rgh-w7" x="-5%" y="-5%" width="110%" height="110%"><feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="2" seed="27" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="2.5"/></filter></defs>
<g class="d-ink" filter="url(#rgh-w7)">
<rect class="d-fill" x="24" y="28" width="200" height="108"/>
<rect class="d-fill" x="260" y="28" width="200" height="108"/>
<rect class="d-fill" x="496" y="28" width="200" height="108"/>
<rect class="d-fill" x="24" y="220" width="200" height="112"/>
<rect class="d-fill" x="260" y="220" width="200" height="112"/>
<rect class="d-dash" x="496" y="220" width="200" height="112"/>
<path d="M124 136 L 124 220"/>
<path d="M124 220 l -6 -10 m 6 10 l 6 -10"/>
<path d="M360 136 L 360 220"/>
<path d="M360 220 l -6 -10 m 6 10 l 6 -10"/>
<path class="d-muted-ink" d="M596 136 L 596 220"/>
<path class="d-muted-ink" d="M596 220 l -6 -10 m 6 10 l 6 -10"/>
</g>
<text x="36" y="18" class="d-t-label">handler</text>
<text x="40" y="62">queue_message</text>
<text x="40" y="90">lease</text>
<text x="40" y="118" class="d-t-muted">this handler ran</text>
<text x="272" y="18" class="d-t-label">side effect</text>
<text x="276" y="62">idempotency</text>
<text x="276" y="90">one key</text>
<text x="276" y="118" class="d-t-muted">this email</text>
<text x="508" y="18" class="d-t-label">provider</text>
<text x="512" y="62">charge API</text>
<text x="512" y="90">same key again</text>
<text x="512" y="118" class="d-t-muted">same charge</text>
<text x="36" y="188" class="d-t-label">response never returns</text>
<text x="40" y="252">write the row first</text>
<text x="40" y="280">retry skips</text>
<text x="40" y="308" class="d-t-muted">call may never happen</text>
<text x="276" y="252">write the row after</text>
<text x="276" y="280">retry charges</text>
<text x="276" y="308" class="d-t-muted">a second charge</text>
<text x="512" y="252">sweeper sends</text>
<text x="512" y="280">at least once</text>
<text x="512" y="308" class="d-t-muted">calls again</text>
</svg>
<figcaption>Three claims, and why none of ours can see whether the charge already happened. The provider key is the one that survives the missing response.</figcaption>
</figure>

When the happy path is "claim done, then delete from SQS" and the delete fails, redelivery should hit the already-done branch and no-op; if your handler treats "already done" as an error, you invent a poison loop.

<details class="callout">
<summary>Caveat: lease expiry can overlap a still-running f</summary>

If a handler or an `idempotent` claim runs longer than its lease, the claim expires and a retry may start while the first attempt is still finishing remote work. Keep the work inside the lease when you can; for side effects that must not double, lean on the provider `Idempotency-Key`, not on hoping either lease outlives every network call.

</details>

## Act VIII: keep the failed message in Postgres

AWS redrive is a second line of defense. The failure itself does not need a second table. The `queue_message` row already holds the type, the payload, and the lineage. Set `failed_at` and `error_thrown` on it, leave `completed_at` null, and delete the SQS message. That row is the application DLQ. A body that never parsed is inserted at that moment as its own root, with a synthetic `message_type`, `failed_at` and `error_thrown` set together, and the raw body in `payload`.

The control plane is that table plus `idempotency` (one row per side effect that must not run twice). A small CLI (`queue-messages failed list|summarize|get|replay`, `tree`, `delayed list` for rows with `dispatched_at` null) covers the 3am cases with plain SQL. `failed list` is `WHERE failed_at IS NOT NULL`. Replay clears `failed_at`, `error_thrown`, `dispatched_at`, and the handler claim, resets `attempts` to 1, then calls `dispatchIfReady` on that same `id`. Leaving `dispatched_at` set makes that call a no-op. If it fails again, `failed_at` is set again. Summarize by type before you replay a thousand poison payloads into another outage. Replay is itself a failure mode: replay while a confused operator also "fixes" data under the handler, or replay a whole type whose bug is still in production, and you turn a failure list into a self-inflicted retry storm. Prefer fixing forward, then replaying a sampled slice, then the rest.

That closes the Act V gap: CloudWatch on SQS DLQ depth answers "did Lambda fail to handle something cleanly?"; it does not see a row whose `failed_at` was set on purpose and whose SQS message was then deleted. When `failed_at` is set, report to your error tracker with a fingerprint of `message.type` plus the error's fixed message string. Most trackers will cluster on that fingerprint so repeats join one issue instead of paging again; you can also gate emission yourself to the first offender of a class. Either way, later rows stay in Postgres for `summarize` and replay. Attach the payload, scope, publish chain, and structured error fields as context so the issue is enough to debug without opening a thousand notifications. That is why Act VI insists on stable error text: clustering collapses when every brief id or URL invents a new issue title. Depth alarms still matter for volume and for the AWS-side DLQ; the tracker is for _new_ failure classes, not for counting them.

## Act IX: fan out, then fan in

A brief is not one message. `brief/compile` has to enqueue a fetch per source, then synthesize only when those fetches are done, then notify. Hand-wiring that inside floating work puts the plan back in people's heads, which is the failure Act II already had, one level down.

Once handlers publish children while handling a parent, the framework can propagate lineage automatically:

```ts
// Publishing from inside a handler. A publish from a web request
// has no parent and becomes its own root.
parentMessageId = messageBeingHandled.metadata.messageId
rootMessageId = messageBeingHandled.metadata.rootMessageId ?? messageId
publishChain = [
  ...messageBeingHandled.metadata.publishChain,
  'src/brief/compile.ts:204',
]
```

Fan-out is then ordinary concurrency:

```ts
const limit = pLimit(10) // Arbitrary, just avoid unbounded concurrency.

await Promise.all(
  sources.map(source =>
    limit(() =>
      publishMessage({
        type: 'brief/fetchSource',
        payload: {
          briefId,
          sourceId: source.id,
          url: source.url,
        },
        scope: publishScope,
      }),
    ),
  ),
)

await publishMessage(
  {
    type: 'brief/synthesize',
    payload: { briefId },
    scope: publishScope,
  },
  { delayUntilFinished: message.metadata.messageId }, // Fan-in on this tree.
)
```

On the outbox path, every `publishMessage` already has a message row, so `delayUntilFinished` can name the parent: that row was inserted in this same transaction and is not on SQS yet. The waiter is inserted the same way. The ready check gains a condition here: `delayUntilFinished` is absent, or the message it names is already complete. A waiter fails that check, so its `afterCommit` leaves the row. The join is what calls `dispatchIfReady` once the target is complete.

That is not true for the webhook ingress that skipped `queue_message`. Those bodies still get a stamped `messageId`, but nothing in Postgres will ever mark them complete, so a waiter on that id hangs forever. Treat the option as `string | null | undefined`: omit it (`undefined`) for no wait; pass a uuid for a real outbox row; pass `null` and throw. When the ambient handler has no outbox row, expose its delay target as `null` so `delayUntilFinished: message.metadata.messageId` fails closed instead of parking a synthesize that never runs.

<details class="callout">
<summary>Optimization: one insert for the fan-out</summary>

The loop above can stay a call per source. `publishMessage` enriches the message, assigns its id, and appends the row to a list on the open transaction. The insert waits.

`pLimit` caps how many `publishMessage` calls are in flight, and every call shares the one transaction connection. Postgres will not run those inserts concurrently on it. A DataLoader queue can be used to optimize that by collapsing the individual `INSERT`s into one bulk `INSERT`. Similarly, the SQS sends can also be grouped into `SendMessageBatch` calls in `afterCommit`.

</details>

Fan-out shares the handler's transaction. If the process crashes before commit, the children and the waiter roll back, and redelivery runs the handler again. If it crashes after commit, while `afterCommit` is sending, the unsent rows wait for the sweeper. Child publishes need a natural idempotency key. A handler that runs again after that commit has already landed will otherwise insert the same work a second time. Omitting the waiter is a logic bug: the subtree can finish with nobody to synthesize. A child sent with a hand-rolled `SendMessage`, and no message row, is invisible to the level check. The parent can look complete, and the join fires early. A cycle in `parentMessageId` (or unbounded depth) is a logic bug the publish-chain budget is there to catch before it becomes a cost incident.

The target becomes complete by **level bubbling after each handler**. A row gets `completed_at` only when its handler has returned **and** every *work-child* is complete. A work-child is a direct child whose `delay_until_finished` is distinct from this row — the parked synthesize waiter is not one. When the parent handler returns, delete the SQS receipt and leave `completed_at` null if any work-child is still incomplete. The waiter's `afterCommit` then leaves the row. The last work-child's transaction locks the parent, sets the parent's `completed_at`, and registers `dispatchIfReady` for waiters. If there were no work-children, the handler's own completion does that release.

```sql
-- Level complete? $1 = parent id of the message that just finished.
-- Hold FOR UPDATE on that parent row before this check and until commit,
-- so two "last" children cannot both see an incomplete sibling and both stop.
SELECT 1
FROM queue_message
WHERE metadata_parent_message_id = $1
  AND completed_at IS NULL
  AND delay_until_finished IS DISTINCT FROM $1
LIMIT 1;
-- No rows → this level is done; mark the parent complete and continue.
```

If work-children remain, bubbling stops. If the level is done, mark the parent complete in that same transaction and register `dispatchIfReady` for waiters on that parent. The registration is `afterCommit`, so the waiter enters SQS as soon as the completion commits. If a waiter was released, bubbling stops there (ancestors above the waiter stay incomplete until the waiter finishes). Otherwise bubble one hop and repeat until the root or an incomplete work-child set. Semantically the waiter still joins on a whole subtree of *work*: every work descendant must finish before the ancestor they hang from can complete. Operationally each hop only inspects **direct work-children**. Depth stays modest (keep trees under something like twenty); with indexes on `(metadata_parent_message_id, completed_at)` each hop is cheap.

Bubbling shares the completing message's transaction, and running it again is safe. A crash before `completed_at` commits rolls the bubble back, so no ancestor is left half-marked, and SQS redelivery runs it again. A crash after that commit, during the after-commit send, leaves the ancestors marked and the waiter with `dispatched_at` null. The Act IV sweeper retries the send the bubble already registered. A second run that finds the level already complete does not mark it again. The hotspot to watch is a wide fan-out's last child updating one parent row, not the bubble itself. Two further failures: `dispatchIfReady` fails the send and must leave the row unmarked, which is why its `catch` does not mark; or the last child never completes (hung handler, stalled dependency), in which case the waiter ages forever and only undispatched-row age tells you.

<figure class="work-diagram">
<svg viewBox="0 0 720 260" role="img" aria-labelledby="d4-title d4-desc">
<title id="d4-title">Fan-in via delayUntilFinished</title>
<desc id="d4-desc">Children complete over time; level completion bubbles up message rows; a synthesize message waiting on the parent enters SQS when that parent completes.</desc>
<defs><filter id="rgh-w4" x="-5%" y="-5%" width="110%" height="110%"><feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="2" seed="9" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="2.5"/></filter></defs>
<g class="d-ink" filter="url(#rgh-w4)">
<rect class="d-fill" x="40" y="40" width="200" height="180"/>
<rect class="d-dash" x="300" y="70" width="180" height="120"/>
<rect class="d-fill" x="540" y="90" width="140" height="80"/>
<path d="M240 100 C 270 100 280 100 300 100"/>
<path d="M480 130 L 536 130"/>
<path d="M536 130 l -8 -5 m 8 5 l -8 5"/>
</g>
<text x="56" y="28" class="d-t-label">sqs (running)</text>
<text x="56" y="78">source A ✓</text>
<text x="56" y="110">source B ✓</text>
<text x="56" y="142">source C …</text>
<text x="56" y="174" class="d-t-muted">message rows</text>
<text x="318" y="56" class="d-t-label">postgres</text>
<text x="318" y="110">synthesize</text>
<text x="318" y="138" class="d-t-accent">delayUntilFinished</text>
<text x="318" y="166" class="d-t-muted">waiting on parent</text>
<text x="558" y="78" class="d-t-label">on complete</text>
<text x="558" y="128">synthesize</text>
<text x="558" y="152" class="d-t-muted">on SQS</text>
</svg>
<figcaption>Fan-in is a parked message plus level completion that bubbles toward the root after each handler.</figcaption>
</figure>

A timestamp that is not due yet is a row `dispatchIfReady` skipped. SQS natively delays up to fifteen minutes, so a short wait can go out as `DelaySeconds` from the stored timestamp, and `dispatched_at` flips when SQS accepts the message, not when a consumer can see it. Longer waits set `delayUntilTimestamp` on the row. The same cron that sweeps a crashed send claims due rows with `FOR UPDATE SKIP LOCKED` and calls `dispatchIfReady`. That pass also retries a waiter whose completion already committed while `dispatched_at` is still null. Polling a slow vendor job becomes `RetryableError` with a delay, or an explicit timestamp, instead of a busy loop. The join itself does not wait for the schedule. Bubbling dispatches the waiter from the completion transaction's `afterCommit`, as soon as the level commits. A row can carry both waits: `dispatchIfReady` sends it only once the named message is complete and the timestamp is due, so whichever arrives first leaves the row for the other.

One subtle correctness rule: if a message dead-letters, leave `completed_at` null. Waiters must not proceed on a failed branch as if success happened. Replay clears the failure on that same row and sends it again, so the row that eventually completes is the one the join is waiting on. That is easy to get wrong if "replay" means "publish a new message that looks similar."

## Act X: cap one tenant, and keep the others moving

When you fan-out without bounds, one customer recompiling every brief in their workspace can starve others trying to reset their password. Before you reach for another scheduler, put a ceiling on the consumer:

1. **Reserved concurrency on the Lambda.** A hard ceiling on the function's concurrent executions, carved out of the account quota.
2. **Event source `maximum_concurrency`.** Stops one queue from pulling faster than you are willing to run ([per-source, not per-function](https://aws.amazon.com/blogs/compute/introducing-maximum-concurrency-of-aws-lambda-functions-when-using-amazon-sqs-as-an-event-source/)). It is a ceiling, not a reservation.
3. **In-process concurrency limits.** For when a single handler publishes hundreds of children.
4. **RDS Proxy in front of Postgres.** Lambda is spiky; a proxy multiplexes connections so a burst of workers does not open a thousand sessions into the primary. Multiplexing erodes when session state pins connections (`SET`, prepared statements, advisory locks), so keep handlers transaction-scoped. These caps bound the remaining control-plane traffic Act IV left on the primary: claims, completions, and fan-out inserts.

```hcl
resource "aws_db_proxy" "main" {
  name                   = "${var.project}-${var.environment}-rds-proxy"
  engine_family          = "POSTGRESQL"
  role_arn               = aws_iam_role.rds_proxy.arn
  vpc_security_group_ids = [aws_security_group.rds_proxy.id]
  # Auth, vpc_subnet_ids, proxy target, and DB ingress: elided.
}

resource "aws_security_group_rule" "rds_proxy_from_lambda_queue_handler" {
  type                     = "ingress"
  from_port                = 5432
  to_port                  = 5432
  protocol                 = "tcp"
  security_group_id        = aws_security_group.rds_proxy.id
  source_security_group_id = aws_security_group.lambda_queue_handler.id
}
```

That is back pressure, which is not the same thing as fairness or priority. Caps have their own failure modes: set them too low and interactive latency grows while the queue ages; set them too high and the database can get hammered. Connection multiplexers like RDS Proxy help only if handlers stay transaction-scoped; session pinning (`SET`, long-lived prepared statements, advisory locks held across awaits) collapses multiplexing and you are back to connection exhaustion.

Fairness on a single standard queue you can now get almost for free: stamp a `MessageGroupId` (tenant id, or message type) on every publish and [SQS fair queues](https://aws.amazon.com/blogs/compute/building-resilient-multi-tenant-systems-with-amazon-sqs-fair-queues/) kick in automatically. When one group hogs consumer capacity, SQS deprioritizes its delivery so quiet groups keep flowing instead of aging behind it, with no consumer changes and no throughput limits. That single attribute blunts most noisy-neighbor incidents before you touch the architecture, provided the group id matches your actual contention axis.

Priority is a different ask. Standard SQS has **no priority field that affects dequeue order**: `priority: 'high'` in the JSON body does nothing, sorting a received batch reorders only one invoke's ten messages, and with Lambda event source mappings **you do not own the poll loop**. `MessageGroupId` does not change that: on a standard queue it offers fairness, i.e. "nobody gets starved," not priority, which is "this tier always wins under contention". If your broker were Postgres, `ORDER BY priority` with `SKIP LOCKED` would make single-table priority natural; it is one reason some teams stay on a DB broker for as long as they can. On SQS, priority means more queues, and that is a design decision to make carefully.

<details class="callout">
<summary>Proposed: priority tiers and an adaptive governor</summary>

When interactive work must outrank bulk, the design looks like this: one queue per tier (`high`, `medium`, `low`), each with its own SQS DLQ, depth and age alarms, and event source mapping pointing at the **same handler code**. `publishMessage` uses a queue selector (a type→tier map at the publish chokepoint), and each mapping gets its own `maximum_concurrency` budget: high large, low small, function reserved concurrency at least the sum. Priority here means capacity share under contention, not "message 7 always runs before message 8." Expect the ops surface to multiply: alarms, IAM, Terraform, test fixtures, and the delayed-release path must all learn which queue receives which message.

Tiers also give you a lever when the database itself is overloaded. AWS has no built-in loop from RDS health to consumer throughput, but every actuator is runtime-adjustable: a small governor Lambda on an EventBridge schedule watches DB metrics (CPU, `DBLoad`, freeable memory) and walks the budgets down bulk-first with `UpdateEventSourceMapping`, then climbs back slowly as the metrics recover, the high tier flowing the whole time at whatever pace the database allows. The details that matter: scaling-config changes are not applied on the next poll (the ~90s figure is for Kafka/MSK/DocumentDB/MQ mappings, not SQS — treat an SQS governor step as on the order of minutes), `maximum_concurrency` has a floor of 2, disabling the mapping (`Enabled: false`) is the true scale-to-zero (it stops polling, so receive counts do not inflate toward the redrive policy while paused), and recovery should climb back stepwise rather than jump to full against a warm backlog.

The alternative is to own the poll loop: run consumers as long-lived server processes that receive from high, then medium, then low, observe the same DB metrics directly, and adjust in-process without an event-source update lag. That enables strict "drain high first"; but you give up event source mapping, so scaling out the consumer fleet becomes its own design challenge (scaling on queue depth, partial-batch semantics, deploys). The framework above it does not change either way: typing, idempotency, DLQ, and fan-in stay put; only delivery moves.

</details>

## Act XI: reap what has finished

Every outbox publish inserts a `queue_message` row. Every side effect inserts an `idempotency` row. A finished brief is still all of those rows a year later, and nothing in the design reads them. SQS has already dropped the message: four days on the source queue, fourteen on the DLQ.

Reap a whole tree, or leave it. A root is eligible when every row with that `metadata_root_message_id` has `completed_at` set, and the newest of those timestamps is older than thirty days.

```sql
SELECT metadata_root_message_id
FROM queue_message
GROUP BY metadata_root_message_id
HAVING COUNT(*) FILTER (WHERE completed_at IS NULL) = 0
   AND MAX(completed_at) < NOW() - INTERVAL '30 days';
```

One incomplete child, one undispatched waiter, or one dead-lettered message keeps the tree. A dead letter has `failed_at` set and `completed_at` null. A row outside the tree that still points at it, through `delay_until_finished` or a parent link, keeps it too: the foreign key will not let the delete through. Delete the other rows of the tree first, then the root. The root points `metadata_root_message_id` at itself, so it has to go last. Make that foreign key `DEFERRABLE INITIALLY DEFERRED` so one transaction can delete the whole tree, root included. That self-pointer is why the column is `NOT NULL`: every row in a tree shares one key, including the root. A null on roots would force `COALESCE(metadata_root_message_id, id)` on every tree query. Postgres groups all nulls together, and the expression usually will not use a plain btree on the column, so the reaper and `tree` would need an expression index to stay cheap.

`idempotency` has no tree to belong to. A request that never published still wrote a key. Delete rows whose `done_at` is older than the same thirty days. In-progress claims are not finished work: leave them for lease expiry, or delete only once `claim_expires_at` is in the past and `done_at` is still null. After a completed key is gone, a repeat of the operation is a new call. The provider's `Idempotency-Key` has usually expired by then, so this row was the last dedupe.

This is a second schedule on `queue_handler`, not a second pass inside the sweeper. Keep reserved concurrency strictly above the event-source `maximum_concurrency` (or run sweep/reap on a second function) so a saturated consumer fleet cannot throttle the cron that recovers crashed sends. The sweep runs frequently, because a crashed send and a due timestamp should not wait. The reaper can run hourly: a delete must not block a send, and a finished tree is in no hurry. On a scheduled event the function looks at which rule fired. The sweep claims ready rows and calls `dispatchIfReady`, which publishes to the queue this same function already consumes. The reaper deletes. Neither one runs the handlers in-process.

```hcl
resource "aws_cloudwatch_event_rule" "queue_sweep" {
  name                = "${var.project}-${var.environment}-queue-sweep"
  schedule_expression = "rate(1 minute)"
}

resource "aws_cloudwatch_event_rule" "queue_reap" {
  name                = "${var.project}-${var.environment}-queue-reap"
  schedule_expression = "rate(1 hour)"
}

resource "aws_cloudwatch_event_target" "queue_sweep" {
  rule = aws_cloudwatch_event_rule.queue_sweep.name
  arn  = aws_lambda_function.queue_handler.arn
}

resource "aws_cloudwatch_event_target" "queue_reap" {
  rule = aws_cloudwatch_event_rule.queue_reap.name
  arn  = aws_lambda_function.queue_handler.arn
}

resource "aws_lambda_permission" "queue_handler_sweep" {
  statement_id  = "AllowEventBridgeSweep"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.queue_handler.function_name
  principal     = "events.amazonaws.com"
  source_arn    = aws_cloudwatch_event_rule.queue_sweep.arn
}

resource "aws_lambda_permission" "queue_handler_reap" {
  statement_id  = "AllowEventBridgeReap"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.queue_handler.function_name
  principal     = "events.amazonaws.com"
  source_arn    = aws_cloudwatch_event_rule.queue_reap.arn
}
```

If either rule stops invoking, its work ages without bound. Alarm on failed invocations, and on the age of ready undispatched rows and of the oldest fully completed tree.

## Act XII: store large messages as blobs

SQS caps bodies at 1MB. Source HTML, extracted text, and agent contexts blow through that routinely. The fix is the same primitive as the rest of the product's files: write the bytes to the [blob store](/writing/everything-is-a-blob), put a small pointer on the queue, and keep a real reference on the outbox row:

```ts
const LARGE_MESSAGE_BODY_THRESHOLD_BYTES = 900 * 1024

const marshalMessageBody = async (body: string) => {
  if (Buffer.byteLength(body, 'utf-8') <= LARGE_MESSAGE_BODY_THRESHOLD_BYTES) {
    return { body, blobStorageKey: null }
  }

  const { blobStorageKey } = await blobStorage.write({
    contentType: 'application/json',
    directory: 'LARGE_QUEUE_PAYLOADS',
    keyInDirectory: uuidV7(),
    value: body,
  })

  return {
    body: JSON.stringify({
      __largeMessageBody: true,
      blobStorageKey,
    }),
    blobStorageKey,
  }
}
```

`publishMessage` writes that key into `queue_message.blob_storage_key` (`REFERENCES blob (id)`, nullable). The JSON pointer is what SQS carries; the column is what the [blob registry](/writing/everything-is-a-blob) can see. A key buried only inside `payload` never enters the foreign-key graph, so the registry collector would never visit it when the reaper deletes the row.

Consumers unmarshal transparently. Handlers never learn whether the body arrived via SQS or S3. That is the point of a storage primitive: queue infrastructure uses it the same way an avatar uploader does. Thresholding under the hard limit leaves headroom for envelope growth. Write the blob before the intent commits, so the sweeper reconstructs from the pointer rather than from memory lost in the crash. If the blob write succeeds and the outbox insert fails, the object is an orphan: no foreign key, and a prefix-scoped lifecycle rule sized past queue retention plus DLQ dwell reaps it. If the send succeeds and the object is missing or not yet visible, the handler fails and retries.

Outbox-backed bodies are durable references, not day-ephemeral objects. The row can outlive SQS retention (the reaper waits thirty days after the tree finishes; a dead-lettered tree waits until someone clears it), so a fifteen-day lifecycle rule must not be what deletes them. Attach the same GC outbox trigger every other `blob_key` column gets. When the reaper deletes the `queue_message` row, the trigger nominates the key; the collector's constrained delete removes the registry row and the object once nothing else points at it. The lifecycle rule remains for the Act IV webhook ingress that never took a `queue_message` row, and for the orphan path above. Write no-row ingress and orphans under a prefix the fifteen-day rule filters; outbox-backed keys go under a prefix with no object expiration, deleted by the GC trigger after the row is reaped. The blob essay's retention story covers those cases; the foreign key covers this one.

## Act XIII: write down every way a message is lost

Many of the failure modes above are local to one act. Here they are as a loss checklist, plus a few that only show up once the whole path exists:

**Publish before the business write commits.** Act IV sends from `afterCommit`, after the write is visible. A send written in the transaction body still races rollback, and a worker can act on the old state of an update that has not committed yet. So does a hook that runs when a savepoint releases, while the outer transaction can still roll back. Register the send on the ambient transaction. A savepoint's `afterCommit` is not documented to wait for the outer commit.

**Crash between commit and a marked send.** The intent row committed with the brief. The sweeper calls `dispatchIfReady` while `dispatched_at` is null. The message is still lost if you mark dispatched before SQS accepts, if `afterCommit` throws and the client retries the business write, or if the sweeper ignores immediate rows. Alarm on undispatched age.

**Publish succeeds, client never sees the `202`.** Client retries; without idempotent create you get duplicate briefs and duplicate trees.

**Handler succeeds, delete from SQS fails.** Redelivery runs the handler again. Idempotency claims (and treating already-done as success) are what make that safe.

**Handler fails after partial external side effects.** Per-side-effect records (`idempotent`) plus provider keys; message-level claims alone are not enough.

**Visibility timeout too short.** Second delivery starts; conflict path must not burn retry budget.

**Work longer than the Lambda invocation limit.** Soft deadline, retry, DLQ: the message was never one-shot. Split, continue, delay-poll, or run that step off Lambda (Act VI).

**Retention elapses with no successful consume.** SQS drops the message; it will not appear in either DLQ. Age alarms are how you notice before that happens.

**Fan-in releases while a child is in the DLQ.** Prevented by leaving `completed_at` null on a failure; replay preserves ids.

**Partial fan-out or missing waiter after a crash.** Children and the waiter commit in one transaction (Act IX). A crash while `afterCommit` sends leaves unmarked rows for the sweeper. A handler retry after that commit still needs idempotent child keys. A fan-out that never inserts the waiter finishes with no synthesizer.

**Timestamp-delayed backlog, cron silent.** Monitor cron invocations and the age of undispatched rows, immediate ones included, the way you monitor queue age. Fan-in dispatch is immediate on the completion `afterCommit`. The cron retries that send when it did not mark the row.

**Oversized payload rejected by SQS.** The body is written to the blob store before the intent commits, and the row holds `blob_storage_key`.

**Poison message retries forever.** Cap retries; a `TerminalError` skips the budget; AWS redrive is a second line of defense, not the primary ops mechanism.

**The failure is recorded, then the SQS delete fails.** Set `failed_at` and `error_thrown`, then delete the receipt. If the update never commits, the receipt redelivers. If it commits and the delete does not, redelivery sees `failed_at` and deletes again.

**Dual DLQ confusion.** The AWS SQS DLQ catches "Lambda never handled this cleanly." A `queue_message` with `failed_at` set catches "the handler said this is done failing," with the payload and the error still on the row. Document both. Operate from Postgres.

**A failure with no class alert.** Setting `failed_at` and then deleting from SQS leaves the Act III alarm quiet. The first failure of a class pages; later rows with the same fingerprint do not.

"Atomic" for the outbox means the brief and the intent row: one Postgres transaction, then `afterCommit` (Act IV). SQS is not in that transaction. The processor should delete from SQS only after successful handling (or after a deliberate retry/DLQ write). For a leaf (no incomplete work-children), `completed_at` flips in the same step as "this message will not run again." For a parent that still has work-children, the SQS delete happens on handler return and `completed_at` waits for the last work-child. That is a different column from `dispatched_at`. A single commit across SQS and Postgres does not exist, so the sweeper plus idempotent handlers cover the gap between the two.

## Act XIV: test the path you ship

Mocking `publishMessage` means testing a path production never runs. The valuable tests create a queue, publish, consume through the real Lambda handler path, and assert on database state and drained messages:

```ts
it('increments attempts on retryable errors', async () => {
  await runWithNewQueue(async () => {
    const enriched = await publishMessage({
      type: 'test/retryableError',
      payload: { shouldFail: true },
    })

    await consumeMessage()

    const drained = await drainMessages()
    const body = drained.find(
      m => m.metadata.messageId === enriched.metadata.messageId,
    )

    expect(body?.metadata.attempts).toBe(2)
  })
})
```

The helpers form a small vocabulary:

- `runWithNewQueue`: ephemeral LocalStack queue + DLQ for isolation
- `runWithQueue`: bind an existing URL into CLS for the task
- `consumeMessage` / `consumeMessageBatch`: pull and process via the real path
- `drainMessages`: pull whatever remains off the queue, without running handlers
- `dispatchMessage`: in-process auto-handle for simple unit-style handler tests (use sparingly)

Assert parked work on the message row (`dispatched_at` still null, or a `delayUntilTimestamp` still in the future), not by hoping SQS holds it. Await the transaction that published before consuming: an immediate message hits SQS from `afterCommit`, which runs when that transaction resolves. Prefer `Promise.allSettled` outcomes and database facts over "the consumer promise rejected." Keep a few `test/*` message types registered even in production builds so LocalStack exercises the real registry path. This is the same philosophy as browser-mode frontend tests: exercise the hard boundary for real, mock only what is not the point. LocalStack covers the SQS API, the envelope, the processor, and the database; it will not reproduce Lambda ESM batching quirks, fair-queue delivery, account concurrency limits, or RDS Proxy pinning.

## Putting the story together

A production brief compile, or any agent-style pipeline, ends up looking like this:

<figure class="work-diagram">
<svg viewBox="0 0 720 300" role="img" aria-labelledby="d5-title d5-desc">
<title id="d5-title">Control plane vs data plane</title>
<desc id="d5-desc">SQS and Lambda deliver work; Postgres holds message rows, delays, idempotency, and DLQ; S3 holds large bodies.</desc>
<defs><filter id="rgh-w5" x="-5%" y="-5%" width="110%" height="110%"><feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="2" seed="15" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="2.5"/></filter></defs>
<g class="d-ink" filter="url(#rgh-w5)">
<rect class="d-fill" x="40" y="40" width="300" height="220"/>
<rect class="d-fill" x="400" y="40" width="280" height="220"/>
<line x1="40" y1="84" x2="340" y2="84"/>
<line x1="400" y1="84" x2="680" y2="84"/>
</g>
<text x="56" y="68" class="d-t-label">data plane</text>
<text x="56" y="120">SQS main queue</text>
<text x="56" y="150">Lambda consumers</text>
<text x="56" y="180">S3 large bodies</text>
<text x="56" y="210" class="d-t-muted">delivery &amp; bytes</text>
<text x="416" y="68" class="d-t-label">control plane</text>
<text x="416" y="120">message trees</text>
<text x="416" y="150">delayed waiters</text>
<text x="416" y="180">idempotency claims</text>
<text x="416" y="210">failed rows + CLI</text>
<text x="416" y="240" class="d-t-muted">truth for joins &amp; ops</text>
</svg>
<figcaption>SQS moves the work. Postgres holds what the work means.</figcaption>
</figure>

The primitive grew one act at a time, each closing a gap the previous one exposed:

1. **Do the work in the request.** A handler that fetches, synthesizes, and notifies inside the HTTP request is lost when the connection closes.
2. **Reply, and leave a promise running.** A floating promise is lost when the process crashes, and on Lambda it may never run.
3. **Accept the command, then queue the job.** SQS holds the message past the process. The brief and the send are still two commits.
4. **Record the intent, then send.** The `queue_message` row commits with the business write. `afterCommit` sends, and the sweeper covers a send that never marked.
5. **Type the message.** A Zod spec per type makes a wrong payload a compile error.
6. **Name the failure, then retry.** `TerminalError`, `RetryableError`, and ordinary throws each have a budget, and the retry is republish-then-delete.
7. **Claim the handler, then the side effect.** The handler lease lives on `queue_message`. A side effect that must not run twice is a row in `idempotency`, and the remote service still needs its own `Idempotency-Key`.
8. **Keep the failed message in Postgres.** A failure sets `failed_at` and `error_thrown` on the existing row. Replay clears them and resends that same `id`. The first failure of a class pages.
9. **Fan out, then fan in.** Children and the waiter commit in one transaction. Level bubbling dispatches the waiter when the level finishes.
10. **Cap one tenant, and keep the others moving.** Reserved concurrency, RDS Proxy, and fair queues. Priority tiers stay proposed.
11. **Reap what has finished.** Thirty days after every row in a tree has `completed_at`, delete the tree and the old `idempotency` keys. Anything incomplete, undispatched, or dead-lettered stays.
12. **Store the large body as a blob.** Bodies over the SQS limit become a pointer on the wire and a `blob_storage_key` foreign key on the row, written before the intent commits.
13. **Write down every way a message is lost.** The loss list: publish before commit, a send that never marks, a delete that fails, a child in the DLQ, a cron that goes quiet.
14. **Test the path you ship.** LocalStack, the real handler path, and assertions on the rows and the drained queue.

**Implemented today.** One `publishMessage`. Typed envelopes with `scope`. Processor classification of `QueueError` and of ordinary throws. Message claims plus `idempotent` for side effects. Lineage, message rows, `delayUntilFinished`, and level bubbling. A single standard queue with `MessageGroupId`, reserved concurrency, and RDS Proxy. Failures set `failed_at` and `error_thrown` on `queue_message`, with an error tracker on the first failure of a class. Large bodies offloaded with `blob_storage_key`. LocalStack tests through the real handler path. The publish path in that system still commits, then calls SQS. Act IV is how this design publishes. Completed tracked trees there are pruned fourteen days after the whole tree finishes. Idempotency rows are kept.

**Proposed, not shipped.** Priority tiers and the adaptive governor in Act X. Moving a single multi-hour step off Lambda when the tree cannot be split.

## Where this sits next to workflow products

**Temporal** (and kin) make orchestration a durable function with an event history. Activities retry under a [Retry Policy](https://docs.temporal.io/encyclopedia/retry-policies) by default; mark permanent failures non-retryable ([Application Failure](https://docs.temporal.io/best-practices/error-handling)). Workflow code must stay deterministic so the runtime can replay history after a worker crash or deploy. Changing that orchestration logic for runs already in flight means [patching](https://docs.temporal.io/patching) (`patched` / `GetVersion`) or worker versioning, not silently swapping the function body. Long histories use [Continue-As-New](https://docs.temporal.io/design-patterns/continue-as-new). Downstream protection is a real platform knob: put heavy Activities on a dedicated task queue and cap dispatch with worker settings such as `maxConcurrentActivities` and server-enforced `maxTaskQueueActivitiesPerSecond` ([rate-limit downstream APIs](https://docs.temporal.io/guides/rate-limit-downstream-apis)). You pay for another runtime, worker fleets, and that determinism discipline. The platform features sitting beside this design are a replayable history and signals.

**[Vercel Workflows](https://vercel.com/docs/workflows)** make durability feel like ordinary async TypeScript via `"use workflow"` and `"use step"`, with queues and persistence on the platform. Fan-in is immediate: `await Promise.all` over steps suspends the run until those steps settle, with no cron join. On errors ([docs](https://workflow-sdk.dev/docs/foundations/errors-and-retries)): an ordinary throw inside a step is retried (default `maxRetries = 3`, so four attempts); `RetryableError` sets the delay (`retryAfter`); `FatalError` skips retries and bubbles to the workflow function, where you can catch it or let the run end `failed` (a terminal state in the [event log](https://workflow-sdk.dev/docs/how-it-works/event-sourcing)). Retried steps re-execute from the start, so side effects need to be idempotent. [Versioning](https://workflow-sdk.dev/docs/foundations/versioning) pins each run to the deployment that started it: deploys do not rewrite in-flight code. To apply a fix, the documented path is cancel (if still running) and **Rerun on latest** / `start(..., { deploymentId: "latest" })` with the same inputs, which starts a _new_ run. On backpressure: platform rate limits protect Workflows/Queues infrastructure; they are not an RDS governor. A first-class concurrency `lock` is [proposed](https://github.com/vercel/workflow/discussions/301) and not the stable "throttle when the DB is hot" story yet. Compelling when the app already ships on Vercel. Less of a fit when workers, VPC data stores, and ops already center on SQS + Postgres.

**[AWS Step Functions](https://aws.amazon.com/step-functions/)** sit in the same family of answers: an explicit state machine, ASL `Retry` / `Catch`, Map [`MaxConcurrency`](https://docs.aws.amazon.com/step-functions/latest/dg/state-map.html), and [versions](https://docs.aws.amazon.com/step-functions/latest/dg/concepts-state-machine-version.html) that pin an execution. Excellent when the graph is the product. Weaker when the unit of abstraction should stay a Zod-typed TypeScript handler. AWS has also folded a Temporal-style model into Lambda as [durable functions](https://docs.aws.amazon.com/lambda/latest/dg/durable-functions.html).

None of those runtimes joins your business transaction. `INSERT brief` then `StartWorkflow` / `start()` / `StartExecution` is the same distributed write as Act III: the row can commit and the start can fail, or the run can start and the row can roll back. Durability inside the workflow begins after a successful start. Getting to that start still wants an outbox (or an inversion where the runtime is the intent and activities write the business rows). Buying Temporal does not retire Act IV; it changes what the sweeper dispatches.

If most of your async work is "publish typed messages that fan out and sometimes wait," the message framework above is less ceremony. If most of it is "run this multi-day process with signals, sleeps, and versioned steps," buy a workflow runtime, and keep the outbox (or the inversion) at the edge. Migrating later is possible (handlers are just functions), but tree semantics will not map 1:1 onto workflow histories or state machines.

Postgres-only still wins when you want the broker inside the same transaction and scale is modest: there is no sweeper, and no second send after a crash past accept. The outbox commits the intent with the work and keeps SQS as the broker. Raw SQS still wins for a single worker type with a single payload. The framework wins the week you grow a second worker type, a fan-in, and an on-call rotation.

## Conclusion

The HTTP request is a conversation turn. Agents and pipelines need a place for the loop that used to live in a person's head. That place should be a **tree of typed messages** with framework-owned retries, claims, lineage, and join barriers, not a folder of `sendMessage` helpers. Use Temporal or Vercel Workflows when you need a workflow runtime. Use Postgres as a broker when your scale and atomicity story say so. Use a queue-plus-control-plane framework when you want durable fan-out trees without a second product.

Once thinking runs on the server, **work is a tree**, and trees need a primitive the same way blobs do.

## The tables

`queue_message` is one row per publish: the envelope, the wait, the dispatch lease, and the handler lease. Its primary key is `id`. `idempotency_key` on that row is only unique together with `message_type`, and that pair names one `id`. `idempotency` is a different table, one row per side-effect key: in progress while claimed, completed when `done_at` is set. A root row points `metadata_root_message_id` at its own `id`. The envelope's `metadata.timestamp` is stamped when the message is enriched (and filled from `created_at` when reconstructing a row for SQS). It is not a separate column: Postgres `created_at` is the durable clock, so application clock drift does not impact the record.

```sql
CREATE TABLE queue_message (
  id                          UUID PRIMARY KEY,
  message_type                TEXT NOT NULL,
  payload                     JSONB NOT NULL, -- business body; the SQS wire form may be a blob pointer instead
  blob_storage_key            TEXT REFERENCES blob (id), -- null unless the wire body was offloaded
  scope                       JSONB NOT NULL DEFAULT '{}', -- tenant id and any other fairness axes
  idempotency_key             TEXT, -- null when the handler declared none; unique per message_type, not idempotency.id
  metadata_root_message_id    UUID NOT NULL REFERENCES queue_message (id) DEFERRABLE INITIALLY DEFERRED,
  metadata_parent_message_id  UUID REFERENCES queue_message (id),
  metadata_publish_chain      TEXT[] NOT NULL DEFAULT '{}',
  metadata_attempts           INT NOT NULL DEFAULT 1,
  delay_until_timestamp       TIMESTAMPTZ,
  delay_until_finished        UUID REFERENCES queue_message (id),
  -- Held across a send that may already have reached SQS. Cleared when dispatched_at is set.
  dispatch_claim_token        UUID,
  dispatch_claim_expires_at   TIMESTAMPTZ,
  dispatched_at               TIMESTAMPTZ,
  -- Held while the handler runs. A different lease from the dispatch claim.
  handler_claim_token         UUID,
  handler_claim_expires_at    TIMESTAMPTZ,
  completed_at                TIMESTAMPTZ, -- left null on dead-letter; the join waits
  failed_at                   TIMESTAMPTZ,
  error_thrown                JSONB,
  created_at                  TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  CONSTRAINT queue_message_failure_pair
    CHECK ((failed_at IS NULL) = (error_thrown IS NULL)),
  CONSTRAINT queue_message_not_both_done_and_failed
    CHECK (completed_at IS NULL OR failed_at IS NULL),
  CONSTRAINT queue_message_dispatch_claim_pair
    CHECK ((dispatch_claim_token IS NULL) = (dispatch_claim_expires_at IS NULL)),
  CONSTRAINT queue_message_handler_claim_pair
    CHECK ((handler_claim_token IS NULL) = (handler_claim_expires_at IS NULL)),
  CONSTRAINT queue_message_dispatch_claim_cleared
    CHECK (dispatched_at IS NULL OR dispatch_claim_token IS NULL),
  CONSTRAINT queue_message_handler_claim_cleared
    CHECK (completed_at IS NULL OR handler_claim_token IS NULL),
  CONSTRAINT queue_message_attempts_positive
    CHECK (metadata_attempts >= 1),
  CONSTRAINT queue_message_does_not_wait_on_itself
    CHECK (delay_until_finished IS NULL OR delay_until_finished <> id)
);

-- One queue_message.id per type and key. Not the idempotency table.
CREATE UNIQUE INDEX queue_message_idempotency_key
  ON queue_message (message_type, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

-- Level check: are any direct children still incomplete?
CREATE INDEX queue_message_children
  ON queue_message (metadata_parent_message_id, completed_at);

-- Sweeper: committed, not yet accepted by SQS.
CREATE INDEX queue_message_undispatched
  ON queue_message (created_at)
  WHERE dispatched_at IS NULL;

-- Ops: the application DLQ is this partial index.
CREATE INDEX queue_message_failed
  ON queue_message (message_type, failed_at)
  WHERE failed_at IS NOT NULL;

-- Waiters released when the named message completes.
CREATE INDEX queue_message_waiters
  ON queue_message (delay_until_finished)
  WHERE delay_until_finished IS NOT NULL
    AND dispatched_at IS NULL;

CREATE TABLE idempotency (
  id                 TEXT PRIMARY KEY, -- one email, one charge, one webhook
  claim_token        UUID,
  claim_expires_at   TIMESTAMPTZ,
  done_at            TIMESTAMPTZ, -- set when f succeeds; skip f on later calls
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT idempotency_claim_pair
    CHECK ((claim_token IS NULL) = (claim_expires_at IS NULL)),
  CONSTRAINT idempotency_claim_cleared_when_done
    CHECK (done_at IS NULL OR claim_token IS NULL)
);
```
