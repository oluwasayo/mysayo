CREATE TABLE brief (
  id    UUID PRIMARY KEY,
  title TEXT NOT NULL
);

CREATE TABLE blob (
  id            TEXT PRIMARY KEY,
  state         TEXT NOT NULL DEFAULT 'PENDING',
  durability    TEXT NOT NULL DEFAULT 'DURABLE',
  content_type  TEXT,
  size_bytes    BIGINT,
  delete_after  TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  committed_at  TIMESTAMPTZ,
  CONSTRAINT blob_committed_facts
    CHECK (state <> 'COMMITTED' OR (content_type IS NOT NULL AND size_bytes IS NOT NULL))
);

CREATE TABLE queue_message (
  id                              UUID PRIMARY KEY,
  message_type                    TEXT NOT NULL,
  payload                         JSONB,
  blob_storage_key                TEXT REFERENCES blob (id),
  scope                           JSONB NOT NULL DEFAULT '{}',
  idempotency_key                 TEXT,
  metadata_root_message_id        UUID NOT NULL REFERENCES queue_message (id),
  metadata_parent_message_id      UUID REFERENCES queue_message (id),
  metadata_publish_chain          TEXT[] NOT NULL DEFAULT '{}',
  metadata_attempts               INT NOT NULL DEFAULT 1,
  metadata_conflict_reschedules   INT NOT NULL DEFAULT 0,
  delay_until_timestamp           TIMESTAMPTZ,
  delay_until_completed           UUID REFERENCES queue_message (id),
  dispatch_claim_token            UUID,
  dispatch_claim_expires_at       TIMESTAMPTZ,
  dispatched_at                   TIMESTAMPTZ,
  handler_claim_token             UUID,
  handler_claim_expires_at        TIMESTAMPTZ,
  handler_completed_at            TIMESTAMPTZ,
  subtree_completed_at            TIMESTAMPTZ,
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

CREATE UNIQUE INDEX queue_message_idempotency_key
  ON queue_message (message_type, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE INDEX queue_message_children
  ON queue_message (metadata_parent_message_id, subtree_completed_at);

CREATE INDEX queue_message_root
  ON queue_message (metadata_root_message_id, subtree_completed_at);

CREATE INDEX queue_message_undispatched
  ON queue_message (COALESCE(delay_until_timestamp, created_at))
  WHERE dispatched_at IS NULL
    AND delay_until_completed IS NULL
    AND failed_at IS NULL
    AND handler_completed_at IS NULL;

CREATE INDEX queue_message_waiters
  ON queue_message (delay_until_completed)
  WHERE delay_until_completed IS NOT NULL;

CREATE INDEX queue_message_undispatched_waiters
  ON queue_message (delay_until_completed)
  WHERE dispatched_at IS NULL
    AND delay_until_completed IS NOT NULL
    AND failed_at IS NULL
    AND handler_completed_at IS NULL;

CREATE TABLE idempotency (
  id                 TEXT PRIMARY KEY,
  claim_token        UUID,
  claim_expires_at   TIMESTAMPTZ,
  completed_at       TIMESTAMPTZ,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT idempotency_claim_pair
    CHECK ((claim_token IS NULL) = (claim_expires_at IS NULL)),
  CONSTRAINT idempotency_claim_cleared_when_completed
    CHECK (completed_at IS NULL OR claim_token IS NULL),
  CONSTRAINT idempotency_incomplete_has_claim
    CHECK (completed_at IS NOT NULL OR claim_token IS NOT NULL)
);
