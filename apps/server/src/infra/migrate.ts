import { z } from 'zod'
import type { Database as SqliteDb } from 'better-sqlite3'

// 旧库 map_nodes 缺的列：[列名, 列定义]，启动时逐列补齐，已有的列不动
const NODE_COLUMNS = Object.freeze([
  ['parent_id', 'TEXT'],
  ['sort_order', 'INTEGER NOT NULL DEFAULT 0'],
  ['collapsed', 'INTEGER NOT NULL DEFAULT 0'],
  ['card_title', "TEXT NOT NULL DEFAULT ''"],
  ['note', "TEXT NOT NULL DEFAULT ''"],
  ['tag_color', "TEXT NOT NULL DEFAULT ''"],
  ['is_frame', 'INTEGER NOT NULL DEFAULT 0'],
  ['extra_json', "TEXT NOT NULL DEFAULT '[]'"],
  ['w', 'REAL'],
  ['h', 'REAL'],
  ['shape', "TEXT NOT NULL DEFAULT 'card'"],
  ['free', 'INTEGER NOT NULL DEFAULT 0'],
] as const)

// 复习记录存评分前的调度状态，供撤销评分恢复
const UNDO_COLUMN = 'prev_srs'
const UNDO_ADD_SQL = 'ALTER TABLE card_reviews ADD COLUMN prev_srs TEXT'
const BR_COLUMN = 'branch_id'
const BR_ADD_SQL = "ALTER TABLE tutor_turns ADD COLUMN branch_id TEXT NOT NULL DEFAULT ''"
const EDGE_LBL_COL = 'label'
const EDGE_LBL_SQL = "ALTER TABLE map_edges ADD COLUMN label TEXT NOT NULL DEFAULT ''"

const TREE_COLUMN = 'parent_id'
const NODES_TABLE = 'map_nodes'
const EDGES_TABLE = 'map_edges'
const REVIEWS_TABLE = 'card_reviews'
const TURNS_TABLE = 'tutor_turns'
const TREE_INDEX_SQL = 'CREATE INDEX IF NOT EXISTS idx_nodes_parent ON map_nodes(parent_id)'

// 旧版只用 child 边表示父子：把每个节点最早的父边写进 parent_id
const PARENT_FILL_SQL = `
UPDATE map_nodes SET parent_id = (
  SELECT e.from_id FROM map_edges e
  WHERE e.to_id = map_nodes.id AND e.kind = 'child'
  ORDER BY e.created_at, e.rowid LIMIT 1
) WHERE parent_id IS NULL`

// 同一父节点下的兄弟按创建先后排序号
const ORDER_FILL_SQL = `
UPDATE map_nodes SET sort_order = (
  SELECT COUNT(*) FROM map_nodes s
  WHERE s.board_id = map_nodes.board_id AND s.parent_id IS map_nodes.parent_id
    AND (s.created_at < map_nodes.created_at
      OR (s.created_at = map_nodes.created_at AND s.rowid < map_nodes.rowid))
)`

// 旧画板里摘录过的文章全部收入学习集，按首条摘录时间排序
const ARTS_FILL_SQL = `
INSERT OR IGNORE INTO board_articles (board_id, article_id, added_at, sort_order)
SELECT board_id, article_id, MIN(created_at),
  ROW_NUMBER() OVER (PARTITION BY board_id ORDER BY MIN(created_at)) - 1
FROM map_nodes WHERE article_id IS NOT NULL
GROUP BY board_id, article_id`

const columnSchema = z.array(z.object({ name: z.string() }))

// 旧库升级：补列 → 回填父节点、兄弟顺序与学习集文章；整个过程在一个事务里，失败则原样回滚
export function migrateDb(client: SqliteDb): void {
  const upgrade = client.transaction((): void => {
    const have = _columns(client, NODES_TABLE)
    for (const [name, spec] of NODE_COLUMNS) {
      if (!have.has(name)) {
        client.exec(`ALTER TABLE map_nodes ADD COLUMN ${name} ${spec}`)
      }
    }
    if (!have.has(TREE_COLUMN)) {
      client.exec(PARENT_FILL_SQL)
      client.exec(ORDER_FILL_SQL)
      client.exec(ARTS_FILL_SQL)
    }
    client.exec(TREE_INDEX_SQL)
    if (!_columns(client, REVIEWS_TABLE).has(UNDO_COLUMN)) {
      client.exec(UNDO_ADD_SQL)
    }
    if (!_columns(client, TURNS_TABLE).has(BR_COLUMN)) {
      client.exec(BR_ADD_SQL)
    }
    if (!_columns(client, EDGES_TABLE).has(EDGE_LBL_COL)) {
      client.exec(EDGE_LBL_SQL)
    }
  })
  upgrade()
}

function _columns(client: SqliteDb, table: string): Set<string> {
  const rows = columnSchema.parse(client.prepare(`PRAGMA table_info(${table})`).all())
  return new Set(rows.map((col) => col.name))
}
