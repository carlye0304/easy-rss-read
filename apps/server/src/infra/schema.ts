const RSS_CONFIG_SQL = `
CREATE TABLE IF NOT EXISTS rss_config (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  url TEXT NOT NULL DEFAULT '',
  user TEXT NOT NULL DEFAULT '',
  pass TEXT NOT NULL DEFAULT '',
  api_pass TEXT NOT NULL DEFAULT '',
  last_sync INTEGER,
  last_error TEXT NOT NULL DEFAULT ''
);`

const FEEDS_SQL = `
CREATE TABLE IF NOT EXISTS feeds (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL DEFAULT '',
  url TEXT NOT NULL DEFAULT '',
  site_url TEXT NOT NULL DEFAULT '',
  icon_url TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT '',
  unread INTEGER NOT NULL DEFAULT 0,
  sort INTEGER NOT NULL DEFAULT 0
);`

const ARTICLES_SQL = `
CREATE TABLE IF NOT EXISTS articles (
  id TEXT PRIMARY KEY,
  remote_id TEXT NOT NULL DEFAULT '',
  feed_id TEXT NOT NULL DEFAULT '',
  feed_title TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL DEFAULT '',
  url TEXT NOT NULL DEFAULT '',
  author TEXT NOT NULL DEFAULT '',
  html TEXT NOT NULL DEFAULT '',
  summary TEXT NOT NULL DEFAULT '',
  words INTEGER NOT NULL DEFAULT 0,
  pub_at INTEGER NOT NULL DEFAULT 0,
  read INTEGER NOT NULL DEFAULT 0,
  starred INTEGER NOT NULL DEFAULT 0,
  clean_on INTEGER NOT NULL DEFAULT 1,
  read_pid TEXT,
  read_ratio REAL,
  read_at INTEGER,
  dirty INTEGER NOT NULL DEFAULT 0,
  synced_at INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_articles_feed ON articles(feed_id, pub_at DESC);
CREATE INDEX IF NOT EXISTS idx_articles_pub ON articles(pub_at DESC);`

const AI_CACHE_SQL = `
CREATE TABLE IF NOT EXISTS art_ai_cache (
  article_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  key TEXT NOT NULL DEFAULT '',
  data TEXT NOT NULL,
  engine TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (article_id, kind, key)
);
CREATE TABLE IF NOT EXISTS trans_cache (
  hash TEXT PRIMARY KEY,
  src TEXT NOT NULL,
  trans TEXT NOT NULL,
  engine TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);`

const WORDS_SQL = `
CREATE TABLE IF NOT EXISTS word_cache (
  key TEXT PRIMARY KEY,
  lemma TEXT NOT NULL,
  ipa TEXT NOT NULL DEFAULT '',
  pos TEXT NOT NULL DEFAULT '',
  meaning TEXT NOT NULL DEFAULT '',
  audio TEXT NOT NULL DEFAULT '',
  engine TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS word_looks (
  lemma TEXT PRIMARY KEY,
  looks INTEGER NOT NULL DEFAULT 0,
  last_at INTEGER NOT NULL
);`

const CARDS_SQL = `
CREATE TABLE IF NOT EXISTS cards (
  id TEXT PRIMARY KEY,
  article_id TEXT,
  pid TEXT,
  sid TEXT,
  text TEXT NOT NULL,
  trans TEXT NOT NULL DEFAULT '',
  targets TEXT NOT NULL DEFAULT '[]',
  title TEXT NOT NULL DEFAULT '',
  feed_title TEXT NOT NULL DEFAULT '',
  color TEXT NOT NULL DEFAULT '',
  due_at INTEGER NOT NULL,
  interval REAL NOT NULL DEFAULT 0,
  ease REAL NOT NULL DEFAULT 2.5,
  reps INTEGER NOT NULL DEFAULT 0,
  lapses INTEGER NOT NULL DEFAULT 0,
  stability REAL NOT NULL DEFAULT 0,
  last_at INTEGER,
  created_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_cards_sent ON cards(article_id, sid);
CREATE INDEX IF NOT EXISTS idx_cards_due ON cards(due_at);
CREATE TABLE IF NOT EXISTS card_reviews (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  card_id TEXT NOT NULL,
  grade TEXT NOT NULL,
  at INTEGER NOT NULL,
  prev_srs TEXT
);
CREATE INDEX IF NOT EXISTS idx_reviews_at ON card_reviews(at);`

