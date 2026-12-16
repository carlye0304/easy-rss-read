import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { TUTOR_ROLE } from '@easy-rss/shared'
import { createApp } from '@/app'
import { upsertArticles } from '@/domains/feeds/infrastructure/article-write'
import { compactTurns, emptyMem, extractDelta, mergeMem } from '@/domains/tutor/domain/memory'
import { closeDb, db } from '@/infra/db'

const NOW = 1_750_000_000_000

describe('tutor memory & compaction domain', () => {
  it('extracts durable facts and preserves core memory across context compaction', () => {
    const base = emptyMem('b1', 'AI Agents', NOW)
    const delta = extractDelta('我有基础，目标：用 Agent 做代码审查；已掌握：Prompt 工程；薄弱：工具调用；偏好实战代码示例')
    const mem = mergeMem(base, delta, NOW + 10)
    expect(mem.level).toContain('实践')
    expect(mem.goal).toContain('代码审查')
    expect(mem.known).toContain('Prompt 工程')
    expect(mem.gaps).toContain('工具调用')
    expect(mem.prefs.length).toBeGreaterThan(0)

    const turns = Array.from({ length: 10 }, (_, idx) => ({
      id: `t-${String(idx)}`,
      role: idx % 2 === 0 ? TUTOR_ROLE.USER : TUTOR_ROLE.TUTOR,
      text: `第 ${String(idx)} 轮讨论内容：深入理解 Agent 工具调用循环与记忆设计`,
      chips: [],
      branchId: null,
      createdAt: NOW + idx,
    }))
    const compacted = compactTurns(turns, '')
    expect(compacted.keepIds.length).toBe(6)
    expect(compacted.dropIds.length).toBe(4)
    expect(compacted.summary).toContain('第 0 轮')
    // Core memory object remains untouched after turn compaction
    expect(mem.goal).toContain('代码审查')
    expect(mem.known).toContain('Prompt 工程')
  })
})

