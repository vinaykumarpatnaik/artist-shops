-- Money is in cents, lengths in millimetres, times in milliseconds since 1970.

CREATE TABLE artists (
  id         TEXT PRIMARY KEY,
  name       TEXT NOT NULL,
  place      TEXT NOT NULL DEFAULT '',
  line       TEXT NOT NULL DEFAULT '',
  story      TEXT NOT NULL DEFAULT '',
  active     BOOLEAN NOT NULL DEFAULT TRUE,
  version    INT NOT NULL DEFAULT 1,
  created_at BIGINT NOT NULL
);

CREATE TABLE people (
  email     TEXT PRIMARY KEY CHECK (email = lower(email)),
  name      TEXT NOT NULL,
  role      TEXT NOT NULL CHECK (role IN ('ARTIST', 'OWNER')),
  artist_id TEXT REFERENCES artists (id),
  CHECK ((role = 'ARTIST') = (artist_id IS NOT NULL))
);
CREATE INDEX people_artist ON people (artist_id);

CREATE TABLE works (
  id           TEXT PRIMARY KEY,
  artist_id    TEXT NOT NULL REFERENCES artists (id),
  title        TEXT NOT NULL,
  kind         TEXT NOT NULL,
  medium       TEXT NOT NULL,
  year         INT NOT NULL,
  words        TEXT NOT NULL,
  image        TEXT NOT NULL,
  alt          TEXT NOT NULL,
  width        INT NOT NULL CHECK (width >= 0),
  height       INT NOT NULL CHECK (height >= 0),
  feelings     TEXT[] NOT NULL,
  colors       TEXT[] NOT NULL,
  subjects     TEXT[] NOT NULL,
  state        TEXT NOT NULL CHECK (state IN ('draft', 'live', 'hidden')),
  published_at BIGINT,
  version      INT NOT NULL DEFAULT 1,
  created_at   BIGINT NOT NULL,
  CHECK (state <> 'live' OR published_at IS NOT NULL)
);
CREATE INDEX works_artist ON works (artist_id);
CREATE INDEX works_live ON works (published_at) WHERE state = 'live';

-- The last line of defense: whatever the code does, stock can't go below zero.
CREATE TABLE choices (
  sku      TEXT PRIMARY KEY,
  work_id  TEXT NOT NULL REFERENCES works (id),
  position INT NOT NULL,
  label    TEXT NOT NULL,
  width    INT NOT NULL CHECK (width > 0),
  height   INT NOT NULL CHECK (height > 0),
  price    BIGINT NOT NULL CHECK (price > 0),
  stock    INT NOT NULL CHECK (stock >= 0),
  edition  INT CHECK (edition > 0)
);
CREATE INDEX choices_work ON choices (work_id, position);

CREATE TABLE pictures (
  name       TEXT PRIMARY KEY,
  artist_id  TEXT NOT NULL REFERENCES artists (id),
  data       BYTEA NOT NULL,
  width      INT NOT NULL,
  height     INT NOT NULL,
  -- Set once a work has shown it. Those are kept for good, because past orders show them too.
  used       BOOLEAN NOT NULL DEFAULT FALSE,
  created_at BIGINT NOT NULL
);
CREATE INDEX pictures_artist ON pictures (artist_id);

-- Stock taken for an order. "asked" and "answer" let the same request be answered the same way again.
CREATE TABLE holds (
  id         TEXT PRIMARY KEY,
  state      TEXT NOT NULL CHECK (state IN ('held', 'kept', 'released')),
  asked      TEXT,
  answer     TEXT,
  made_at    BIGINT NOT NULL,
  expires_at BIGINT NOT NULL,
  kept_at    BIGINT
);
CREATE INDEX holds_waiting ON holds (expires_at) WHERE state = 'held';
CREATE INDEX holds_unused ON holds (made_at) WHERE state = 'released' AND kept_at IS NULL;

CREATE TABLE hold_lines (
  hold_id    TEXT NOT NULL REFERENCES holds (id) ON DELETE CASCADE,
  sku        TEXT NOT NULL REFERENCES choices (sku) ON DELETE CASCADE,
  qty        INT NOT NULL CHECK (qty > 0),
  given_back BOOLEAN NOT NULL DEFAULT FALSE,
  PRIMARY KEY (hold_id, sku)
);
CREATE INDEX hold_lines_sku ON hold_lines (sku);
