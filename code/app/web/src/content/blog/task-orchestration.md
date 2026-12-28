---

title: 'Task Orchestration: A Tree Problem'
description: 'Why durable task orchestration exists: when the thinking loop moves from the human to the server, request/response stops being enough.'
slug: task-orchestration
pubDate: 2026-12-27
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
<text x="300" y="108" class="d-t-muted">next step</text>
</svg>
<figcaption>The person carries the plan from one turn to the next. The server answers the call in front of it and keeps nothing.</figcaption>
</figure>

That split is changing. Products now fetch a dozen sources, summarize each in parallel, wait on an external model, stitch a report, notify a teammate, and retry a step that timed out, all without a human driving the workflow. Coding agents open pull requests. Support agents handle tickets. Background work fans out into smaller pieces of work, each of which potentially also fans out, and so forth, forming trees that take minutes, hours, or even days. The interface still looks like request/response at the boundary, but the thinking and looping have moved onto the server.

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

Just as files deserved a [blob primitive](/writing/everything-is-a-blob), asynchronous work deserves an infrastructural one: a small abstraction for publishing typed tasks, surviving retries, joining fan-outs, and monitoring failures. I've built and operated similar systems in production, so this isn't hypothetical. A system I worked on at a previous job inspired a lot of this, but theirs is different in plenty of ways. That said, this essay is a systems design exercise in reasoning about the problem from first principles, not an argument to build your own orchestrator. If a battle-tested workflow engine already fits your team and your constraints, use it instead of reinventing the wheel. Walking through this design still pays off: you see the failure modes those systems abstract away, and the database boundary they do not erase.

<details class="callout">
<summary>Tech stack</summary>

- SQS for the work queue
- Lambda for consumers
- EventBridge for scheduled release
- S3 for oversized payloads
- Terraform for infrastructure
- TypeScript with Zod for contracts
- Postgres for primary engine state
- [better-drizzle](https://better-drizzle.com/docs/advanced/transactions) for database access

Any similar components work as well. None of these choices is essential to the design.

</details>

What follows is fourteen acts. Twelve of them start from a failure the previous design still has, and add the smallest piece that closes it. The last two check the result. The requirements (survive the process, join a fan-out, stay operable and testable) show up when the brief breaks.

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

The load balancer times out. The client retries and you repeat the same work multiple times. A deploy crashes the process halfway through: maybe the sources are fetched and synthesize never runs, with no checkpoint to resume from. There is no DLQ, only logs, if you are lucky. When a person drove the loop, they knew which step they had reached; here nobody does.

Request/response is still the right pattern for "read this row" and "save this form." It is the wrong one for "keep thinking until the brief is done," because the unit of work has outlived the request.

## Act II: reply, and leave a promise running

The first instinct is to just stop awaiting:

```ts
app.post('/briefs', async (req, res) => {
  const brief = await createBrief(req.body)

  // No queue, no await: respond now, work "later".
  void compileBrief(brief).catch(error => log.error('compile failed', error))

  res.status(202).json({ briefId: brief.id })
})
```

A floating promise, or a `setTimeout`, a `queueMicrotask`, an `EventEmitter` in a corner of the codebase. It works in demos because a warm dev server finishes the work every time.

In production the work exists only in one process's memory. A deploy rotates the container mid-compile and the brief silently never finishes; an autoscaler scaling in does the same. On serverless it's worse: a Lambda event function freezes its execution environment as soon as the handler returns, so the floating promise may never run at all. There is no durability, because the intent to work is lost when the process crashes. There is no idempotency, so the user clicks again and you compile twice. There is no observability: no depth to graph, no age to alarm on, no retry budget, no record that work was ever owed. Act I at least failed inside the request, where someone was watching; this fails after the response, where nobody is.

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

  res.status(202).location(`/briefs/${brief.id}`).json({ briefId: brief.id })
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
  name                       = "${var.project}-sqs-main-dlq"
  message_retention_seconds  = 1209600 # 14 days, longer than the source queue
  max_message_size           = 1048576
  sqs_managed_sse_enabled    = true
}

resource "aws_sqs_queue" "main" {
  name                       = "${var.project}-sqs-main-queue"
  max_message_size           = 1048576
  message_retention_seconds  = 345600 # 4 days; age carries into the DLQ, so keep the source shorter
  visibility_timeout_seconds = 10800 # 6x the function timeout, per AWS guidance for Lambda sources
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
  function_name                  = "${var.project}-queue-handler"
  role                           = aws_iam_role.lambda_queue_handler.arn
  runtime                        = "nodejs24.x"
  timeout                        = 1800 # 30 minutes. Needs hashicorp/aws 6.75.0 or later.
  memory_size                    = 2048
  # Headroom above event-source maximum_concurrency for EventBridge
  # sweep/reap (Act XI). A second function is the cleaner isolation.
  reserved_concurrent_executions = 310
  # . . .
}

