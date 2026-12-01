-- Draft reference PostgreSQL DDL, written from architecture spec p19 (and p14, p17, p22).
-- Not the original storage.sql. Table names and the columns marked [arch p19] are from the spec.
-- Every other column is draft.

CREATE TABLE boards (
  id            text PRIMARY KEY,
  tenant_id     text NOT NULL,                       -- [arch p19]
  title         text NOT NULL,
  epoch         integer NOT NULL DEFAULT 1 CHECK (epoch >= 1),   -- [arch p19]
  head          bigint  NOT NULL DEFAULT 0 CHECK (head >= 0),    -- [arch p19]
  acl_rev       bigint  NOT NULL DEFAULT 0,          -- [arch p19] incremented on authorization changes
  rules_version text NOT NULL,                       -- [arch p19] one rules version per room epoch
  engine        text NOT NULL CHECK (engine IN ('yjs-v1', 'ot-v1')),  -- [arch p11]
  export_policy jsonb NOT NULL DEFAULT '{}'::jsonb,  -- revisions R-09
  created_at    timestamptz NOT NULL DEFAULT now(),
  deleted_at    timestamptz
);
CREATE INDEX boards_tenant ON boards (tenant_id);

-- Board and first owner are created in one transaction. At least one owner always. [arch p19]
CREATE TABLE members (
  board_id  text NOT NULL REFERENCES boards (id),
  actor_id  text NOT NULL,
  role      text NOT NULL CHECK (role IN ('owner', 'editor', 'commenter', 'viewer')),
  added_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (board_id, actor_id)
);

