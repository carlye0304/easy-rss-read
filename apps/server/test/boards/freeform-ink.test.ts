import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  AI_CHANNEL,
  CANVAS_STYLE,
  EDGE_KIND,
  INK_TOOL,
  NODE_SHAPE,
  aiConfigSchema,
  boardViewSchema,
  inkListSchema,
  mapEdgeSchema,
  mapNodeSchema,
  nodeSavedSchema,
  prefsSchema,
  strokeSchema,
} from '@easy-rss/shared'
import { createApp } from '@/app'
import { closeDb } from '@/infra/db'

const JSON_HEAD = { 'Content-Type': 'application/json' }

async function _call(path: string, method = 'GET', body?: object): Promise<Response> {
  const init: RequestInit = { method, headers: JSON_HEAD }
  if (body) {
    init.body = JSON.stringify(body)
  }
  return createApp().request(path, init)
}

async function _json(path: string, method = 'GET', body?: object): Promise<unknown> {
  const res = await _call(path, method, body)
  expect(res.status).toBe(200)
  return res.json()
}

describe('freeform canvas, edge labels, canvas style and ink layer API', () => {
  beforeEach(() => {
    process.env.DB_PATH = ':memory:'
  })

  afterEach(() => {
    closeDb()
  })

  it('persists freeform node geometry, shapes, edge labels, and canvas style prefs', async () => {
    const start = nodeSavedSchema.parse(
      await _json('/api/boards/current/nodes', 'POST', {
        text: 'User Request',
        cardTitle: 'Start',
        shape: NODE_SHAPE.PILL,
        x: 120,
        y: 80,
        w: 164,
        h: 48,
        free: true,
      }),
    )
    expect(start.node).toMatchObject({ shape: NODE_SHAPE.PILL, w: 164, h: 48, free: true })

    const gate = nodeSavedSchema.parse(
      await _json('/api/boards/current/nodes', 'POST', {
        text: 'Check Policy',
        cardTitle: 'Policy Gate',
        shape: NODE_SHAPE.DIAMOND,
        x: 340,
        y: 60,
        free: true,
      }),
    )

    const resized = mapNodeSchema.parse(
      await _json(`/api/boards/${start.node.boardId}/nodes/${start.node.id}`, 'PATCH', {
        w: 240,
        h: 92,
        shape: NODE_SHAPE.CARD,
      }),
    )
    expect(resized).toMatchObject({ w: 240, h: 92, shape: NODE_SHAPE.CARD, free: true })

    const edge = mapEdgeSchema.parse(
      await _json(`/api/boards/${start.node.boardId}/edges`, 'POST', {
        from: start.node.id,
        to: gate.node.id,
        kind: EDGE_KIND.RELATION,
        label: 'Allow',
      }),
    )
    expect(edge.label).toBe('Allow')

    const renamed = boardViewSchema.parse(
      await _json(`/api/boards/${start.node.boardId}/edges/${edge.id}`, 'PATCH', {
        label: 'Pass',
      }),
    )
    expect(renamed.edges.find((e) => e.id === edge.id)?.label).toBe('Pass')

    const prefs = prefsSchema.parse(
      await _json('/api/prefs', 'PATCH', {
        canvasStyle: CANVAS_STYLE.BLUEPRINT,
        readerWidth: 860,
        phraseChunk: false,
      }),
    )
    expect(prefs).toMatchObject({
      canvasStyle: CANVAS_STYLE.BLUEPRINT,
      readerWidth: 860,
      phraseChunk: false,
    })

    const savedAi = aiConfigSchema.parse(
      await _json('/api/ai/config', 'POST', {
        [AI_CHANNEL.MAIN]: {
          baseUrl: 'https://api.example.com/v1',
          model: 'deepseek-chat',
          apiKey: 'sk-test-1234567890abcd',
        },
      }),
    )
    expect(savedAi.main).toMatchObject({
      baseUrl: 'https://api.example.com/v1',
      model: 'deepseek-chat',
      hasKey: true,
      keyHint: 'sk-•••abcd',
    })
  })

  it('stores, lists, and deletes pressure strokes across board and article scopes', async () => {
    const saved = strokeSchema.parse(
      await _json('/api/ink/board/b-ink', 'POST', {
        tool: INK_TOOL.PEN,
        color: '#2563EB',
        width: 3,
        points: [
          [10, 12, 0.4],
          [24, 18, 0.72],
          [40, 26, 0.55],
        ],
      }),
    )
    expect(saved.points).toHaveLength(3)

    await _json('/api/ink/article/art-1', 'POST', {
      tool: INK_TOOL.MARKER,
      color: '#F59E0B',
      width: 16,
      points: [
        [20, 40, 0.5],
        [120, 42, 0.5],
      ],
    })

    const boardList = inkListSchema.parse(await _json('/api/ink/board/b-ink'))
    expect(boardList.strokes).toHaveLength(1)
    const artList = inkListSchema.parse(await _json('/api/ink/article/art-1'))
    expect(artList.strokes).toHaveLength(1)

    const del = await _call(`/api/ink/board/b-ink/${saved.id}`, 'DELETE')
    expect(del.status).toBe(200)
    const after = inkListSchema.parse(await _json('/api/ink/board/b-ink'))
    expect(after.strokes).toHaveLength(0)
  })
})
