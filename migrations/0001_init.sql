-- Anime Tracker (云中TV) initial D1 schema
-- Matches production database structure

CREATE TABLE IF NOT EXISTS app_config (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS invites (
  code         TEXT PRIMARY KEY,
  max_uses     INTEGER NOT NULL DEFAULT 1,
  used_count   INTEGER NOT NULL DEFAULT 0,
  note         TEXT NOT NULL DEFAULT '',
  created_at   TEXT NOT NULL DEFAULT '',
  last_used_at TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS items (
  uid            TEXT NOT NULL,
  id             TEXT NOT NULL,
  rev            TEXT NOT NULL,
  media_type     TEXT NOT NULL DEFAULT 'anime',
  title          TEXT NOT NULL,
  status         TEXT NOT NULL DEFAULT '想看',
  watched        INTEGER NOT NULL DEFAULT 0,
  total          INTEGER NOT NULL DEFAULT 12,
  rating         REAL,
  tags           TEXT NOT NULL DEFAULT '[]',
  note           TEXT NOT NULL DEFAULT '',
  cover          TEXT NOT NULL DEFAULT '',
  summary        TEXT NOT NULL DEFAULT '',
  original_title TEXT NOT NULL DEFAULT '',
  air_date       TEXT NOT NULL DEFAULT '',
  studio         TEXT NOT NULL DEFAULT '',
  directors      TEXT NOT NULL DEFAULT '',
  actors         TEXT NOT NULL DEFAULT '',
  bgm_id         INTEGER,
  bgm_score      REAL,
  bgm_rank       INTEGER,
  douban_id      TEXT NOT NULL DEFAULT '',
  douban_score   REAL,
  imdb_id        TEXT NOT NULL DEFAULT '',
  tmdb_id        INTEGER,
  tmdb_type      TEXT NOT NULL DEFAULT '',
  tmdb_score     REAL,
  created_at     TEXT NOT NULL DEFAULT '',
  updated_at     TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (uid, id)
);

CREATE INDEX IF NOT EXISTS idx_items_rank ON items(status, media_type);
CREATE INDEX IF NOT EXISTS idx_items_uid_updated ON items(uid, updated_at DESC);

CREATE TABLE IF NOT EXISTS login_attempts (
  identifier   TEXT PRIMARY KEY,
  fail_count   INTEGER NOT NULL DEFAULT 0,
  window_start INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS play_progress (
  uid        TEXT NOT NULL,
  key        TEXT NOT NULL,
  record     TEXT NOT NULL DEFAULT '{}',
  updated_at TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (uid, key)
);

CREATE TABLE IF NOT EXISTS user_integrations (
  uid              TEXT PRIMARY KEY,
  username         TEXT NOT NULL DEFAULT '',
  role             TEXT NOT NULL DEFAULT 'user',
  calendar_token   TEXT NOT NULL UNIQUE,
  webhook_token    TEXT NOT NULL UNIQUE,
  api_token        TEXT NOT NULL UNIQUE,
  auto_add_unknown INTEGER NOT NULL DEFAULT 0,
  webhook_logs     TEXT NOT NULL DEFAULT '[]',
  updated_at       TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS users (
  username_lower  TEXT PRIMARY KEY,
  uid             TEXT NOT NULL UNIQUE,
  username        TEXT NOT NULL,
  salt            TEXT NOT NULL DEFAULT '',
  password_hash   TEXT NOT NULL DEFAULT '',
  role            TEXT NOT NULL DEFAULT 'user',
  created_at      TEXT NOT NULL DEFAULT '',
  disabled        INTEGER NOT NULL DEFAULT 0,
  invited_by_code TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS watch_history (
  uid        TEXT NOT NULL,
  item_id    TEXT NOT NULL,
  revision   INTEGER NOT NULL DEFAULT 0,
  doc        TEXT NOT NULL DEFAULT '{}',
  updated_at TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (uid, item_id)
);
