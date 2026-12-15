import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { getBoard, layoutBoard } from '@/domains/boards/application/boards'
import { undoReview } from '@/domains/cards/application/review'
import { closeDb, db } from '@/infra/db'

const T0 = new Date(2026, 0, 15, 9, 0).getTime()

// v1 线上库的表结构：map_nodes 没有层级 / 卡片字段，没有 board_articles，复习记录不存评分前状态
const LEGACY_SQL = `
DROP TABLE map_edges;
DROP TABLE map_nodes;
DROP TABLE board_articles;
DROP TABLE card_reviews;
CREATE TABLE map_nodes (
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
  card_id TEXT,
  inbox INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE map_edges (
  id TEXT PRIMARY KEY,
  board_id TEXT NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
  from_id TEXT NOT NULL REFERENCES map_nodes(id) ON DELETE CASCADE,
  to_id TEXT NOT NULL REFERENCES map_nodes(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE TABLE card_reviews (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  card_id TEXT NOT NULL,
  grade TEXT NOT NULL,
  at INTEGER NOT NULL
);`

const SEED_SQL = `
INSERT INTO boards (id, name, color, created_at, updated_at) VALUES ('b1', 'Old', 'yellow', ${T0}, ${T0});
INSERT INTO map_nodes (id, board_id, kind, text, article_id, pid, sid, title, x, y, inbox, created_at, updated_at)
VALUES
  ('root', 'b1', 'topic', 'Root', NULL, NULL, NULL, '', 500, 40, 0, ${T0}, ${T0}),
  ('k2', 'b1', 'excerpt', 'Second', 'a2', 'p1', 's1', 'Art 2', 800, 220, 0, ${T0 + 2}, ${T0 + 2}),
  ('k1', 'b1', 'excerpt', 'First', 'a1', 'p1', 's1', 'Art 1', 800, 40, 0, ${T0 + 1}, ${T0 + 1}),
  ('loose', 'b1', 'excerpt', 'Loose', 'a1', 'p2', NULL, 'Art 1', 40, 40, 1, ${T0 + 3}, ${T0 + 3});
INSERT INTO map_edges (id, board_id, from_id, to_id, kind, created_at) VALUES
  ('e1', 'b1', 'root', 'k1', 'child', ${T0 + 1}),
  ('e2', 'b1', 'root', 'k2', 'child', ${T0 + 2}),
  ('e3', 'b1', 'k1', 'k2', 'relation', ${T0 + 3});
INSERT INTO cards (id, text, due_at, created_at) VALUES ('c1', 'Old card.', ${T0}, ${T0});
INSERT INTO card_reviews (card_id, grade, at) VALUES ('c1', 'good', ${T0});`

describe('legacy SQLite upgrade', () => {
  let dir = ''

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'easy-rss-migrate-'))
    process.env.DB_PATH = path.join(dir, 'legacy.db')
    db().exec(LEGACY_SQL)
    db().exec(SEED_SQL)
    closeDb()
  })

  afterEach(() => {
    closeDb()
    fs.rmSync(dir, { recursive: true, force: true })
  })

  it('adds the new columns, fills parents, sibling order and study-set articles without losing data', () => {
    const view = getBoard('b1')
    expect(view.nodes).toHaveLength(4)
    const byId = new Map(view.nodes.map((node) => [node.id, node]))
    expect(byId.get('k1')).toMatchObject({ parentId: 'root', sortOrder: 0, text: 'First', x: 800, extras: [] })
    expect(byId.get('k2')).toMatchObject({ parentId: 'root', sortOrder: 1, collapsed: false, isFrame: false })
    expect(byId.get('loose')).toMatchObject({ parentId: null, inbox: true, cardTitle: '', note: '' })
    expect(view.edges).toHaveLength(3)
    expect(view.articles.map((art) => [art.id, art.count])).toEqual([
      ['a1', 2],
      ['a2', 1],
    ])
    expect(view.board.artCount).toBe(2)
    const laid = layoutBoard('b1', T0 + 10)
    const ys = ['k1', 'k2'].map((id) => laid.nodes.find((node) => node.id === id)?.y ?? 0)
    expect(ys[0]).toBeLessThan(ys[1] ?? 0)
  })

  it('runs again on an upgraded file without touching data and refuses to undo legacy reviews', () => {
    const first = getBoard('b1')
    closeDb()
    const second = getBoard('b1')
    expect(second.nodes).toEqual(first.nodes)
    expect(second.articles).toEqual(first.articles)
    expect(() => undoReview('c1', T0)).toThrow('Nothing to undo')
  })
})