describe('tutor HTTP API flow', () => {
  beforeEach(() => {
    process.env.DB_PATH = ':memory:'
    closeDb()
    db()
    upsertArticles(
      [
        {
          id: 'art-agent-intro',
          remoteId: 'r1',
          feedId: 'feed-ai',
          feedTitle: 'Anthropic Engineering',
          title: 'Intro to AI Agents and Tool Calling Basics',
          url: 'https://example.com/agents-intro',
          author: 'Anthropic',
          html: '<h2>What is an Agent</h2><p>AI agents combine a language model with a tool calling loop and persistent memory to complete multi-step engineering tasks reliably.</p><h2>Memory Loop</h2><p>Short-term conversation turns can be compacted while structured long-term memory keeps goals and gaps intact.</p>',
          summary: 'Fundamentals of AI agents, tool calling, and memory loops.',
          words: 120,
          pubAt: NOW,
          read: false,
          starred: false,
        },
        {
          id: 'art-agent-scale',
          remoteId: 'r2',
          feedId: 'feed-ai',
          feedTitle: 'Anthropic Engineering',
          title: 'Scaling Production Agent Architecture',
          url: 'https://example.com/agents-scale',
          author: 'Anthropic',
          html: '<h2>Production Architecture</h2><p>Scaling coding agents in production requires deterministic verification loops, clear context boundaries, and structured evaluation harnesses.</p>',
          summary: 'Production architecture patterns for multi-step coding agents.',
          words: 140,
          pubAt: NOW - 1000,
          read: false,
          starred: false,
        },
      ],
      NOW,
    )
  })

  afterEach(() => {
    closeDb()
  })

  it('clarifies prerequisites, curates ordered focus steps, tracks progress, and survives compaction', async () => {
    const app = createApp()

    const startRes = await app.request('/api/tutor/start', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ topic: 'AI Agents' }),
    })
    expect(startRes.status).toBe(200)
    const started = await startRes.json()
    expect(started.memory.topic).toBe('AI Agents')
    expect(started.memory.prereqs.length).toBeGreaterThanOrEqual(2)
    expect(started.turns.length).toBe(1)

    const boardId = started.boardId as string

    for (let i = 0; i < 4; i += 1) {
      const chatRes = await app.request(`/api/boards/${boardId}/tutor/chat`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          text: i === 0
            ? '我有基础，目标：构建自动化研发 Agent，已掌握：LLM API，偏好实战代码示例'
            : `追问第 ${String(i)} 轮：如何保证上下文压缩后记忆不丢失？`,
        }),
      })
      expect(chatRes.status).toBe(200)
    }

    const planRes = await app.request(`/api/boards/${boardId}/tutor/curate`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ knownIds: ['llm-api'], fetchWeb: false }),
    })
    expect(planRes.status).toBe(200)
    const planned = await planRes.json()
    expect(planned.steps.length).toBe(2)
    expect(planned.steps[0].stage).toBe('prereq')
    expect(planned.steps[0].focus.length).toBeGreaterThan(0)
    expect(planned.steps[0].focus[0].pid).toMatch(/^p/)

    const stepId = planned.steps[0].id as string
    const doneRes = await app.request(`/api/boards/${boardId}/tutor/steps/${stepId}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ done: true }),
    })
    expect(doneRes.status).toBe(200)
    const afterDone = await doneRes.json()
    expect(afterDone.steps[0].done).toBe(true)
    expect(afterDone.signals.doneSteps).toBe(1)

    const compactRes = await app.request(`/api/boards/${boardId}/tutor/compact`, {
      method: 'POST',
    })
    expect(compactRes.status).toBe(200)
    const compacted = await compactRes.json()
    expect(compacted.memory.compacted).toBeGreaterThanOrEqual(1)
    expect(compacted.memory.summary.length).toBeGreaterThan(0)
    expect(compacted.memory.goal).toContain('研发 Agent')
    expect(compacted.memory.known.some((item: string) => item.includes('LLM'))).toBe(true)

    // Starting a brand-new chat clears old turns while seamlessly carrying over core memory
    const resetRes = await app.request(`/api/boards/${boardId}/tutor/new-chat`, {
      method: 'POST',
    })
    expect(resetRes.status).toBe(200)
    const freshChat = await resetRes.json()
    expect(freshChat.turns.length).toBe(1)
    expect(freshChat.turns[0].text).toContain('记着')
    expect(freshChat.memory.goal).toContain('研发 Agent')
    expect(freshChat.memory.known.some((item: string) => item.includes('LLM'))).toBe(true)

    // Starting a brand-new topic also inherits global user memory automatically
    const topic2Res = await app.request('/api/tutor/start', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ topic: 'Rust Async' }),
    })
    expect(topic2Res.status).toBe(200)
    const topic2 = await topic2Res.json()
    expect(topic2.memory.level).toContain('实践')
    expect(topic2.memory.prefs.length).toBeGreaterThan(0)
  })

  it('supports free canvas commands, detour branch write-back, and promotion to standalone topic', async () => {
    const app = createApp()
    const startRes = await app.request('/api/tutor/start', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ topic: 'Agent 沙箱' }),
    })
    const started = await startRes.json()
    const boardId = started.boardId as string

    // 1. Free standalone card + cyclic state-diagram edges directly via command pill chat
    const cardRes = await app.request(`/api/boards/${boardId}/tutor/chat`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text: '加卡片：Agent 沙箱执行器' }),
    })
    expect(cardRes.status).toBe(200)
    const afterCard = await cardRes.json()
    expect(afterCard.lastAct.kind).toBe('canvas')

    // 2. Dive into sub-branch: creates collapsible frame linked to anchor node
    const diveRes = await app.request(`/api/boards/${boardId}/tutor/chat`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text: '深入学 Linux 隔离机制' }),
    })
    expect(diveRes.status).toBe(200)
    const dived = await diveRes.json()
    expect(dived.branches.length).toBe(1)
    expect(dived.activeBrId).toBe(dived.branches[0].id)
    const brId = dived.activeBrId as string

    // Add a card inside the branch and connect into a cycle
    await app.request(`/api/boards/${boardId}/tutor/chat`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text: '加卡片：Namespace 进程隔离', branchId: brId }),
    })
    const cycleRes = await app.request(`/api/boards/${boardId}/tutor/chat`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text: '把这几张连成状态图', branchId: brId }),
    })
    expect(cycleRes.status).toBe(200)

    // 3. Fold branch: writes summary back into parent memory + collapses frame card
    const foldRes = await app.request(`/api/boards/${boardId}/tutor/branches/${brId}/fold`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ summary: '已理解 PID/Mount Namespace 与 cgroups 资源隔离' }),
    })
    expect(foldRes.status).toBe(200)
    const folded = await foldRes.json()
    expect(folded.memory.known).toContain('Linux 隔离机制')
    expect(folded.memory.summary).toContain('Namespace')
    expect(folded.branches[0].status).toBe('folded')

    const boardRes = await app.request(`/api/boards/${boardId}`)
    const boardView = await boardRes.json()
    const frameNode = boardView.nodes.find((n: { id: string }) => n.id === folded.branches[0].frameId)
    expect(frameNode.isFrame).toBe(true)
    expect(frameNode.collapsed).toBe(true)
    expect(boardView.edges.some((e: { kind: string }) => e.kind === 'relation')).toBe(true)

    // 4. Promote branch to standalone topic while preserving cross-topic reference
    const promRes = await app.request(`/api/boards/${boardId}/tutor/branches/${brId}/promote`, {
      method: 'POST',
    })
    expect(promRes.status).toBe(200)
    const promoted = await promRes.json()
    expect(promoted.branches[0].status).toBe('promoted')
    expect(promoted.branches[0].targetId).toBeTruthy()
  })
})