const BOARDS_SQL = `
CREATE TABLE IF NOT EXISTS boards (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL DEFAULT '',
  color TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS map_nodes (
  id TEXT PRIMARY KEY,
  board_id TEXT NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  text TEXT NOT NULL DEFAULT '',
  summary TEXT NOT NULL DEFAULT '',
  color TEXT NOT NULL DEFAULT '',
  article_id TEXT,
  pid TEXT,
  sid TEXT,
  source_id TEXT,
  title TEXT NOT NULL DEFAULT '',
  x REAL NOT NULL DEFAULT 0,
  y REAL NOT NULL DEFAULT 0,
  w REAL,
  h REAL,
  shape TEXT NOT NULL DEFAULT 'card',
  free INTEGER NOT NULL DEFAULT 0,
  card_id TEXT,
  inbox INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  parent_id TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  collapsed INTEGER NOT NULL DEFAULT 0,
  card_title TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  tag_color TEXT NOT NULL DEFAULT '',
  is_frame INTEGER NOT NULL DEFAULT 0,
  extra_json TEXT NOT NULL DEFAULT '[]'
);
CREATE INDEX IF NOT EXISTS idx_nodes_board ON map_nodes(board_id);
CREATE INDEX IF NOT EXISTS idx_nodes_article ON map_nodes(article_id);
CREATE TABLE IF NOT EXISTS map_edges (
  id TEXT PRIMARY KEY,
  board_id TEXT NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
  from_id TEXT NOT NULL REFERENCES map_nodes(id) ON DELETE CASCADE,
  to_id TEXT NOT NULL REFERENCES map_nodes(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  label TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_edges_board ON map_edges(board_id);
CREATE TABLE IF NOT EXISTS ink_strokes (
  id TEXT PRIMARY KEY,
  scope_kind TEXT NOT NULL,
  scope_id TEXT NOT NULL,
  tool TEXT NOT NULL,
  color TEXT NOT NULL,
  width REAL NOT NULL,
  points_json TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ink_scope ON ink_strokes(scope_kind, scope_id, created_at);
CREATE TABLE IF NOT EXISTS board_articles (
  board_id TEXT NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
  article_id TEXT NOT NULL,
  added_at INTEGER NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (board_id, article_id)
);`

const PREFS_SQL = `
CREATE TABLE IF NOT EXISTS user_prefs (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  data TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);`

const TUTOR_SQL = `
CREATE TABLE IF NOT EXISTS topic_memory (
  board_id TEXT PRIMARY KEY REFERENCES boards(id) ON DELETE CASCADE,
  topic TEXT NOT NULL DEFAULT '',
  goal TEXT NOT NULL DEFAULT '',
  level TEXT NOT NULL DEFAULT '',
  phase TEXT NOT NULL DEFAULT 'clarify',
  known_json TEXT NOT NULL DEFAULT '[]',
  gaps_json TEXT NOT NULL DEFAULT '[]',
  prefs_json TEXT NOT NULL DEFAULT '[]',
  prereqs_json TEXT NOT NULL DEFAULT '[]',
  summary TEXT NOT NULL DEFAULT '',
  compacted INTEGER NOT NULL DEFAULT 0,
  next_hint TEXT NOT NULL DEFAULT '',
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS study_steps (
  id TEXT PRIMARY KEY,
  board_id TEXT NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
  article_id TEXT NOT NULL,
  step_order INTEGER NOT NULL DEFAULT 0,
  stage TEXT NOT NULL DEFAULT 'core',
  source TEXT NOT NULL DEFAULT 'rss',
  reason TEXT NOT NULL DEFAULT '',
  focus_json TEXT NOT NULL DEFAULT '[]',
  done INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE(board_id, article_id)
);
CREATE INDEX IF NOT EXISTS idx_steps_board ON study_steps(board_id, step_order);
CREATE TABLE IF NOT EXISTS tutor_turns (
  id TEXT PRIMARY KEY,
  board_id TEXT NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
  branch_id TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL,
  text TEXT NOT NULL,
  chips_json TEXT NOT NULL DEFAULT '[]',
  compacted INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_turns_board ON tutor_turns(board_id, created_at);
CREATE TABLE IF NOT EXISTS tutor_branches (
  id TEXT PRIMARY KEY,
  board_id TEXT NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  why TEXT NOT NULL DEFAULT '',
  anchor_id TEXT,
  frame_id TEXT,
  target_id TEXT,
  summary TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_branch_board ON tutor_branches(board_id, updated_at DESC);
CREATE TABLE IF NOT EXISTS user_memory (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  level TEXT NOT NULL DEFAULT '',
  known_json TEXT NOT NULL DEFAULT '[]',
  prefs_json TEXT NOT NULL DEFAULT '[]',
  topics_json TEXT NOT NULL DEFAULT '[]',
  summary TEXT NOT NULL DEFAULT '',
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS ai_config (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  data TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);`

export const SCHEMA_SQL = [
  RSS_CONFIG_SQL,
  FEEDS_SQL,
  ARTICLES_SQL,
  AI_CACHE_SQL,
  WORDS_SQL,
  CARDS_SQL,
  BOARDS_SQL,
  PREFS_SQL,
  TUTOR_SQL,
].join('\n')