-- Only a hash of the secret is stored. The secret is returned once, at creation. [arch p17]
CREATE TABLE invites (
  id           text PRIMARY KEY,
  board_id     text NOT NULL REFERENCES boards (id),
  role         text NOT NULL CHECK (role IN ('editor', 'commenter', 'viewer')),
  secret_hash  bytea NOT NULL UNIQUE,
  target       jsonb,                                -- section, object or comment [product p10]
  max_uses     integer NOT NULL DEFAULT 1 CHECK (max_uses >= 1),
  use_count    integer NOT NULL DEFAULT 0 CHECK (use_count >= 0 AND use_count <= max_uses),
  expires_at   timestamptz NOT NULL,
  revoked_at   timestamptz,
  created_by   text NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX invites_board ON invites (board_id);

-- Primary key is (board_id, epoch, seq). txn_id is unique per board. [arch p19]
CREATE TABLE commits (
  board_id   text    NOT NULL REFERENCES boards (id),
  epoch      integer NOT NULL,
  seq        bigint  NOT NULL CHECK (seq >= 1),
  txn_id     text    NOT NULL,
  actor_id   text    NOT NULL,
  ops        jsonb   NOT NULL,                       -- normalized public ops [arch p18]
  undo       jsonb   NOT NULL,                       -- prior values, last writer, inverse description [arch p15]
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (board_id, epoch, seq),
  UNIQUE (board_id, txn_id)
);

-- Personal history heads are updated with the commit and receipt. [R-25]
CREATE TABLE actor_history (
  board_id     text    NOT NULL REFERENCES boards (id),
  epoch        integer NOT NULL,
  actor_id     text    NOT NULL,
  revision     bigint  NOT NULL CHECK (revision >= 0),
  undo_ids     text[]  NOT NULL,
  redo_ids     text[]  NOT NULL,
  undo_trimmed boolean NOT NULL,
  redo_trimmed boolean NOT NULL,
  PRIMARY KEY (board_id, epoch, actor_id)
);

-- A receipt stores actor, payload digest and acceptance or rejection. Kept permanently. [arch p14, p19]
CREATE TABLE receipts (
  board_id       text  NOT NULL REFERENCES boards (id),
  txn_id         text  NOT NULL,
  actor_id       text  NOT NULL,
  payload_digest bytea NOT NULL,
  accepted       boolean NOT NULL,
  epoch          integer,
  seq            bigint,
  result         jsonb NOT NULL,                     -- ack body or Problem
  created_at     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (board_id, txn_id)
);

-- Deleted ids retained through compaction so they cannot be resurrected. [arch p15, p19]
CREATE TABLE tombstones (
  board_id text    NOT NULL REFERENCES boards (id),
  epoch    integer NOT NULL,
  id       text    NOT NULL,
  seq      bigint  NOT NULL,
  PRIMARY KEY (board_id, epoch, id)
);

-- Portable scene plus engine state. Readable before its reference is published. [arch p19]
CREATE TABLE checkpoints (
  id         text PRIMARY KEY,
  board_id   text    NOT NULL REFERENCES boards (id),
  epoch      integer NOT NULL,
  seq        bigint  NOT NULL CHECK (seq >= 0),
  digest     bytea   NOT NULL,                       -- canonical digest [arch p24]
  object_key text    NOT NULL,                       -- checkpoint document in object storage
  private    boolean NOT NULL DEFAULT false,         -- restore baseline [arch p19]
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (board_id, epoch, seq)
);

-- A named version pins an immutable checkpoint and asset set. [arch p19]
CREATE TABLE versions (
  id            text PRIMARY KEY,
  board_id      text NOT NULL REFERENCES boards (id),
  checkpoint_id text NOT NULL REFERENCES checkpoints (id),
  name          text NOT NULL,
  asset_ids     text[] NOT NULL,
  created_by    text NOT NULL,
  restored_from text REFERENCES versions (id),       -- restoring actor is created_by [product p10]
  created_at    timestamptz NOT NULL DEFAULT now()
);

-- Assets are pending or ready. [arch p19] Keys are assigned by the service. [arch p22]
CREATE TABLE assets (
  id          text NOT NULL,
  board_id    text NOT NULL REFERENCES boards (id),
  sha256      bytea  NOT NULL,
  media_type  text   NOT NULL CHECK (media_type IN ('image/png', 'image/jpeg', 'image/webp')),
  size_bytes  bigint NOT NULL CHECK (size_bytes BETWEEN 1 AND 26214400),
  width       integer NOT NULL,
  height      integer NOT NULL,
  name        text   NOT NULL,
  state       text   NOT NULL CHECK (state IN ('pending', 'ready')),
  object_key  text   NOT NULL,
  preview_sha256 bytea,
  preview_media_type text CHECK (preview_media_type IN ('image/png', 'image/jpeg', 'image/webp')),
  preview_size_bytes bigint CHECK (preview_size_bytes BETWEEN 1 AND 26214400),
  preview_stored boolean NOT NULL DEFAULT false,
  upload_key  text   NOT NULL,                       -- retrying an upload key makes no duplicate [product p24]
  created_by  text   NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (board_id, id),
  UNIQUE (board_id, upload_key)
);

-- Thread anchors keep the last world position. Restoring the canvas does not rewind comments. [arch p19]
CREATE TABLE threads (
  id             text PRIMARY KEY,
  board_id       text NOT NULL REFERENCES boards (id),
  anchor_kind    text NOT NULL CHECK (anchor_kind IN ('point', 'node', 'part')),
  anchor_node    text,
  anchor_part    text,
  last_world_x   double precision NOT NULL,
  last_world_y   double precision NOT NULL,
  target_missing boolean NOT NULL DEFAULT false,
  resolved_at    timestamptz,
  created_by     text NOT NULL,
  created_at     timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE comments (
  id         text PRIMARY KEY,
  thread_id  text NOT NULL REFERENCES threads (id),
  author_id  text NOT NULL,
  body       text NOT NULL,
  edited_at  timestamptz,
  deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Private records such as per-person votes. Never in Scene, snapshots or broadcasts. [arch p19]
CREATE TABLE plugin_private_state (
  board_id  text    NOT NULL REFERENCES boards (id),
  epoch     integer NOT NULL,
  plugin_id text    NOT NULL,
  key       text    NOT NULL,
  value     jsonb   NOT NULL,
  PRIMARY KEY (board_id, epoch, plugin_id, key)
);

-- Written in the same transaction as the commit. Delivered at least once. [arch p14, p19]
CREATE TABLE outbox (
  id           bigserial PRIMARY KEY,
  board_id     text NOT NULL REFERENCES boards (id),
  epoch        integer NOT NULL,
  seq          bigint,                               -- null for side-resource notifications
  kind         text NOT NULL,
  payload      jsonb NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  delivered_at timestamptz
);
CREATE INDEX outbox_undelivered ON outbox (created_at) WHERE delivered_at IS NULL;

-- Author, time, affected objects and outcome of each shared transaction. [product p10, arch p19]
CREATE TABLE audit_events (
  id         bigserial PRIMARY KEY,
  board_id   text NOT NULL REFERENCES boards (id),
  epoch      integer NOT NULL,
  seq        bigint,
  actor_id   text NOT NULL,
  actor_name text,
  description text,
  kind       text NOT NULL,
  affected   text[] NOT NULL DEFAULT '{}',
  outcome    text NOT NULL,
  request_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_board_time ON audit_events (board_id, id);

-- Keyed by tenant, actor, resource route and request key. [arch p19]
CREATE TABLE http_idempotency (
  tenant_id      text NOT NULL,
  actor_id       text NOT NULL,
  route          text NOT NULL,
  request_key    text NOT NULL,
  payload_digest bytea NOT NULL,
  status         integer NOT NULL,
  response       jsonb NOT NULL,
  created_at     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, actor_id, route, request_key)
);

-- Single-use, short-lived WebSocket tickets. [arch p13, p22; table is draft]
CREATE TABLE ws_tickets (
  ticket_hash bytea PRIMARY KEY,
  board_id    text NOT NULL REFERENCES boards (id),
  actor_id    text NOT NULL,
  expires_at  timestamptz NOT NULL,
  used_at     timestamptz
);