resource "aws_lambda_event_source_mapping" "queue_handler_trigger" {
  event_source_arn        = aws_sqs_queue.main.arn
  function_name           = aws_lambda_function.queue_handler.arn
  batch_size              = 10 # Shares one 1800s invocation across the batch.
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

Basic monitoring is not optional. Depth tells you about backlog. Age of the oldest message tells you about work nobody is picking up. DLQ depth tells you about poison. The last two do not overlap: once a message has been received three times without being deleted, SQS [leaves it out of the age metric](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-available-cloudwatch-metrics.html), so work that keeps crashing only shows up in the DLQ:

```hcl
resource "aws_cloudwatch_metric_alarm" "dlq_messages" {
  alarm_name          = "${var.project}-dlq-messages"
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
  alarm_name          = "${var.project}-main-queue-depth"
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
  alarm_name          = "${var.project}-main-queue-age"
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

At this point you have distributed delivery, but not yet a system. Visibility timeouts misaligned with handler timeouts double-execute work. Partial batch failures need `ReportBatchItemFailures` enabled on the mapping _and_ an explicit `{ batchItemFailures: [{ itemIdentifier: record.messageId }] }` response, or one bad record retries the whole batch. Hit a concurrency ceiling and messages age in the queue while looking "stuck" even though nothing is poisoned. Leave a message longer than retention and SQS deletes it with no handler ever seeing it. A burst of Lambdas each open a database connection, and the database's connection limit becomes the constraint. Fairness between tenants is something you must opt into, and priority does not exist at all. And every producer is still inventing its own JSON structure.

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
  const brief = await transactional(async () => {
    const created = await createBrief(req.body)

    await publishMessage({
      type: 'brief/compile',
      payload: { briefId: created.id },
    })

    return created
  })

  res.status(202).location(`/briefs/${brief.id}`).json({ briefId: brief.id })
})
```

`publishMessage` inserts a `queue_message` row on that transaction (the envelope, the payload, `dispatched_at` null) and registers the SQS send for after the commit. This makes `queue_message` an outbox. The business write and the outbox insert share one transaction. A later throw rolls both back, and the send never runs. When `transactional` resolves, the brief and the intent are durable and the SQS send has been attempted. The `202` means that. If the send failed, the row is still there, undispatched, for a later retry.

`db` is a [better-drizzle](https://better-drizzle.com/docs/advanced/transactions) client. `transactional` is a thin `AsyncLocalStorage` wrapper around `db.transaction`: it joins an open transaction or starts one, and takes no `tx` argument so feature code never threads a client. `currentTransaction()` belongs at the framework and data-layer boundary; reaching for it in a handler is usually a smell:

```ts
const publishMessage = async (
  message: PublishableMessage,
  options: PublishOptions = {}, // Delays. Acts VI and IX.
) => {
  return transactional(async () => {
    const tx = currentTransaction()
    const enriched = enrichPublishableMessage(message, options)

    // Same transaction as the brief. A second connection would commit
    // this row on its own, before the brief is visible or after it rolls back.
    const persisted = await insertOrSelect(enriched)

    tx.afterCommit(() => dispatchIfReady(persisted.metadata.messageId))
    return persisted
  })
}
```

A second publish of the same operation must keep the existing row. PostgreSQL 19 does that in one statement. A new key inserts and returns the new row. A conflict returns the existing row. `RETURNING` is required. `insertOrSelect` returns that persisted row, and `publishMessage` dispatches only its id. A freshly minted `messageId` that never landed must not go on the wire. The columns are all in the [appendix](#appendix-the-tables).

```sql
-- Publish. A new (message_type, idempotency_key) inserts.
-- A conflict returns the existing row. PostgreSQL 19.
-- payload is null iff blob_storage_key is set.
INSERT INTO queue_message (
  id,
  message_type,
  payload,
  blob_storage_key,
  "group",
  idempotency_key,
  metadata_root_message_id,
  metadata_parent_message_id,
  metadata_publish_chain,
  delay_until_timestamp,
  delay_until_completed
) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
ON CONFLICT (message_type, idempotency_key)
  WHERE idempotency_key IS NOT NULL
DO SELECT
RETURNING *;
```

<details class="callout">
<summary>Alternative: publish on PostgreSQL 18</summary>

At the time of writing, Amazon RDS offers PostgreSQL 19 only in its [preview environment](https://docs.aws.amazon.com/AmazonRDS/latest/PostgreSQLReleaseNotes/postgresql-versions.html). `DO SELECT` is the only part of this design that needs 19. On 18, insert with `DO NOTHING`, and read the existing row when nothing comes back:

```sql
-- Publish on PostgreSQL 18. Same parameters as above.
INSERT INTO queue_message (
  id,
  message_type,
  payload,
  blob_storage_key,
  "group",
  idempotency_key,
  metadata_root_message_id,
  metadata_parent_message_id,
  metadata_publish_chain,
  delay_until_timestamp,
  delay_until_completed
) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
ON CONFLICT (message_type, idempotency_key)
  WHERE idempotency_key IS NOT NULL
DO NOTHING
RETURNING *;

-- Zero rows: the key exists. $1 = message type, $2 = idempotency key.
SELECT *
FROM queue_message
WHERE message_type = $1
  AND idempotency_key = $2;
```

Keep them as two statements under `READ COMMITTED`. The row that conflicted may have committed after the insert took its snapshot, and only a new statement is sure to see it.

</details>

Act V shows where the key comes from, and Act IX covers what else has to match before a conflict counts as the same operation.

`afterCommit` has to mean the writes that hook saw are in the committed result. better-drizzle gives us that: a nested `tx.transaction` is a savepoint, its `afterCommit` hooks defer to the outermost commit, and a savepoint rollback drops them. (That holds in version 0.3; its docs describe savepoints and hooks separately.) A `publishMessage` inside a rolled-back savepoint never sends, even if the outer transaction commits. A savepoint that releases still waits for the outermost commit, so nothing goes out while the caller can still abort.

The transaction promise waits for those hooks, one after another. On Lambda, where the runtime freezes when the handler returns, that wait is what ensures the SQS send actually runs. A send left scheduled is the floating promise from Act II. The wait has a cost: if a hook throws, the rows stay committed and the promise still rejects. So `dispatchIfReady` must never throw:

```ts
const dispatchIfReady = async (messageId: string) => {
  try {
    const claimed = await claimReadyUndispatched(messageId)
    if (!claimed) return

    await sendMessageToQueue(reconstruct(claimed), {
      delaySeconds: claimed.delaySeconds, // Zero when it is already due.
    })
    await markDispatched(claimed.id, claimed.claimToken)
  } catch (error) {
    // Never rethrow. The brief has already committed.
    log.error({ error, messageId }, 'dispatch failed; cron will retry')
  }
}
```

The claim sits inside that `try` too. A database blip there would otherwise turn a stored brief into a `500`, and the client's retry into a second brief. Sending the in-memory envelope instead of claiming the row would skip the check that makes any of this safe to repeat.

Claim, send, then mark. The claim writes a dispatch token on one ready row. Ready means undispatched, unfinished, unfailed, due within the fifteen minutes SQS can delay a send, and free of a live dispatch claim. A waiter is ready only when the row it names already has `subtree_completed_at` (Act IX). The mark presents that token and finds `dispatched_at` still null. A late acknowledgement after a handler already claimed the row, or after a retry cleared the claim, updates zero rows and leaves the new state alone. A second copy can also land on the queue. A timeout can mean SQS already accepted, so a later claim sends again. What stops the handler from doing the work twice?

```sql
-- Claim a ready undispatched row. $1 = message id,
-- $2 = new dispatch claim token, $3 = lease.
-- delay_seconds goes to SQS as DelaySeconds.
-- Zero rows: not ready, already dispatched, or claimed by someone else.
UPDATE queue_message
SET dispatch_claim_token = $2,
    dispatch_claim_expires_at = NOW() + $3
WHERE id = $1
  AND dispatched_at IS NULL
  AND failed_at IS NULL
  AND handler_completed_at IS NULL
  AND (
    delay_until_timestamp IS NULL
    OR delay_until_timestamp <= NOW() + INTERVAL '15 minutes'
  )
  AND (
    delay_until_completed IS NULL
    OR EXISTS (
      SELECT 1
      FROM queue_message target
      WHERE target.id = queue_message.delay_until_completed
        AND target.subtree_completed_at IS NOT NULL
    )
  )
  AND (
    dispatch_claim_token IS NULL
    OR dispatch_claim_expires_at < NOW()
  )
RETURNING *,
  GREATEST(
    0,
    CEIL(EXTRACT(EPOCH FROM delay_until_timestamp - NOW()))
  )::INT AS delay_seconds;

-- Mark dispatched. $1 = message id, $2 = dispatch claim token.
UPDATE queue_message
SET dispatched_at = NOW(),
    dispatch_claim_token = NULL,
    dispatch_claim_expires_at = NULL
WHERE id = $1
  AND dispatch_claim_token = $2
  AND dispatched_at IS NULL;
```

The reflex here is `SELECT … FOR UPDATE SKIP LOCKED` followed by an update. One `UPDATE` is enough, and safer. Two claimers still produce one winner: the second waits for the first to commit, re-reads the row, and matches nothing. `SKIP LOCKED` would hide rows that nobody has claimed. Every insert into a tree takes a `FOR KEY SHARE` lock on its root through the foreign key, and `FOR UPDATE` conflicts with that, so a root that is due for a retry would look taken for as long as its descendants keep publishing.

Mark before the send, and a crash between the two leaves a row that looks sent and never was. Mark after, and the worst case is a second copy, which Act VII absorbs. A failed send keeps its claim until the lease expires, so the next attempt waits for the sweeper instead of hammering a queue that is already refusing.

The hook is how a healthy process gets the message onto SQS quickly. A cron is how a crashed process does: rows that are ready and still unsent. That cron is the sweeper. An expired dispatch lease is the same predicate: undispatched, claim free, unfinished, and ready. Commit can succeed and the runtime can crash before `afterCommit`, during the send, or after SQS accepts and before the mark. The row is already durable. The sweeper selects those ids and calls `dispatchIfReady`, so the same claim path runs for the hook, a retry, and the cron. A handler that receives the message before the mark stamps `dispatched_at` itself (Act VII), which fences the late mark and stops the sweeper from sending again while that handler runs. Alarm on the age of ready undispatched rows.

```sql
-- Sweeper: ready rows that are not waiting on another message.
-- Then dispatchIfReady on each id. The claim above is the lock.
-- The bound is on the indexed expression, so rows parked for
-- later are never read. Repeat until a page comes back short.
SELECT id
FROM queue_message
WHERE dispatched_at IS NULL
  AND delay_until_completed IS NULL
  AND failed_at IS NULL
  AND handler_completed_at IS NULL
  AND COALESCE(delay_until_timestamp, created_at)
    <= NOW() + INTERVAL '15 minutes'
  AND (
    dispatch_claim_token IS NULL
    OR dispatch_claim_expires_at < NOW()
  )
ORDER BY COALESCE(delay_until_timestamp, created_at)
LIMIT 500;
```

Drain it on every run, up to the function's deadline. A single page of 500 a minute would need two hours to clear the 60,000 rows a short SQS outage can leave behind. A row that fails to send keeps its claim, so the next page moves past it.

Those claims and inserts share the brief's database. A managed queue absorbed the poll storm; this table is the remaining lock traffic next to OLTP.

<details class="callout">
<summary>When the outbox is not a good fit</summary>

Not every path to the queue is coordinating a business write with a send. A webhook ingress for example might have only one write: accept the payload and put it on SQS. There is no business row to keep in sync, and no distributed commit for the outbox to protect. If that single SQS send fails, fail the request and let the caller retry with its own backoff.

For such paths, skip `queue_message`. Publish straight to SQS, with the payload inline. Oversized bodies at that zero-database edge are rejected, or routed to a producer that can reach Postgres. Let the worker run handlers for bodies that have no matching row. There is nothing to claim, retry, or fail in Postgres for them, so they live by plain SQS rules: delete on success, `batchItemFailures` on error, and the AWS DLQ at the end. Keep that ingress Lambda off the database, and enforce that separation with tests and IAM permissions, so a regression cannot quietly put OLTP back on the hot path. You give up the sweeper, the handler lease, lineage, and fan-in for those messages. You keep availability when an unmanaged burst would otherwise crush the primary database. Use it only where coordinated durability is not needed.

</details>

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

The send runs after the connection is back in the pool, so the round trip does not hold the brief's locks. The business transaction pays for one insert. The message pays for more over its life: that insert, then five updates (dispatch claim, dispatch mark, handler claim, handler completion, subtree completion). Multiply that by your publish rate before you choose this design.

Called with no transaction open, `publishMessage`'s `transactional` starts one around its own row. That is enough for a script. That transaction only covers the outbox insert. It cannot join a brief write that has already committed.

## Act V: strongly type the message

The smallest high-leverage move is to stop treating queue bodies as anonymous JSON. A message has a **type**, a **payload schema**, and an envelope the framework owns:

```ts
const BaseMessage = z.object({
  type: z.string(), // Each spec narrows this to its own literal.
  payload: z.looseObject({}), // Each spec narrows this to its own schema.
  group: z.object({
    tenantId: z.string().optional(),
    // Other discriminators you care about for fairness,
    // blast radius, log aggregation, etc.
  }),
  metadata: z.object({
    // Not z.uuidv7(): a body that never parsed is stored under its
    // SQS id (Act VIII), and that id is not a v7.
    messageId: z.uuid(),
    rootMessageId: z.uuid(),
    parentMessageId: z.uuid().optional(),
    publishChain: z.array(z.string()),
    attempts: z.int().min(1).default(1),
    timestamp: z.iso.datetime(),
  }),
})
```

Every UUID we mint is a v7, for the reason the [blob essay](/writing/everything-is-a-blob) gives: they sort by creation time, so new rows land together in an index instead of all over it. `queue_message` feels that more than most tables, because its primary key, root, parent, and waiter indexes all hold message ids. In a local test against two million rows, random v4 ids wrote about three and a half times as much WAL just after a checkpoint, when Postgres logs each page it touches in full.

`group` is the fairness and blast-radius axes the work belongs to. Fair queues, per-tenant concurrency, and "which customer blew up the queue" all want the same axes, so stamp them once at publish time rather than burying them in each payload schema. Producers do not fill in the rest of the envelope by hand. They publish a minimal `{ type, payload, group? }`. The framework stamps identity (its own `messageId`, distinct from the transport-level SQS record id), parent linkage, root id, and a **publish chain** of stack-frame breadcrumbs so ops can see the call path that created a child. The chain is also the depth budget we needed once Lambda's loop detector was turned off: cap its length, and alarm when a publish hits the cap. Handlers are specs: schema plus function, optionally an idempotency key extractor:

```ts
const schema = defineMessageSchema(
  'brief/fetchSource',
  z.object({
    briefId: z.uuidv7(),
    sourceId: z.uuidv7(),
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

The spec's `idempotencyKey` is the natural key: the same source in the same brief is the same work. When a handler publishes, the framework scopes that key by the root message id. A handler retry then collides with its own earlier publish, while a second compile of the same brief is a new root, and starts a new tree. `brief/compile` itself comes from a web request, so nothing scopes it. Its key is the client's request key, carried in the payload, or it declares none. Keyed by `briefId`, a recompile would find the old root and run nothing.

Typing does not remove schema evolution. A payload schema you tighten today will Zod-fail messages already on the queue that were published under yesterday's schema; those become failure rows in Postgres you must decide to migrate, replay with a shim, or drop. That is also the first place a quiet failure mode shows up: the processor records the failure, deletes from SQS, and moves on, so the Act III CloudWatch alarm on the _AWS_ DLQ never fires. But what if a bad deploy parks a whole class of work in Postgres while every SQS graph stays green? Who finds out? Remove or rename a type while old bodies still sit in SQS or on an undispatched row and consumers get "unknown type" at runtime; same sink, same silence. Treat in-flight messages as part of the deploy: expand schemas before you tighten them, and keep handlers for retired types until retention and undispatched rows drain.

That is the entire producer surface for most features: one typed publish. The framework owns enrichment.

## Act VI: name the failure, then retry

At-least-once delivery is the contract that queues like SQS promise. Duplicate delivery is normal; the framework's job is to make the _kinds_ of failure explicit when the thrower knows them:

```ts
class TerminalError extends QueueError {} // Stop. A person has to look.
class RetryableError extends QueueError {} // It failed. Optional custom delay.
class RescheduleError extends QueueError {} // It did not fail. Come back later.
```

Queue-aware handlers can throw those directly. Shared domain code should not: a service reachable from both a worker and a web request has no business importing `TerminalError`, and forcing every call site to wrap throws in framework types just leaks the queue into the wrong layer. The processor owns a **default classification** for everything that is not a `QueueError` subclass:

| Outcome                                                                 | Behavior                                                                                    |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Success                                                                 | Mark the message completed; delete from SQS                                                 |
| `TerminalError`                                                         | Record the failure in Postgres; delete from SQS                                             |
| `RetryableError` with delay                                             | Retry with that delay + jitter; budget of N attempts                                        |
| `RescheduleError` with delay                                            | Park the row for that long; no attempt spent                                                |
| Known non-retryable (`ZodError`, obvious poison, selected DB errors, …) | Same as `TerminalError`                                                                     |
| Everything else                                                         | Same as `RetryableError`: exponential backoff + jitter up to a cap; then record the failure |

The allowlist of "known non-retryable" is a product decision you keep short and simple: schema failures and constraint violations that will not heal on retry are good examples. A conflict on an idempotency key is not one of them; Act VII maps it to skip or `IdempotencyError`. The distinction between "this work is impossible" and "try again in 30 seconds" sounds pedantic until you have watched a misconfigured API key generate five exponential retries and a DLQ entry that should have been a `TerminalError` on the first throw. The opposite mistake is as bad: classifying an overloaded dependency as a `TerminalError` and DLQ-ing work that would have succeeded ten seconds later. Prefer explicit `QueueError` subclasses at the worker boundary when you know; otherwise throw ordinary domain errors and let the processor map them.

A dead link is not a failed message. When a source returns 404, `brief/fetchSource` records the source as unavailable and returns. The message completes, and `synthesize` works with what arrived. `TerminalError` is for work that cannot finish without a person: in Act IX, one failed child holds its join closed until somebody replays it, and replaying a 404 finds another 404.

Waiting is not failing either. A handler polling a slow vendor job throws `RescheduleError`, which runs the retry update below without its `metadata_attempts` line. Through `RetryableError`, the polls would spend the budget and dead-letter a job that was only slow. Nothing else bounds that wait, so the handler keeps the time the vendor job started, and throws `TerminalError` once it has waited too long.

Error _messages_ stay fixed strings: `"Source fetch failed"`, not `` `Source ${url} returned ${status}` ``. Variable detail belongs in structured fields on the error (and then in `error_thrown` on the message). But what if an alert is keyed on that text? If you interpolate the URL, every brief will become its own incident.

Retry budgets also come in pairs. The envelope's `attempts` is how many times this message has been tried, starting at one on the first delivery. A budget of N means stop after attempt N, not after N retries. SQS separately counts every receive that ends without a delete toward `maxReceiveCount`. Retries in this design are republish-then-delete rather than throw-and-let-SQS-redeliver, which keeps the AWS counter at one and leaves redrive as a second line of defense rather than a competing policy. Without that discipline, a transient outage burns `maxReceiveCount`, the AWS DLQ fills, and you lose the structured error payload a Postgres failure row would have stored.

The retry update presents the handler claim token, bumps `metadata_attempts`, and parks the row for the next send. Then `dispatchIfReady` runs after that update commits. Delete the old SQS receipt once that Postgres update commits, not after `dispatched_at` is marked: a retry delayed past fifteen minutes stays undispatched for the sweeper, and waiting for the mark would never delete the receipt. A crash still has the receipt or the undispatched row.

```sql
-- Retry. $1 = message id, $2 = handler claim token, $3 = delay.
UPDATE queue_message
SET metadata_attempts = metadata_attempts + 1,
    delay_until_timestamp = NOW() + $3,
    dispatched_at = NULL,
    handler_claim_token = NULL,
    handler_claim_expires_at = NULL,
    dispatch_claim_token = NULL,
    dispatch_claim_expires_at = NULL
WHERE id = $1
  AND handler_claim_token = $2
  AND handler_completed_at IS NULL
  AND failed_at IS NULL;
```

If the retry, reschedule, failure, or completion update matches zero rows, this worker has lost the lease. It must not return cleanly: on SQS Standard an expired receipt handle may still delete the message the new owner is holding. Re-read the row and let its state decide what happens to the receipt. Act VII has the table.

The handler reads `metadata_attempts` from Postgres, not from the wire body: an offloaded payload is immutable, and a stale SQS receipt can still arrive before `delay_until_timestamp`.

Retries also amplify load. A dependency that is already failing gets N times the traffic from every in-flight tree, which is why backoff and concurrency caps belong in the same design.

The timeouts also have to agree with each other. AWS recommends a visibility timeout of at least six times the function timeout, so throttled or retried batches do not resurface mid-run. Lambda refuses a mapping whose visibility is shorter than the function timeout, but it checks only when you create or update the mapping, so raise visibility before you raise the function timeout. The handler's own deadline should sit just under the Lambda timeout.

That margin has a price. When a worker is killed outright, nothing reports the failure, and SQS returns the batch only when visibility expires. At six times thirty minutes, one out-of-memory kill hides up to ten messages for three hours. If that is too long for your product, shorten the function timeout, which shortens both.

If visibility expires while a handler still runs, SQS redelivers, and a second invocation needs a defined conflict path. That path is the next act.

Aligned clocks still leave a harder failure mode: **the work itself might not fit in one Lambda invocation** (thirty minutes on demand [since November 2026](https://aws.amazon.com/blogs/compute/announcing-30-minute-timeout-for-on-demand-aws-lambda-event-functions/)). A soft deadline just under that limit leaves time to record a meaningful error before the runtime cuts the invocation off. But a handler that routinely needs longer spends its whole retry budget failing the same way.

The answer is almost always to stop treating "one long function" as the unit of work: fan out into smaller typed children, checkpoint progress and publish a continuation that resumes from stored state, or reschedule while a vendor works. A continuation needs its step in its key (`${briefId}:page:7`), or its publish finds the very message that is publishing it, and throws. It also adds a link to the publish chain, so size the depth cap for the longest run you mean to allow. If a single step truly needs hours of CPU in one process, move that consumer to a long-lived worker and keep the queue contract (typed publish, retries, DLQ) in front of it. The tree exists partly so wall-clock limits become structural, not something you negotiate by raising the function timeout.

## Act VII: claim the message, then the side effect

A sweeper retry, a visibility timeout, and a client who never saw the `202` can all deliver the same work twice. Every serious queue tutorial ends with "make your handlers idempotent." Most codebases interpret that as "try to remember." The better move is to **claim the message row**, by its id, before any side effect:

```sql
-- Claim the message. $1 = message id, $2 = new claim token, $3 = lease.
-- A received message proves dispatch, so stamp dispatched_at and clear
-- the dispatch claim. That fences a late markDispatched and stops a
-- crash-before-mark sweeper from sending again while this handler runs.
UPDATE queue_message
SET handler_claim_token = $2,
    handler_claim_expires_at = NOW() + $3,
    dispatched_at = COALESCE(dispatched_at, NOW()),
    dispatch_claim_token = NULL,
    dispatch_claim_expires_at = NULL
WHERE id = $1
  AND handler_completed_at IS NULL
  AND failed_at IS NULL
  AND (delay_until_timestamp IS NULL OR delay_until_timestamp <= NOW())
  AND (
    handler_claim_token IS NULL
    OR handler_claim_expires_at < NOW()
    OR handler_claim_token = $2
  )
RETURNING *;
-- Zero rows: this worker did not win the claim.
```

The claim is a lease on that row, long enough to cover the worker timeout, and `handler_completed_at` is the done mark for this handler. Every completion or release must present the claim token, so a worker that lost its lease cannot clobber the new owner. The publish side does the other half: the unique `(message_type, idempotency_key)` index means a repeated publish finds the first row instead of creating a second message to claim.

Zero rows means this worker does not own the message. Re-read the row, and let its state decide what happens to the SQS receipt:

| What the row says                                                | What to do with the receipt                                              |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------ |
| Completed                                                        | Delete it. The work is done                                              |
| Failed                                                           | Delete it. The failure is recorded                                       |
| Due later, with `dispatched_at` and the dispatch claim both null | Delete it. A retry parked the row, and a new send is coming              |
| Due later, in any other state                                    | Keep it: `batchItemFailures`, with visibility set to the remaining delay |
| Due now, leased by another worker or just released               | Keep it: `batchItemFailures`                                             |
| No row                                                           | Run the handler. This is the ingress that skipped the outbox (Act IV)    |

The third row is safe because the row is waiting for a send that has not happened. The fourth is not: this receipt may be the very copy that was sent, and the sweeper will not send another. Keep the visibility you set between one second and what remains of SQS's twelve hours from receipt. "Completed" has to mean success, not an error, or a failed delete becomes a poison loop. And an outbox message always finds its row, because the row commits before the send and outlives SQS retention.

Losing the claim is one kind of conflict. `IdempotencyError`, from the `idempotent()` helper below, is the opposite: this worker owns the message, hits a side-effect key that someone else holds, releases its own handler claim, and reschedules without burning `metadata_attempts`. The reschedule increments `metadata_conflict_reschedules` and parks the row the same way a retry does, then deletes the old receipt after that update commits. It dead-letters once that counter hits the cap, so a stuck key cannot retry forever. Replay resets the counter to zero. Key granularity is a product decision with failure modes on both sides: too coarse (one key for a whole brief) and unrelated work blocks on a false conflict; too fine (a new key every attempt) and you lose protection and double-apply side effects.

```sql
-- Conflict reschedule. $1 = message id, $2 = handler claim token, $3 = delay.
-- Does not bump metadata_attempts. Dead-letter first if the next
-- increment would hit the cap.
UPDATE queue_message
SET metadata_conflict_reschedules = metadata_conflict_reschedules + 1,
    delay_until_timestamp = NOW() + $3,
    dispatched_at = NULL,
    handler_claim_token = NULL,
    handler_claim_expires_at = NULL,
    dispatch_claim_token = NULL,
    dispatch_claim_expires_at = NULL
WHERE id = $1
  AND handler_claim_token = $2
  AND handler_completed_at IS NULL
  AND failed_at IS NULL;
```

That lease is only the handler. It does not record that one email already went out while the handler is still in flight, and one handler may send an email and take a charge. Those side effects need their own guard: `idempotent(key, f)`.

```ts
class IdempotencyError extends Error {} // Lives with idempotent(), not under QueueError.

await idempotent(`brief:${briefId}:notify-email`, async () => {
  await sendEmail(...)
})
```

That side-effect key is once-per-brief: a later recompile of the same brief skips the email. If a recompile should notify again, put the root message id in the key. Queue-message keys for handler publishes are already scoped that way; side-effect keys are a product choice, and the string above chooses once-per-brief.

Its contract is four states on `key`:

| State                                              | Behavior                                                  |
| -------------------------------------------------- | --------------------------------------------------------- |
| Absent                                             | Insert an in-progress claim, run `f`, mark `completed_at` |
| Present, completed (`completed_at` set)            | Skip `f` (success)                                        |
| Present, in progress (claim held, not expired)     | Throw `IdempotencyError`                                  |
| Present, claim expired (`completed_at` still null) | Take the claim, run `f` again                             |

These statements are the protocol. Whether they run on the ambient transaction or on a second connection is the visibility choice below.

```sql
-- Take the key. $1 = key, $2 = claim token, $3 = lease.
-- One row: it was absent or expired, and the claim is ours. Run f.
INSERT INTO idempotency (id, claim_token, claim_expires_at)
VALUES ($1, $2, NOW() + $3)
ON CONFLICT (id) DO UPDATE
SET claim_token = EXCLUDED.claim_token,
    claim_expires_at = EXCLUDED.claim_expires_at
WHERE idempotency.completed_at IS NULL
  AND idempotency.claim_expires_at < NOW()
RETURNING id;

-- Zero rows: find out why. $1 = key.
-- completed_at set: skip f. Null, or no row: throw IdempotencyError.
SELECT completed_at
FROM idempotency
WHERE id = $1;

-- f succeeded. $1 = key, $2 = claim token.
UPDATE idempotency
SET completed_at = NOW(),
    claim_token = NULL,
    claim_expires_at = NULL
WHERE id = $1
  AND claim_token = $2;

-- f threw. $1 = key, $2 = claim token.
DELETE FROM idempotency
WHERE id = $1
  AND claim_token = $2
  AND completed_at IS NULL;
```

A second call after success is a no-op. `IdempotencyError` means only **in progress**, and the queue processor maps it to the conflict reschedule above: no attempt spent, no failure recorded. Web requests use the same helper and the same error without importing queue types.

How the claim becomes visible is an important design decision. There are two options:

1. **Join the ambient transaction** (or start one if none is open). The guard and `f` commit or roll back together. If `f` throws or the process crashes, the claim disappears and the next caller is free. Postgres will not let other sessions dirty-read that uncommitted row: a concurrent `idempotent` on the same key **blocks** on the unique index until you commit or roll back. There is no `IdempotencyError` mid-flight, only a wait. If you commit, the waiter's statement returns zero rows, the key reads as completed, and `f` is skipped. A bare `INSERT` would raise a unique violation at that point and abort the business transaction. Take several keys in the same order everywhere, because two transactions that each hold a key the other wants will deadlock.

   The cost is holding the business connection for the whole of `f`. That is fine for a short DB-only body. Around a remote call, it turns a slow operation into connection exhaustion.

2. **Commit the guard on its own session.** Postgres has no autonomous transaction on one connection. For the claim (and later `completed_at`) to commit irrespective of the ambient business transaction, `idempotent` must use a **second connection**. Give it a small pool of its own. If guards share the handlers' pool, ten handlers can hold all ten connections while each waits for an eleventh, and Postgres sees no deadlock to break.

   Commit an in-progress claim, run `f`, then commit `completed_at`. Other transactions can see the lease and throw `IdempotencyError`. A crash in between leaves a row that looks in progress until `claim_expires_at`, and after that a new caller may take the key and run `f` again. That lease window is what makes the subsystem self-healing. If `f` throws, delete the unfinished row, or leave it to expire. Never clear the claim on an incomplete row: that fifth state has no lease to expire and no completion to reap. If the ambient business transaction later rolls back, the key still says the side effect finished, which is true.

Irrespective of your choice, `idempotent` still cannot make the remote call exactly once. The request can reach the service and the response can be lost on the way back, and from here those two look the same. If you write `completed_at` before the call, a partition after the write skips the retry, and a customer charge may never happen. If you write `completed_at` after the call, a partition after the service accepted it charges again, and a lease expiry that re-runs `f` does the same. A sweeper repeats the call too. What truly protects us here is idempotency support on the remote service itself.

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
<text x="134" y="184" class="d-t-label">response never returns</text>
<text x="40" y="252">write row first</text>
<text x="40" y="280">retry skips</text>
<text x="40" y="308" class="d-t-muted">call may never happen</text>
<text x="276" y="252">write row after</text>
<text x="276" y="280">retry charges</text>
<text x="276" y="308" class="d-t-muted">a second charge</text>
<text x="512" y="252">sweeper sends</text>
<text x="512" y="280">at least once</text>
<text x="512" y="308" class="d-t-muted">calls again</text>
</svg>
<figcaption>Three claims, and why none of ours can see whether the charge already happened. The provider key is the one that survives the missing response.</figcaption>
</figure>

<details class="callout">
<summary>Caveat: lease expiry can overlap a still-running f</summary>

If a handler or an `idempotent` claim runs longer than its lease, the claim expires and a retry may start while the first attempt is still finishing remote work. Keep the work inside the lease when you can; for side effects that must not double, lean on the provider `Idempotency-Key`, not on hoping either lease outlives every network call.

</details>

Those are the clocks in this design, plus one from Act VIII. They only work as a set, so choose them together:

| Clock                  | Here                  | Rule                                                 |
| ---------------------- | --------------------- | ---------------------------------------------------- |
| Handler soft deadline  | 29 minutes            | Below the function timeout                           |
| Function timeout       | 30 minutes            | Lambda's limit on demand                             |
| Handler lease          | 35 minutes            | Above the function timeout, below visibility         |
| Dispatch lease         | 1 minute              | Longer than one claim, send, and mark                |
| Side-effect lease      | 5 minutes             | Longer than `f`                                      |
| Conflict reschedules   | 10, one minute apart  | Together, longer than the side-effect lease          |
| Visibility timeout     | 3 hours               | Six times the function timeout                       |
| Source queue retention | 4 days                | Below the DLQ's fourteen                             |
| Lost-message scan      | 4 days and 15 minutes | Retention plus the longest `DelaySeconds` (Act VIII) |

Two of those rules are easy to miss. If the handler lease outlasts visibility, the redelivery after a crash finds a row nobody is working on, cannot claim it, and waits out another three hours. If the conflict reschedules run out before the side-effect lease does, a crash inside `f` dead-letters a message that only had to wait.

## Act VIII: keep the failed message in Postgres

AWS redrive is a second line of defense. The failure itself does not need a second table. The `queue_message` row already holds the type, the payload, and the lineage. Set `failed_at` and `error_thrown` on it, leave `handler_completed_at` null, and delete the SQS message. That row is the application DLQ. A body that never parsed is inserted at that moment as its own root, with a synthetic `message_type`, `failed_at` and `error_thrown` set together, `dispatched_at` stamped to `NOW()`, and the raw body wrapped as JSON in `payload`. The stamp keeps `delayed list` from showing dead-lettered raw bodies. Its id is the SQS message id, so a redelivery finds the same row. Those ids are UUIDs in practice, but AWS does not document the format; derive a UUIDv5 from the id if you would rather not assume. This is the one `id` that cannot be a UUIDv7: a fresh one on each redelivery would insert a second row.

```sql
-- Record the failure. $1 = id, $2 = claim token, $3 = error jsonb.
UPDATE queue_message
SET failed_at = NOW(),
    error_thrown = $3,
    handler_claim_token = NULL,
    handler_claim_expires_at = NULL
WHERE id = $1
  AND handler_claim_token = $2
  AND handler_completed_at IS NULL
  AND failed_at IS NULL;

-- Unparseable body. $1 = SQS message id, $2 = raw body as JSON,
-- $3 = error jsonb. A redelivery inserts nothing.
INSERT INTO queue_message (
  id,
  message_type,
  payload,
  "group",
  metadata_root_message_id,
  metadata_publish_chain,
  dispatched_at,
  failed_at,
  error_thrown
) VALUES ($1, 'unparseable', $2, '{}', $1, '{}', NOW(), NOW(), $3)
ON CONFLICT (id) DO NOTHING;
```

`JSONB` rejects `\u0000`, and scraped text can contain it. Strip it when the message is enriched, and again when `error_thrown` is serialized. Otherwise the publish fails and takes the business write down with it, or a failure that quotes the bad input can never be recorded.

The control plane is that table plus `idempotency` (one row per side effect that must not run twice). A small CLI (`queue-messages failed list|summarize|get|replay`, `tree`, `delayed list` for rows with `dispatched_at` null) covers the 3am cases with plain SQL. `failed list` is `WHERE failed_at IS NOT NULL`. Replay clears the failure, resets both attempt counters, and calls `dispatchIfReady` on that same `id`. The update has to clear `dispatched_at` too, or that call finds nothing to send. If it fails again, `failed_at` is set again.

```sql
-- Replay the same id. $1 = message id.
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
WHERE id = $1
  AND failed_at IS NOT NULL;
```

One kind of failure never reaches the handler's `catch`. A worker that is killed on every attempt runs out of receives, and a message can outlive its retention. SQS has stopped delivering, the row still says dispatched, and neither the sweeper nor replay will touch it. An hourly scan turns those rows into ordinary failures. Report each one it returns like any other:

```sql
-- Lost after dispatch. $1 = source queue retention plus the longest
-- DelaySeconds, so SQS cannot still be about to deliver it.
UPDATE queue_message
SET failed_at = NOW(),
    error_thrown = '{"message": "Lost after dispatch"}',
    handler_claim_token = NULL,
    handler_claim_expires_at = NULL
WHERE dispatched_at < NOW() - $1::INTERVAL
  AND handler_completed_at IS NULL
  AND failed_at IS NULL
  AND (
    handler_claim_token IS NULL
    OR handler_claim_expires_at < NOW()
  )
RETURNING id, message_type;
```

Side-effect keys older than thirty days have already been reaped (Act XI), so a replay of an old failure can run those effects again: that thirty-day window is the dedupe horizon. Summarize by type before you replay a thousand poison payloads into another outage. Replay is itself a failure mode: replay while a confused operator also "fixes" data under the handler, or replay a whole type whose bug is still in production, and you turn a failure list into a self-inflicted retry storm. Prefer fixing forward, then replaying a sampled slice, then the rest.

The gap from Act V is still open: a failure nobody hears about. CloudWatch on SQS DLQ depth answers "did Lambda fail to handle something cleanly?"; it does not see a row whose `failed_at` was set on purpose and whose SQS message was then deleted. When `failed_at` is set, report to your error tracker with a fingerprint of `message.type` plus the error's fixed message string, and attach the payload, group, publish chain, and structured fields as context. Most trackers cluster on that fingerprint, so the first failure of a class pages and repeats join the same issue. That is why Act VI insists on stable error text: clustering collapses when every brief id or URL invents a new issue title. Depth alarms still matter for volume; the tracker is for _new_ failure classes.

## Act IX: fan out, then fan in

A brief is not one message. `brief/compile` has to enqueue a fetch per source, then synthesize only when those fetches are done, then notify. Hand-wiring that inside one handler puts the plan back in a single process's memory, which is Act II's failure one level down.

Once handlers publish children while handling a parent, the framework can propagate lineage automatically:

```ts
// Publishing from inside a handler whose message has an outbox row.
// A publish from anywhere else has no parent and becomes its own root.
parentMessageId = ambientOutboxRow
  ? messageBeingHandled.metadata.messageId
  : undefined
rootMessageId = ambientOutboxRow
  ? messageBeingHandled.metadata.rootMessageId
  : messageId
publishChain = [
  ...(messageBeingHandled?.metadata.publishChain ?? []),
  'queue/message/brief/compile.ts:204',
]
```

Fan-out is then a loop inside one transaction:

```ts
// Key order, so two workers on this handler cannot deadlock.
const ordered = sources.toSorted((a, b) => (a.id < b.id ? -1 : 1))

await transactional(async () => {
  for (const source of ordered) {
    await publishMessage({
      type: 'brief/fetchSource',
      payload: {
        briefId,
        sourceId: source.id,
        url: source.url,
      },
      group: message.group,
    })
  }

  await publishMessage(
    {
      type: 'brief/synthesize',
      payload: { briefId },
      group: message.group,
    },
    { delayUntilCompleted: message.metadata.messageId }, // Fan-in on this tree.
  )
})
```

`brief/synthesize` declares a natural `idempotencyKey` on its spec, the same way `brief/fetchSource` does, and the framework scopes both by the root (Act V). `delayUntilCompleted` can name the running `compile` row because that row committed when the brief was accepted. The waiter is inserted as a **continuation sibling**: its `metadata_parent_message_id` is the target's parent, not the target. It waits on the target's `subtree_completed_at`, so it fails the Act IV ready check and its own `afterCommit` leaves it alone. The join is what calls `dispatchIfReady`, once the target's subtree is complete.

The ownership tree carries wait edges on top, so the dependency structure is a graph. Inside a handler, `delayUntilCompleted` can name the current message, one of its direct children, a sibling, or an ancestor. The current message and its ancestors are still incomplete, so the waiter's parent is still open. Because the waiter hangs beside the target as a younger sibling, it cannot create a wait cycle. That covers fan-in (`synthesize` waits on `compile`), chained waiters (`notify` waits on `synthesize`), and sequential children (`step2` waits on `step1`). The foreign key alone would let you wait on a row in another tree, which breaks cycle freedom, independent reaping, and debugging one tree at a time. Keep the target inside the current tree.

A key is not enough to call two publishes the same operation. The lineage has to match too. Inside a handler, the existing row counts only if its root, its parent, and its `delay_until_completed` are the ones this publish would have written. From a web request, the existing row must itself be a root that waits on nothing. Anything else is a different operation that reused a key, and the publish throws. That is what catches a continuation with no step in its key.

A handler whose own message skipped `queue_message` (Act IV) has no row to be a parent. Its children start new trees: the parent stays null, the root is the new id, and the ingress `messageId` scopes their keys and stays on `publishChain`. Nothing can wait on that `messageId` either. Expose the delay target as `null` in such a handler and throw on `null`, so that `delayUntilCompleted: message.metadata.messageId` fails before the foreign key does. `undefined` means no wait.

<details class="callout">
<summary>Optimization: one insert for the fan-out</summary>

The loop makes one round trip per source. A large fan-out can collapse them: collect the rows in memory, sort them by key, and write one bulk `INSERT`. Pass the columns as arrays to `unnest`, so the statement text does not grow with the rows. Past 16 KB of text, RDS Proxy pins the session (Act X).

`Promise.all` does not help here. Every publish shares the one transaction connection, so Postgres still runs the inserts one after another, and nothing guarantees their order. What can run in parallel is staging the large payloads, before the transaction opens (Act XII).

The sends usually cost more than the inserts. `afterCommit` hooks run one at a time, so a hundred children are a hundred sends back to back. Register one hook that groups them into `SendMessageBatch` calls, with one claim and one mark per batch instead of per row. A batch claim locks many rows, so pick them in a subquery with `FOR NO KEY UPDATE SKIP LOCKED`, or two overlapping batches can deadlock.

</details>

If the process crashes before that commit, the children and the waiter roll back together, and redelivery runs the handler again. If it crashes after, while the hooks are sending, the unsent rows wait for the sweeper, and a handler that runs again finds its own children by key. Open the transaction around the publishes, not around the whole handler: a handler that fetches for ten minutes should not hold a connection while it does.

Three mistakes get past this. Leave out the waiter, and the subtree finishes with nobody to synthesize. Send a child with a hand-rolled `SendMessage` and no row, and the level check cannot see it, so the join can fire early. Let two message types publish each other forever, and only the depth cap from Act V stops them.

A stale worker is the fourth, and the transaction has to catch it. Inside a handler, `transactional` runs one more statement before it commits, to prove that this worker still owns the message:

```sql
-- Last check before fan-out commit.
-- $1 = ambient message id, $2 = handler claim token.
SELECT id
FROM queue_message
WHERE id = $1
  AND handler_claim_token = $2
  AND handler_completed_at IS NULL
  AND failed_at IS NULL
FOR NO KEY UPDATE;
```

If that finds nothing, the children and the waiter roll back, so a stale worker cannot add work under a parent that has already completed. When fan-out and handler completion share one transaction, the token-fenced completion `UPDATE` is that check. Do not run a second one after it, and roll back if it matches zero rows.

Insert the children in idempotency-key order. A stale worker and the new owner can both be fanning out the same handler, and a unique index makes the second insert of a key wait for the first transaction to finish. If one inserts A then B while the other inserts B then A, they deadlock, and Postgres may cancel the one that holds the lease. In the same order, the owner waits, the stale worker fails the last check and rolls back, and the owner goes on.

Taking that lock first looks like a simpler fix, and it is a different deadlock. A retried parent republishes a child that is completing: the insert waits for the child's row, and the child, bubbling up, waits for the parent's lock. Keep the check last.

The owner waits for as long as the stale transaction stays open, and a frozen worker never closes one. Set `idle_in_transaction_session_timeout` on the database role, where it does not pin a proxied session.

Handler return and subtree completion are two timestamps. `handler_completed_at` is set when the handler returns. `subtree_completed_at` is set once that has happened **and** every direct child has its own `subtree_completed_at`. Checking direct children is enough at any depth, because a child's `subtree_completed_at` already means its whole subtree is done.

Completion runs in one transaction, under `READ COMMITTED`:

1. Set `handler_completed_at` on this row, presenting the claim token.
2. In a new statement, look for a direct child that is still incomplete. If there is one, stop and commit. The last child will finish the job.
3. Otherwise set `subtree_completed_at` on the row. A leaf gets here at once.
4. Lock the parent. If its handler has returned, repeat from step 2 for it. Stop at the root.
5. After the commit, release the waiters of every row that completed, and delete the SQS receipt.

Steps 1 and 2 have to be separate statements. As one, the update can wait behind the last child's lock and then count the children with the snapshot it took before the wait. It misses the child that just finished, and nobody is left to look again. A child that is still incomplete can go on adding continuation siblings, because its own null `subtree_completed_at` keeps the parent open.

```sql
-- Handler returned. $1 = message id, $2 = handler claim token.
UPDATE queue_message
SET handler_completed_at = NOW(),
    handler_claim_token = NULL,
    handler_claim_expires_at = NULL
WHERE id = $1
  AND handler_claim_token = $2
  AND handler_completed_at IS NULL
  AND failed_at IS NULL
RETURNING *;

-- Lock the parent before its level check, and hold it until commit.
-- Two "last" children cannot both see an incomplete sibling and both
-- stop. NO KEY, so a child insert's FOR KEY SHARE is not blocked.
-- $1 = parent id.
SELECT id
FROM queue_message
WHERE id = $1
FOR NO KEY UPDATE;

-- Level complete? $1 = the row being closed: first the message whose
-- handler just returned, then each parent on the way up.
-- Incomplete children can still add continuation siblings under it.
SELECT 1
FROM queue_message
WHERE metadata_parent_message_id = $1
  AND subtree_completed_at IS NULL
LIMIT 1;
-- No rows, and this row's handler_completed_at IS NOT NULL
-- → this level is done; mark subtree_completed_at and continue.

-- Level done. $1 = message id.
UPDATE queue_message
SET subtree_completed_at = NOW()
WHERE id = $1
  AND handler_completed_at IS NOT NULL
  AND subtree_completed_at IS NULL;

-- Release waiters, from afterCommit. $1 = completed message id.
-- Then dispatchIfReady on each id.
SELECT id
FROM queue_message
WHERE delay_until_completed = $1
  AND dispatched_at IS NULL
  AND failed_at IS NULL
  AND handler_completed_at IS NULL;
```

When a parent completes and releases its waiter, bubbling still steps up to the grandparent. The waiter is a direct child of that grandparent, and incomplete, so bubbling stops there until the waiter finishes and bubbles up itself. The waiter joins on a whole subtree, but each hop only inspects **direct children**. Depth stays modest (keep trees under something like twenty), and with an index on `(metadata_parent_message_id, subtree_completed_at)` each hop is cheap.

The release query has to run after the commit, not only the sends. A handler can publish `step2`, waiting on `step1`, while `step1` is completing. Read inside the completion transaction, the query cannot see a waiter that has not committed, and that waiter's own `afterCommit` cannot see a completion that has not committed. Both walk away, and the waiter sits until the cron. Read after the commit, one of the two always sees the other.

Bubbling shares the completing message's transaction, so running it again is safe. A crash before the commit rolls it all back: no ancestor is left half-marked, and SQS redelivery runs it again. A crash after the commit and before the hook leaves the waiter undispatched, and the sweeper's waiter scan, below, picks up the release that never ran.

The hotspot to watch is a wide fan-out's parent row, not the bubble itself. Every child locks it for the level check, not only the last one, and holds it until commit, so siblings finish one at a time.

A join can also wait for something that never comes: a child that failed, hung, or was lost. Its waiter is not _ready_, so the alarm on ready undispatched rows stays quiet. Alarm on the age of the oldest parked waiter as well. The failed child says why, and Act VIII's scan produces one when SQS lost the message.

<details class="callout">
<summary>Alternative: a recursive check instead of bubbling</summary>

Bubbling writes the answer down one level at a time. A recursive query can work it out instead. Handler completion becomes one `UPDATE`, with no parent lock and no level check, and the `afterCommit` hook asks which waiters in the tree are free:

```sql
-- Waiters in one tree whose target has nothing left to run.
-- $1 = root id. Then dispatchIfReady on each id.
SELECT w.id
FROM queue_message w
WHERE w.metadata_root_message_id = $1
  AND w.delay_until_completed IS NOT NULL
  AND w.dispatched_at IS NULL
  AND w.failed_at IS NULL
  AND w.handler_completed_at IS NULL
  AND NOT EXISTS (
    WITH RECURSIVE subtree AS (
      SELECT id, handler_completed_at
      FROM queue_message
      WHERE id = w.delay_until_completed
      UNION ALL
      SELECT child.id, child.handler_completed_at
      FROM queue_message child
      JOIN subtree ON child.metadata_parent_message_id = subtree.id
    )
    SELECT 1
    FROM subtree
    WHERE handler_completed_at IS NULL
  );
```

It has to stay one statement. One statement reads one snapshot, and a handler commits its children no later than its own completion, so the query cannot see a finished parent without its children. Walk the tree in several statements and a join can fire early.

The gain is the parent lock: siblings no longer queue behind each other. The price is a walk of the target's subtree, once per waiter. It stops at the first unfinished message, so one or two waiters cost little, but a hundred waiters on a wide fan-out cost a hundred walks. You also lose the stored `subtree_completed_at`, which the dispatch claim, the waiter scan, and the reaper all read. Running the query only from the sweeper makes completion cheaper still, but then every join waits for the next tick. This design keeps bubbling for the stored timestamp.

</details>

<figure class="work-diagram">
<svg viewBox="0 0 720 260" role="img" aria-labelledby="d4-title d4-desc">
<title id="d4-title">Fan-in via delayUntilCompleted</title>
<desc id="d4-desc">Children complete over time; level completion bubbles up message rows; a synthesize message waiting on the parent enters SQS when that parent completes.</desc>
<defs><filter id="rgh-w4" x="-5%" y="-5%" width="110%" height="110%"><feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="2" seed="9" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="2.5"/></filter></defs>
<g class="d-ink" filter="url(#rgh-w4)">
<rect class="d-fill" x="40" y="40" width="200" height="180"/>
<rect class="d-dash" x="300" y="70" width="216" height="120"/>
<rect class="d-fill" x="564" y="90" width="140" height="80"/>
<path d="M240 100 C 270 100 280 100 300 100"/>
<path d="M516 130 L 560 130"/>
<path d="M560 130 l -8 -5 m 8 5 l -8 5"/>
</g>
<text x="56" y="28" class="d-t-label">sqs (running)</text>
<text x="56" y="78">source A ✓</text>
<text x="56" y="110">source B ✓</text>
<text x="56" y="142">source C …</text>
<text x="56" y="174" class="d-t-muted">message rows</text>
<text x="318" y="56" class="d-t-label">postgres</text>
<text x="318" y="110">synthesize</text>
<text x="318" y="138" class="d-t-accent">delayUntilCompleted</text>
<text x="318" y="166" class="d-t-muted">waiting on parent</text>
<text x="582" y="78" class="d-t-label">on complete</text>
<text x="582" y="128">synthesize</text>
<text x="582" y="152" class="d-t-muted">on SQS</text>
</svg>
<figcaption>Fan-in is a parked message plus level completion that bubbles toward the root after each handler.</figcaption>
</figure>

The other kind of wait is time. A delayed publish writes `delay_until_timestamp`. `dispatchIfReady` sends at once if it is due, sends with `DelaySeconds` if it falls within SQS's fifteen-minute native delay, and leaves a longer wait undispatched until the sweeper finds it inside that window. `dispatched_at` records that SQS has the message, not that a consumer can see it yet. Polling a slow vendor job becomes a `RescheduleError` with a delay, instead of a busy loop.

A row can carry both waits. It goes out only once the named message has `subtree_completed_at` and the timestamp is inside that window, so whichever arrives first leaves the row for the other. Joins do not wait for the schedule, because the completion's own `afterCommit` dispatches the waiter. This second scan is for the hook that never ran. Give it its own partial index, `queue_message_undispatched_waiters`, so it does not read thirty days of finished ones:

```sql
-- Sweeper: undispatched waiters whose target subtree has completed.
SELECT w.id
FROM queue_message w
JOIN queue_message target ON target.id = w.delay_until_completed
WHERE w.dispatched_at IS NULL
  AND w.delay_until_completed IS NOT NULL
  AND w.failed_at IS NULL
  AND w.handler_completed_at IS NULL
  AND target.subtree_completed_at IS NOT NULL
  AND (
    w.delay_until_timestamp IS NULL
    OR w.delay_until_timestamp <= NOW() + INTERVAL '15 minutes'
  )
  AND (
    w.dispatch_claim_token IS NULL
    OR w.dispatch_claim_expires_at < NOW()
  )
LIMIT 500;
```

One subtle correctness rule: if a message dead-letters, leave `subtree_completed_at` null. Waiters must not proceed on a failed branch as if success happened. Replay clears the failure on that same row and sends it again, so the row that eventually completes is the one the join is waiting on. That is easy to get wrong if "replay" means "publish a new message that looks similar."

## Act X: back pressure and fairness

When you fan out without bounds, one customer recompiling every brief in their workspace can starve others trying to reset their password. Before you reach for another scheduler, put a ceiling on the consumer:

1. **Reserved concurrency on the Lambda.** A hard ceiling on the function's concurrent executions, carved out of the account quota.
2. **Event source `maximum_concurrency`.** Stops one queue from pulling faster than you are willing to run ([per-source, not per-function](https://aws.amazon.com/blogs/compute/introducing-maximum-concurrency-of-aws-lambda-functions-when-using-amazon-sqs-as-an-event-source/)). It is a ceiling, not a reservation.
3. **In-process concurrency limits.** For what one handler does at once: remote calls, blob uploads.
4. **RDS Proxy in front of Postgres.** Lambda is spiky; a proxy multiplexes connections so a burst of workers does not open a thousand sessions into the primary. Multiplexing erodes when something [pins the session](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/rds-proxy-pinning.html): `SET` (but not `SET LOCAL` inside a transaction), SQL-level `PREPARE`, session-level advisory locks, or any statement over 16 KB. Keep handlers transaction-scoped. These caps bound the remaining control-plane traffic Act IV left on the primary: claims, completions, and fan-out inserts.

```hcl
resource "aws_db_proxy" "main" {
  name                   = "${var.project}-rds-proxy"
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

That is back pressure, which is not the same thing as fairness or priority. Caps have their own failure modes: set them too low and interactive latency grows while the queue ages; set them too high and the database gets hammered. A proxy does not save you from the second one once its sessions are pinned.

Fairness on a single standard queue you can now get almost for free: stamp a `MessageGroupId` (tenant id, or message type) on every publish and [SQS fair queues](https://aws.amazon.com/blogs/compute/building-resilient-multi-tenant-systems-with-amazon-sqs-fair-queues/) kick in automatically. When one group hogs consumer capacity, SQS deprioritizes its delivery so quiet groups keep flowing instead of aging behind it, with no consumer changes and no throughput limits. That single attribute blunts most noisy-neighbor incidents before you touch the architecture, provided the group id matches your actual contention axis.

Priority is a different ask. Standard SQS has **no priority field that affects dequeue order**: `priority: 'high'` in the JSON body does nothing, sorting a received batch reorders only one invoke's ten messages, and with Lambda event source mappings **you do not own the poll loop**. `MessageGroupId` does not change that: fairness means "nobody gets starved," and priority means "this tier always wins." If your broker were Postgres, `ORDER BY priority` with `SKIP LOCKED` would make single-table priority natural; it is one reason some teams stay on a DB broker for as long as they can. On SQS, priority means more queues.

<details class="callout">
<summary>Proposed: priority tiers and an adaptive governor</summary>

When interactive work must outrank bulk, the design looks like this: one queue per tier (`high`, `medium`, `low`), each with its own SQS DLQ, depth and age alarms, and event source mapping pointing at the **same handler code**. `publishMessage` uses a queue selector (a type→tier map at the publish chokepoint), and each mapping gets its own `maximum_concurrency` budget: high large, low small, function reserved concurrency at least the sum. Priority here means capacity share under contention, not "message 7 always runs before message 8." Expect the ops surface to multiply: alarms, IAM, Terraform, test fixtures, and the delayed-release path must all learn which queue receives which message.

Tiers also give you a lever when the database itself is overloaded. AWS has no built-in loop from RDS health to consumer throughput, but every actuator is runtime-adjustable: a small governor Lambda on an EventBridge schedule watches DB metrics (CPU, `DBLoad`, freeable memory) and walks the budgets down bulk-first with `UpdateEventSourceMapping`, then climbs back slowly as the metrics recover, the high tier flowing the whole time at whatever pace the database allows. The details that matter: scaling-config changes are not applied on the next poll (AWS publishes [a 90-second figure](https://aws.amazon.com/about-aws/whats-new/2024/02/aws-lambda-stream-queue-based-event-sources/) for Kafka, DocumentDB and MQ mappings and none for SQS, so plan for minutes), `maximum_concurrency` has a floor of 2, disabling the mapping (`Enabled: false`) is the true scale-to-zero (it stops polling, so receive counts do not inflate toward the redrive policy while paused), and recovery should climb back stepwise rather than jump to full against a warm backlog.

The alternative is to own the poll loop: run consumers as long-lived server processes that receive from high, then medium, then low, observe the same DB metrics directly, and adjust in-process without an event-source update lag. That enables strict "drain high first"; but you give up event source mapping, so scaling out the consumer fleet becomes its own design challenge (scaling on queue depth, partial-batch semantics, deploys). The framework above it does not change either way: typing, idempotency, DLQ, and fan-in stay put; only delivery moves.

</details>

## Act XI: reap what has finished

Every outbox publish inserts a `queue_message` row. Every side effect inserts an `idempotency` row. A finished brief is still all of those rows a year later, and nothing in the design reads them. SQS dropped the message long ago: four days after the send, or fourteen if it reached the DLQ.

Reap a whole tree, or leave it. A root is eligible when every row with that `metadata_root_message_id` has `subtree_completed_at` set, and the newest of those timestamps is older than thirty days. Scan candidate roots, then confirm with `NOT EXISTS`, instead of grouping the whole table:

```sql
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
LIMIT 500;
```

The `NOT EXISTS` rejects any row that shares the root id and is either still incomplete or finished at or after the cutoff. That covers a root-level continuation that finishes after the root's own subtree: the root can look old while a later sibling is still inside the thirty-day window. One incomplete child, one undispatched waiter, or one dead-lettered message keeps the tree. A row outside the tree that still points at it keeps it too: the foreign key will not let the delete through.

Repeat until a page comes back short or the deadline is near, as the sweeper does. One page of 500 an hour is 12,000 trees a day, and past that the table only grows. Delete each tree in one statement. Postgres checks default `NO ACTION` foreign keys at **end of statement**, so a self-contained tree deletes atomically without `DEFERRABLE`.

A root points `metadata_root_message_id` at itself, which is why the column can be `NOT NULL`: every row in a tree shares one key, including the root. A null on roots would force `COALESCE(metadata_root_message_id, id)` on every tree query, and that needs an expression index to stay cheap.

```sql
-- Reap one eligible tree. $1 = root id.
DELETE FROM queue_message
WHERE metadata_root_message_id = $1;
```

`idempotency` has no tree to belong to. A request that never published still wrote a key. Delete rows whose `completed_at` is older than the same thirty days. In-progress claims are not finished work: leave them for lease expiry, or delete only once `claim_expires_at` is a day in the past and `completed_at` is still null. The day matters: an `f` that outran its lease can still record that it finished, unless the row is already gone, and then the next caller runs it again. After a completed key is gone, a repeat of the operation is a new call. The provider's `Idempotency-Key` has usually expired by then, so this row was the last dedupe. That same thirty-day window is the horizon Act VIII named for replaying an old failure.

```sql
DELETE FROM idempotency
WHERE completed_at < NOW() - INTERVAL '30 days';

-- Optional. Expired unfinished claims are already free to take.
DELETE FROM idempotency
WHERE completed_at IS NULL
  AND claim_expires_at < NOW() - INTERVAL '1 day';
```

This is a second schedule on `queue_handler`, not a second pass inside the sweeper. Keep reserved concurrency strictly above the event-source `maximum_concurrency` (or run sweep/reap on a second function) so a saturated consumer fleet cannot throttle the cron that recovers crashed sends. The sweep runs frequently, because a crashed send and a due timestamp should not wait. The reaper can run hourly: a delete must not block a send, and a finished tree is in no hurry. On a scheduled event the function looks at which rule fired. The sweep selects ready ids and calls `dispatchIfReady`, which publishes to the queue this same function already consumes. The reaper deletes, and marks the rows SQS has lost as failed (Act VIII). Neither one runs the handlers in-process.

```hcl
resource "aws_cloudwatch_event_rule" "queue_sweep" {
  name                = "${var.project}-queue-sweep"
  schedule_expression = "rate(1 minute)"
}

resource "aws_cloudwatch_event_rule" "queue_reap" {
  name                = "${var.project}-queue-reap"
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

If either rule stops invoking, its work ages without bound. Alarm on failed invocations, and on three ages: ready undispatched rows, the oldest parked waiter, and the oldest fully completed tree.

## Act XII: store large messages as blobs

SQS caps bodies at 1 MiB. Source HTML, extracted text, and agent contexts blow through that routinely. The fix is the same primitive as the rest of the product's files: write the **payload** bytes to the [blob store](/writing/everything-is-a-blob), put a small pointer on the queue, and keep a real reference on the outbox row. Keep `type`, `group`, and `metadata` (including `attempts`) inline on SQS and authoritative in Postgres. Offloading the whole envelope would bake `attempts: 1` into an immutable object.

```ts
const LARGE_PAYLOAD_THRESHOLD_BYTES = 900 * 1024

const marshalPayload = async (payload: unknown) => {
  const encoded = JSON.stringify(payload)
  if (Buffer.byteLength(encoded, 'utf-8') <= LARGE_PAYLOAD_THRESHOLD_BYTES) {
    return { payload, blobStorageKey: null }
  }

  const key = createBlobKey({
    directory: 'OUTBOX_QUEUE_PAYLOADS',
    id: uuidV7(),
  })
  // Own session: inserts the PENDING registry row, then returns a signed PUT.
  const url = await store.presign(key, { operation: 'WRITE' })
  const put = await fetch(url, {
    method: 'PUT',
    headers: {
      'content-type': 'application/json',
      'if-none-match': '*',
    },
    body: encoded,
  })
  if (!put.ok) throw new Error('blob PUT failed')

  return {
    payload: { __largePayload: true, blobStorageKey: key },
    blobStorageKey: key,
  }
}
```

`publishMessage` writes that key into `queue_message.blob_storage_key` (`REFERENCES blob (id)`, nullable) and leaves `payload` null. The JSON pointer is what SQS carries in place of `payload`; the column is what the [blob registry](/writing/everything-is-a-blob) can see. A key buried only inside `payload` never enters the foreign-key graph, so the registry collector would never visit it when the reaper deletes the row. A `CHECK ((payload IS NULL) <> (blob_storage_key IS NULL))` keeps the row on one side or the other, so a multi-megabyte payload is not also TOASTed into Postgres WAL.

Consumers unmarshal transparently. Handlers never learn whether the payload arrived via SQS or S3. That is the point of a storage primitive: queue infrastructure uses it the same way an avatar uploader does. The 900 KiB threshold leaves headroom for the rest of the envelope, which still has to fit SQS's 1 MiB.

Call `marshalPayload` before the business transaction opens, and hand its result to `publishMessage`. Inside the transaction, the upload would hold the business connection, and `presign` would need a second one, which is the pool deadlock from Act VII. A `publishMessage` that meets an oversized payload nobody staged should throw.

Adoption is the opposite: it belongs inside. `store.adopt(key, bind)` joins the open transaction, and `bind` inserts the `queue_message` row. `adopt` commits the registry row as soon as `bind` returns, so on a duplicate publish `bind` has to throw. Run `adopt` in a savepoint (`tx.transaction`), throw when the returned id is not the one just minted, and catch it outside. The savepoint rolls back, the business transaction carries on, and the publish uses the existing row from Act IV. `adopt` also makes a HEAD request while the transaction is open, which is the price of checking that the object exists.

Savepoints share the one connection, so run them one at a time; overlapping ones let a duplicate's rollback undo another child's insert. Past sixty-four in one transaction, Postgres's per-session subtransaction cache overflows, and other sessions start paying for the lookups. A fan-out that wide should look up which keys already exist, adopt only the new ones in a single savepoint, and look again if one collides.

If a publish turns out to be a duplicate, or rolls back, its staged object is left behind an unreferenced `PENDING` row, which the blob essay's 24-hour abandoned-upload sweeper reaps. If the send succeeds and the object is missing, the handler fails and retries.

Outbox-backed bodies are durable references, not day-ephemeral objects. The row can outlive SQS retention (the reaper waits thirty days after the tree finishes; a dead-lettered tree waits until a replay completes it), so a fifteen-day lifecycle rule must not be what deletes them. Attach the same GC outbox trigger every other `blob_key` column gets (it is in the [appendix](#appendix-the-tables)). When the reaper deletes the `queue_message` row, the trigger nominates the key, and the collector removes the object once nothing else points at it.

Write those keys under `OUTBOX_QUEUE_PAYLOADS/`, a prefix with no object expiration. `LARGE_QUEUE_PAYLOADS/` is for no-row publishes from producers that can reach Postgres through the blob primitive: an `EPHEMERAL` registry row, `delete_after` stamped, and the fifteen-day lifecycle rule. Zero-database webhook ingress stays inline-only, as Act IV said.

## Act XIII: write down every way a message is lost

Many of the failure modes above are local to one act. Here they are as a loss checklist, plus a few that only show up once the whole path exists:

**Publish before the business write commits.** Act IV sends from `afterCommit`, after the write is visible. A send written in the transaction body still races rollback, and a worker can act on the old state of an update that has not committed yet. Nested publishes need both halves of the hook's promise: deferred to the root commit when a savepoint releases, and dropped when it rolls back.

**Crash between commit and a marked send.** The intent row committed with the brief. The sweeper calls `dispatchIfReady` while `dispatched_at` is null. The message is still lost if you mark dispatched before SQS accepts, if a late mark ignores the dispatch token, or if the sweeper ignores immediate rows. The opposite failure is a hook that throws: the client retries a write that already committed, and the brief exists twice. A handler that claims before the mark stamps `dispatched_at` and clears the dispatch claim, so the late mark updates zero rows. Alarm on the age of ready undispatched rows.

**Publish succeeds, client never sees the `202`.** Client retries; without idempotent create you get duplicate briefs and duplicate trees.

**Handler succeeds, delete from SQS fails.** Redelivery finds `handler_completed_at` set, skips the handler, and deletes the receipt. That works only if already-done counts as success.

**Handler fails after partial external side effects.** Per-side-effect records (`idempotent`) plus provider keys; message-level claims alone are not enough.

**Visibility timeout too short.** Second delivery starts; conflict path must not burn retry budget.

**Work longer than the Lambda invocation limit.** Retrying only burns the budget. Split it, continue it, reschedule it, or run that step off Lambda (Act VI).

**A worker is killed outright.** No `catch` runs. The batch stays hidden until visibility expires, three hours with these clocks, and then redelivery claims the expired lease. After the last receive the message lands in the AWS DLQ, and once source retention has passed, the hourly scan in Act VIII marks the row failed.

**Retention elapses with no successful consume.** SQS drops the message without moving it to a DLQ. The age alarm warns you about messages nobody picks up, but not about ones that keep failing. The hourly scan marks the row failed either way, so it can be replayed.

**Fan-in releases while a child is in the DLQ.** Prevented by leaving `subtree_completed_at` null on a failure; replay preserves ids. The join then waits for a person, so alarm on the oldest parked waiter.

**Partial fan-out or missing waiter after a crash.** Children and the waiter commit in one transaction (Act IX), and a handler that runs again finds them by key. A fan-out that never inserts the waiter finishes with no synthesizer.

**Timestamp-delayed backlog, cron silent.** Monitor cron invocations and the age of ready undispatched rows, immediate ones included, the way you monitor queue age.

**Oversized payload rejected by SQS.** The body is staged with `presign` and PUT before the intent commits, adopted inside the outbox transaction, and the row holds `blob_storage_key`. Zero-database ingress rejects oversized bodies instead.

**Poison message retries forever.** Cap retries; a `TerminalError` skips the budget; AWS redrive is a second line of defense, not the primary ops mechanism.

**The failure is recorded, then the SQS delete fails.** Redelivery sees `failed_at` and deletes again. In the other order, a delete without the update, the failure is gone.

**Dual DLQ confusion.** The AWS SQS DLQ catches "Lambda never handled this cleanly." A `queue_message` with `failed_at` set catches "the handler said this is done failing," with the payload and the error still on the row. Document both. Operate from Postgres.

**A failure with no class alert.** Setting `failed_at` and then deleting from SQS leaves the Act III alarm quiet. The first failure of a class pages; later rows with the same fingerprint do not.

"Atomic" here means the brief and the intent row, in one Postgres transaction. A single commit across SQS and Postgres does not exist. So the processor deletes from SQS only after the row says what happened, and the sweeper plus idempotent handlers cover the gap between the two.

## Act XIV: test, test, test

Mocking `publishMessage` means testing a path production never runs. The valuable tests create a queue, publish, consume through the real Lambda handler path, and assert on database state and what is left on the queue:

```ts
it('increments attempts on retryable errors', async () => {
  await runWithNewQueue(async () => {
    const enriched = await publishMessage({
      type: 'test/retryableError',
      payload: { shouldFail: true },
    })

    await consumeMessage()

    const row = await getQueueMessage(enriched.metadata.messageId)
    expect(row.metadataAttempts).toBe(2)
    expect(row.delayUntilTimestamp.getTime()).toBeGreaterThan(Date.now())

    // The old receipt is deleted, and the retry is waiting out its delay.
    expect(await queueCounts()).toEqual({ visible: 0, inFlight: 0, delayed: 1 })
  })
})
```

The helpers form a small vocabulary:

- `runWithNewQueue`: ephemeral LocalStack queue + DLQ for isolation
- `runWithQueue`: bind an existing URL into `AsyncLocalStorage` for the task
- `consumeMessage` / `consumeMessageBatch`: pull and process via the real path
- `queueCounts`: visible, in-flight, and delayed messages, from the queue attributes
- `drainMessages`: pull whatever remains off the queue, without running handlers
- `dispatchMessage`: in-process auto-handle for simple unit-style handler tests (use sparingly)

Assert parked work on the message row (`metadata_attempts` bumped, a `delay_until_timestamp` still in the future, and `dispatched_at` still null when that delay is longer than fifteen minutes), not by hoping SQS holds it. An empty receive proves little: a receipt you forgot to delete is hidden by visibility, and a delayed retry is hidden by its delay. The counts tell them apart.

Await the transaction that published before consuming, because the send happens in its `afterCommit`. Prefer `Promise.allSettled` outcomes and database facts over "the consumer promise rejected." Keep a few `test/*` message types registered even in production builds so LocalStack exercises the real registry path. These tests cover the SQS API, the envelope, the processor, and the database. They cannot show how AWS behaves under load: how fast Lambda adds pollers, when a batch closes early at 6 MB, how fair queues reorder a backlog, or when RDS Proxy pins a session.

The SQL in this essay has a suite of its own. The [proofs and load test](https://gist.github.com/oluwasayo/36332a57ad12fbbf60130ac1990464e6) read it straight from the essay's source and run it on PostgreSQL 19 and 18: every interleaving of the fan-in races, the deadlocks described above, and a soak of 1,500 messages with duplicates, retries, and expired leases.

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

The primitive grew one act at a time:

1. **Do the work in the request.** A handler that fetches, synthesizes, and notifies inside the HTTP request is lost when the process dies, and repeated when the client retries.
2. **Reply, and leave a promise running.** A floating promise is lost when the process crashes, and on Lambda it may never run.
3. **Accept the command, then queue the job.** SQS holds the message past the process. The brief and the send are still two commits.
4. **Record the intent, then send.** The `queue_message` row commits with the business write. `afterCommit` sends, and the sweeper covers a send that never marked.
5. **Type the message.** A Zod spec per type makes a wrong payload a compile error.
6. **Name the failure, then retry.** `TerminalError` stops at once. `RetryableError` and ordinary throws share a budget. `RescheduleError` waits without spending it. The retry is republish-then-delete.
7. **Claim the message, then the side effect.** The handler lease lives on `queue_message`. A side effect that must not run twice is a row in `idempotency`, and the remote service still needs its own `Idempotency-Key`.
8. **Keep the failed message in Postgres.** A failure sets `failed_at` and `error_thrown` on the existing row. Replay clears them and resends that same `id`. The first failure of a class pages.
9. **Fan out, then fan in.** Children and the waiter commit in one transaction. Level bubbling dispatches the waiter when `subtree_completed_at` is set.
10. **Back pressure, then fairness.** Reserved concurrency, RDS Proxy, and fair queues. Priority tiers stay proposed.
11. **Reap what has finished.** Thirty days after every row in a tree has `subtree_completed_at`, delete the tree and the old `idempotency` keys. Anything incomplete, undispatched, or dead-lettered stays.
12. **Store the large payload as a blob.** Payloads over 900 KiB become a pointer on the wire and a `blob_storage_key` foreign key on the row, written under `OUTBOX_QUEUE_PAYLOADS/` before the intent commits.
13. **Write down every way a message is lost.** The loss list: publish before commit, a send that never marks, a delete that fails, a child in the DLQ, a cron that goes quiet.
14. **Test the path you ship.** LocalStack, the real handler path, and assertions on the rows and the queue counts.

Priority tiers and the adaptive governor in Act X stay proposals. So does moving a single multi-hour step off Lambda when the tree cannot be split.

## What about established workflow products?

**Temporal** is the canonical workflow runtime: orchestration as a durable function backed by an event history. Activities retry under a [Retry Policy](https://docs.temporal.io/encyclopedia/retry-policies) by default; mark permanent failures non-retryable ([Application Failure](https://docs.temporal.io/best-practices/error-handling)). Workflow code must stay deterministic so the runtime can replay history after a worker crash or deploy. Changing orchestration logic for runs already in flight means [patching](https://docs.temporal.io/patching) (`patched` / `GetVersion`) or [worker versioning](https://docs.temporal.io/worker-versioning), not silently swapping the function body. Long histories use [Continue-As-New](https://docs.temporal.io/design-patterns/continue-as-new). Downstream protection is a real platform knob: put heavy Activities on a dedicated task queue and cap concurrency per worker with `maxConcurrentActivityTaskExecutions` and dispatch across the queue with the server-enforced `maxTaskQueueActivitiesPerSecond` ([rate-limit downstream APIs](https://docs.temporal.io/guides/rate-limit-downstream-apis)). You pay for another runtime, worker fleets, and determinism discipline; in return you get replayable history, durable sleeps, and signals. [Vercel Workflows](https://vercel.com/docs/workflows), [AWS Step Functions](https://aws.amazon.com/step-functions/), and Lambda [durable functions](https://docs.aws.amazon.com/lambda/latest/dg/durable-functions.html) are in the same class.

None of these joins your Postgres transaction. `INSERT brief` followed by `client.workflow.start(...)` is the same dual-write as Act III: the brief can commit and the start can fail (a brief nobody compiles), or the workflow can start and the transaction can roll back (a run acting on missing or stale state). Durability inside Temporal begins after a successful start. There are two clean ways across that boundary, and they produce very different systems:

1. **Keep the Postgres outbox (Act IV).** Postgres stays the place where mutations commit, whether they come from an HTTP handler, a migration, or an admin script. The transaction writes the brief and an intent row together, and `afterCommit` plus the sweeper (or a WAL CDC relay) start the Temporal workflow idempotently on a deterministic workflow ID. After a run closes, [Workflow Id Reuse Policy](https://docs.temporal.io/workflow-execution/workflowid-runid) decides whether that id may start again. The default allows it, so a relay that can retry after the run closes needs Reject Duplicate. The namespace retention period is how long a closed id stays visible to that check. Buying Temporal does not retire Act IV; it changes what the relay dispatches.
2. **Move the write into Temporal.** The HTTP handler writes nothing to Postgres. If the endpoint can return `202 Accepted` on a fresh ID, plain `StartWorkflow` is enough: it talks only to Temporal Server (no live worker on the HTTP path), and the first Activity inserts the brief row asynchronously. You give up synchronous DB validation and immediate read-after-write on Postgres. If the caller needs a response after the row commits, Temporal's answer is [Early Return](https://docs.temporal.io/design-patterns/early-return) (the [sync-head / async-tail](https://temporal.io/blog/fast-apis-with-durable-execution-using-temporal-update-with-start) pattern) using `Update-With-Start` (`executeUpdateWithStart` with a `WithStartWorkflowOperation` and a `workflowIdConflictPolicy`): Temporal records the start first, a fast Activity (or [Local Activity](https://docs.temporal.io/design-patterns/early-return-local-activities)) inserts the brief row idempotently, the Update returns the created brief to the caller, and the workflow keeps compiling in the background. A stable Update ID lets a retried `Update-With-Start` attach to the existing Update ([Update semantics](https://docs.temporal.io/sending-messages)).

That second path works, and it changes the structure of the app. **Once Temporal owns a mutation that needs the orchestration guarantee, that Postgres write cannot also be done outside the workflow** without bringing the dual-write problem back. Reads, and writes that do not start or advance that workflow, can still hit Postgres. With `Update-With-Start`, synchronous HTTP writes depend on both Temporal Server _and_ live workers, and they pay for the whole round trip before returning.

Temporal's messaging docs are explicit that, unlike `Signal-With-Start`, `Update-With-Start` is [not atomic](https://docs.temporal.io/sending-messages) if no worker answers or the Update times out: the caller can get an error while the workflow still starts, so the Activity that inserts the brief row still needs `workflowId` as an idempotency key, and retries rely on `workflowIdConflictPolicy`. Temporal stops being a background orchestrator and becomes the entrypoint to the write path.

[DBOS](https://docs.dbos.dev/architecture) is the exception, and the closest product to this design. It is a library that keeps workflow state in Postgres. You can [enqueue a workflow inside your own transaction](https://docs.dbos.dev/typescript/reference/client#enqueueintransaction), which is Act IV, and a [transaction step](https://docs.dbos.dev/typescript/tutorials/transaction-tutorial) commits your rows together with its checkpoint. The queue lives in Postgres too, so you take back the polling and the delivery spikes that Act III handed to SQS, and workflow code has to stay deterministic. If that trade suits you, start there.

If your work is multi-day processes with signals, sleeps, and versioned histories, buy Temporal and pick your write boundary up front: Postgres with an Act IV outbox, or Temporal with `Update-With-Start`. If your work is mostly "publish typed messages that fan out and sometimes wait," and you want Postgres as the one write boundary with a managed broker behind it, the design above is a fit for that narrower scope. Migrating later is possible (handlers are just functions), but tree semantics will not map 1:1 onto workflow histories.

Postgres-only still wins when you want the broker inside the same transaction and scale is modest: there is no gap between the commit and the send for a sweeper to cover. The outbox commits the intent with the work and keeps SQS as the broker. Raw SQS still wins for a single worker type with a single payload. A typed outbox with fan-in starts to earn its keep once a second worker type, a join, and an on-call rotation show up.

## Open questions

The acts close the failure modes that made the previous design wrong. They leave a second list: ceilings this primitive does not yet have an answer for. I would not change the primitive to dodge them. I also would not ship the current one past them without answering.

**What if a large message blob is too large to unmarshal into memory?** Act XII hides the offload: the handler sees a payload, whether it arrived on the wire or from S3. That payload is still a string, then JSON, then a Zod object, in the worker. A source dump or an agent context can clear the SQS 1 MiB cap and still blow the process. Stream the blob, hand the handler a key instead of a value, or refuse to put the corpus on the message at all: each of those breaks the "handlers never learn" promise in a different place. I have not picked.

**What if the table is large enough to shard?** Lineage is foreign keys: `metadata_root_message_id`, `metadata_parent_message_id`, `delay_until_completed`, `blob_storage_key`. Fan-in locks the parent and asks whether any child is still incomplete. Unique `(message_type, idempotency_key)` is global. None of that survives a cross-shard hop; Postgres has no such foreign key. Shard by tenant and a tree that stays inside one tenant is fine, until a waiter, a parent, or an idempotency key lives somewhere else. Shard by root id and the tree is co-located, until `idempotency` or the blob registry is not. The blob essay hits the same wall. Copying immutable bytes is an answer there. Copying a live tree is not.

**What if the publish rate is very high?** Every publish is an `INSERT` on the OLTP primary, in the same transaction as the business write. A fan-out of N sources is N child rows plus a waiter, then N `afterCommit` sends unless you batch. SQS is not the bottleneck; WAL, unique indexes, and the undispatched partial index are. Batching after commit keeps Act IV's atomicity: `SendMessageBatch` takes ten messages and a combined 1 MiB, and an HTTP 200 can still carry per-entry failures. Declarative partitioning in the same database also keeps that atomicity, as long as the partition key is in the primary key, the self-referential foreign keys, and the unique indexes. Moving the outbox off the brief's primary is the trade that gives the shared commit away. I do not know where that trade becomes mandatory.

**Is Postgres the right RDBMS, given how many `UPDATE`s this control plane does?** Claims, dispatch marks, completions, failures, and bubbling all update the same rows. Postgres MVCC writes a new tuple version each time. Updates that touch indexed columns (`subtree_completed_at`, `dispatched_at`, `handler_completed_at`, `failed_at`) cannot be HOT, so three of a message's five updates write new index entries, and the old versions sit until autovacuum. A wide fan-out's parent is a lock hotspot on top of that.

InnoDB's clustered primary key updates in place more often and keeps old versions in undo: a different failure mode (purge lag, not heap bloat). UUIDv7 keys suit that clustered index, because new rows land at its end instead of splitting pages in the middle. But this design deletes a self-referential tree in one statement, which Postgres allows because it checks default `NO ACTION` foreign keys at end of statement, while MySQL checks them row by row. I have not run the comparison. I do not know whether the answer is fillfactor and vacuum tuning, a completion counter on the parent, the recursive check from Act IX, or a different engine.

**What if a step has to wait for a person?** An editor has to approve the report before it goes out. Temporal has signals, and Step Functions has task tokens. This design can wait for a time or for another message, and a person is neither. The answer might come in a minute, in three weeks, or never. Two people might click at once, or one might click just as the deadline passes. A tree waiting on a person also looks just like a stuck one, so the alarm on the oldest parked waiter fires on healthy work. And if the report changes while the question is open, what did the click approve? Most of the pieces are already in these acts. Putting them together is an exercise for the reader.

**What if a deploy changes the handler or the payload schema while a tree is still running?** Temporal patches. Vercel pins a run to the deployment that started it. This design republishes typed messages into whatever code is live. A waiter enqueued last week can run tomorrow against a Zod spec that no longer accepts its payload, or against a fan-out that no longer inserts the same children. Version the type name (`brief/synthesize@v2`), pin a deployment id on the row, or refuse to deploy until the oldest tree has finished: three different products. I have not picked.

**What if you must delete or redact a tree that has not finished?** The reaper waits until every row has `subtree_completed_at` and thirty days have passed. A live brief is the opposite: children in flight, a waiter parked, blobs on a prefix with no object expiration. Right-to-be-forgotten, "stop this run," and a failure nobody will ever replay all want a delete that Act XI refuses. A cancel that sets `failed_at` and leaves the bytes, crypto-shredding, or a cooperative drain: each has a different blast radius for joins that have not fired yet.

**What if the control plane cannot be a single primary?** Claims and bubbling's `FOR NO KEY UPDATE` need the write node. A replica is fine for `queue-messages tree` until replica lag shows a waiter that the primary has already released. Multi-region is the same question with a partition in the middle. The design assumes one Postgres, in one region, next to the queue.

Most of those are research questions, not a backlog. Two are exceptions: the deploy question arrives with your first release, and the approval question with the first agent you don't trust to act alone. The primitive is still a typed outbox row, a broker, and a join that bubbles. The ceilings are where that stops being the whole story.

## Conclusion

The HTTP request is a conversation turn. Agents and pipelines need a place for the loop that used to live in a person's head. Whatever runs that loop needs retries, claims, lineage, and join barriers, not a folder of `sendMessage` helpers. Default to a battle-tested workflow engine like Temporal, DBOS, or Vercel Workflows when it fits your needs; the failure modes in these fourteen acts are hard enough that you should not own them by accident. Use Postgres as a broker when your atomicity needs require it and your scale allows. Build a task orchestrator like this only when its scope matches yours and you want durable fan-out trees without a second runtime.

Once thinking runs on the server, **work is a tree**, and trees need a primitive the same way blobs do.

## Appendix: the tables

`queue_message` is one row per publish: the envelope, the wait, the dispatch lease, and the handler lease. Its primary key is `id`. `idempotency_key` on that row is only unique together with `message_type`, and that pair names one `id`. A root row points `metadata_root_message_id` at its own `id`. `handler_completed_at` is set when the handler returns; `subtree_completed_at` is set when that handler has returned and every direct child has `subtree_completed_at`. `delay_until_completed` waits on the target's `subtree_completed_at`. The envelope's `metadata.timestamp` is stamped when the message is enriched (and filled from `created_at` when reconstructing a row for SQS). It is not a separate column: Postgres `created_at` is the durable clock, so application clock drift does not impact the record.

```sql
CREATE TABLE queue_message (
  id                              UUID PRIMARY KEY, -- UUIDv7 at publish; SQS id if the body never parsed
  message_type                    TEXT NOT NULL,
  payload                         JSONB, -- null iff blob_storage_key is set
  blob_storage_key                TEXT REFERENCES blob (id), -- null unless the payload was offloaded
  "group"                         JSONB NOT NULL DEFAULT '{}', -- tenant id and any other fairness axes
  idempotency_key                 TEXT, -- null when the handler declared none; unique per message_type
  metadata_root_message_id        UUID NOT NULL REFERENCES queue_message (id),
  metadata_parent_message_id      UUID REFERENCES queue_message (id),
  metadata_publish_chain          TEXT[] NOT NULL DEFAULT '{}',
  metadata_attempts               INT NOT NULL DEFAULT 1,
  metadata_conflict_reschedules   INT NOT NULL DEFAULT 0,
  delay_until_timestamp           TIMESTAMPTZ,
  delay_until_completed           UUID REFERENCES queue_message (id), -- waits on target's subtree_completed_at
  -- Held across a send that may already have reached SQS. Cleared when dispatched_at is set.
  dispatch_claim_token            UUID,
  dispatch_claim_expires_at       TIMESTAMPTZ,
  dispatched_at                   TIMESTAMPTZ,
  -- Held while the handler runs. A different lease from the dispatch claim.
  handler_claim_token             UUID,
  handler_claim_expires_at        TIMESTAMPTZ,
  handler_completed_at            TIMESTAMPTZ, -- set when the handler returns
  subtree_completed_at            TIMESTAMPTZ, -- left null on dead-letter; the join waits
  failed_at                       TIMESTAMPTZ,
  error_thrown                    JSONB,
  created_at                      TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  CONSTRAINT queue_message_payload_xor_blob
    CHECK ((payload IS NULL) <> (blob_storage_key IS NULL)),
  CONSTRAINT queue_message_failure_pair
    CHECK ((failed_at IS NULL) = (error_thrown IS NULL)),
  CONSTRAINT queue_message_handler_before_subtree
    CHECK (subtree_completed_at IS NULL OR handler_completed_at IS NOT NULL),
  CONSTRAINT queue_message_not_both_done_and_failed
    CHECK (handler_completed_at IS NULL OR failed_at IS NULL),
  CONSTRAINT queue_message_dispatch_claim_pair
    CHECK ((dispatch_claim_token IS NULL) = (dispatch_claim_expires_at IS NULL)),
  CONSTRAINT queue_message_handler_claim_pair
    CHECK ((handler_claim_token IS NULL) = (handler_claim_expires_at IS NULL)),
  CONSTRAINT queue_message_dispatch_claim_cleared
    CHECK (dispatched_at IS NULL OR dispatch_claim_token IS NULL),
  CONSTRAINT queue_message_handler_claim_cleared
    CHECK ((handler_completed_at IS NULL AND failed_at IS NULL) OR handler_claim_token IS NULL),
  CONSTRAINT queue_message_attempts_positive
    CHECK (metadata_attempts >= 1),
  CONSTRAINT queue_message_conflict_reschedules_nonnegative
    CHECK (metadata_conflict_reschedules >= 0),
  CONSTRAINT queue_message_does_not_wait_on_itself
    CHECK (delay_until_completed IS NULL OR delay_until_completed <> id),
  CONSTRAINT queue_message_does_not_parent_itself
    CHECK (metadata_parent_message_id IS NULL OR metadata_parent_message_id <> id)
);

-- One message per type and key.
CREATE UNIQUE INDEX queue_message_idempotency_key
  ON queue_message (message_type, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

-- Level check: are any direct children still incomplete?
CREATE INDEX queue_message_children
  ON queue_message (metadata_parent_message_id, subtree_completed_at);

-- tree CLI, reaper NOT EXISTS, and root FK delete checks.
CREATE INDEX queue_message_root
  ON queue_message (metadata_root_message_id, subtree_completed_at);

-- Reaper: candidate roots older than thirty days.
CREATE INDEX queue_message_reap_roots
  ON queue_message (subtree_completed_at)
  WHERE id = metadata_root_message_id
    AND subtree_completed_at IS NOT NULL;

-- Sweeper: ready, not waiting on another message, not failed, not completed.
CREATE INDEX queue_message_undispatched
  ON queue_message (COALESCE(delay_until_timestamp, created_at))
  WHERE dispatched_at IS NULL
    AND delay_until_completed IS NULL
    AND failed_at IS NULL
    AND handler_completed_at IS NULL;

-- Ops: the application DLQ is this partial index.
CREATE INDEX queue_message_failed
  ON queue_message (message_type, failed_at)
  WHERE failed_at IS NOT NULL;

-- Dispatched and unfinished: the scan for rows SQS has lost.
CREATE INDEX queue_message_in_flight
  ON queue_message (dispatched_at)
  WHERE dispatched_at IS NOT NULL
    AND handler_completed_at IS NULL
    AND failed_at IS NULL;

-- Waiters released when the named message's subtree completes.
-- Bubbling lookups and FK deletes.
CREATE INDEX queue_message_waiters
  ON queue_message (delay_until_completed)
  WHERE delay_until_completed IS NOT NULL;

-- Sweeper: undispatched waiters whose target has completed.
CREATE INDEX queue_message_undispatched_waiters
  ON queue_message (delay_until_completed)
  WHERE dispatched_at IS NULL
    AND delay_until_completed IS NOT NULL
    AND failed_at IS NULL
    AND handler_completed_at IS NULL;

-- blob GC: every DELETE FROM blob must find referencing queue_message rows.
CREATE INDEX queue_message_blob_storage_key
  ON queue_message (blob_storage_key)
  WHERE blob_storage_key IS NOT NULL;

-- blob GC: nominate the key when the row is reaped. The function and its
-- blob_gc_candidate table are in the blob essay.
CREATE TRIGGER queue_message_blob_gc
  AFTER UPDATE OF blob_storage_key OR DELETE
    ON queue_message
  FOR EACH ROW EXECUTE FUNCTION enqueue_blob_gc_candidate('blob_storage_key');
```

`idempotency` is a different table, one row per side-effect key: in progress while claimed, completed when `completed_at` is set.

```sql
CREATE TABLE idempotency (
  id                 TEXT PRIMARY KEY, -- one email, one charge, one webhook
  claim_token        UUID,
  claim_expires_at   TIMESTAMPTZ,
  completed_at       TIMESTAMPTZ, -- set when f succeeds; skip f on later calls
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  CONSTRAINT idempotency_claim_pair
    CHECK ((claim_token IS NULL) = (claim_expires_at IS NULL)),
  CONSTRAINT idempotency_claim_cleared_when_completed
    CHECK (completed_at IS NULL OR claim_token IS NULL),
  CONSTRAINT idempotency_incomplete_has_claim
    CHECK (completed_at IS NOT NULL OR claim_token IS NOT NULL)
);

CREATE INDEX idempotency_completed_at
  ON idempotency (completed_at)
  WHERE completed_at IS NOT NULL;

CREATE INDEX idempotency_expired_claims
  ON idempotency (claim_expires_at)
  WHERE completed_at IS NULL
    AND claim_expires_at IS NOT NULL;
```
