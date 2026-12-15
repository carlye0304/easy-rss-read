import { randomUUID } from 'node:crypto'
import { READ_SCOPE, STEP_SRC, TUTOR_PHASE, TUTOR_ROLE } from '@easy-rss/shared'
import type { Article, StudyStep, TopicMem, TutorPlanIn } from '@easy-rss/shared'
import { readClean, rawParas } from '@/domains/ai/application/text'
import { addArticle } from '@/domains/boards/application/arts'
import { getBoard } from '@/domains/boards/application/boards'
import { articleCards, getArticle, listArticles, saveWebArt } from '@/domains/feeds/application/articles'
import {
  buildNextChips,
  extractFocus,
  fetchScoutDocs,
  rankCandidate,
  readKeywords,
  sortPlanArts,
} from '@/domains/tutor/application/engine'
import type { CandidateArt, ScoutDoc } from '@/domains/tutor/application/engine'
import {
  appendTurn,
  ensureMem,
  getSteps,
  putSteps,
  writeMem,
} from '@/domains/tutor/application/state'
import type { StepDraft, StepRow } from '@/domains/tutor/application/state'
import { hashText } from '@/util/hash'

interface PoolEntry {
  readonly art: Article
  readonly isWeb: boolean
  readonly prereqHit: boolean
}

interface ScoredArt {
  readonly art: Article
  readonly score: number
}

const RSS_POOL = 200
const PLAN_SIZE = 4
const RSS_MIN_SUM = 50
const WEB_TARGET = 2
const NEXT_WEB = 2
const GAP_QUERY_MIN = 2
const REPLY_RE = /(?:评论：|回复\s*@|^re:|^\s*@)/i
const WEB_FEED_ID = 'web-curated'
const WEB_PREFIX = 'web-'
const ID_SLICE = 16
const SPACE = ' '
const NEXT_QUERY_SFX = 'advanced guide'
const NEXT_FIRST_HINT = '从第 1 篇开始，读完勾选后可继续推荐进阶内容'
const DONE_COVER_HINT = '已覆盖当前主题核心资料，可切换新子方向继续探索'
const ALL_COVERED_MSG = '当前主题已有资料都已收齐，告诉我你想深挖的细分方向，我再为你联网找新文章。'
const ORDER_PREREQ = '补齐前置 → 核心主干 → 深度延展'
const ORDER_CORE = '核心主干 → 深度延展'
const WORD_RE = /\S+/g
const TAG_RE = /<[^>]+>/g

// 依据主题 + 已确认前置知识：优先匹配本地 FreshRSS，再联网拉取权威内容，排好序并标注重点段落 pid
export async function curatePlan(boardId: string, input: TutorPlanIn, now: number): Promise<TopicMem> {
  const board = getBoard(boardId).board
  const base = _applyPlanPrefs(ensureMem(boardId, board.name, now), input, now)
  const keys = readKeywords(base.topic, [...base.gaps, base.goal])
  const rssHits = _matchRss(keys, new Set<string>(), PLAN_SIZE)
  const wantPrereqWeb = input.fetchWeb !== false && base.gaps.length > 0
  const needCount = wantPrereqWeb ? Math.max(1, PLAN_SIZE - rssHits.length) : PLAN_SIZE - rssHits.length
  const webArts = input.fetchWeb !== false && needCount > 0
    ? await _fetchWebArts(_webQuery(base), Math.min(WEB_TARGET, needCount), now)
    : []
  const rssCap = Math.max(1, PLAN_SIZE - webArts.length)
  const pool = [...webArts, ...rssHits.slice(0, rssCap)].slice(0, PLAN_SIZE)
  const drafts = _buildDrafts(boardId, pool, base, keys, 0)
  _bindAndSave(boardId, drafts, now)

  const nextMem = writeMem({
    ...base,
    phase: TUTOR_PHASE.STUDY,
    nextHint: pool.length > 0 ? NEXT_FIRST_HINT : base.nextHint,
    updatedAt: now,
  })
  appendTurn(
    boardId,
    {
      role: TUTOR_ROLE.TUTOR,
      text: _planSummary(nextMem, pool.length, webArts.length),
      chips: buildNextChips(nextMem, pool.length > 0),
    },
    now,
  )
  return nextMem
}

// 随学习进度不断推荐并拉取下一篇新内容
export async function guideNextStep(boardId: string, now: number): Promise<TopicMem> {
  const board = getBoard(boardId).board
  const mem = ensureMem(boardId, board.name, now)
  const existing = getSteps(boardId)
  const usedIds = new Set(existing.map((item) => item.articleId))
  const focusGap = mem.gaps[0] ?? ''
  const keys = readKeywords(focusGap ? `${mem.topic}${SPACE}${focusGap}` : mem.topic, mem.prefs)
  const rssHit = _matchRss(keys, usedIds, 1)
  const webHit = rssHit.length === 0
    ? await _fetchWebArts(`${mem.topic}${SPACE}${focusGap || NEXT_QUERY_SFX}`, NEXT_WEB, now)
    : []
  const picked = [...rssHit, ...webHit].filter((item) => !usedIds.has(item.art.id)).slice(0, 1)
  if (picked.length > 0) {
    _bindAndSave(boardId, _buildDrafts(boardId, picked, mem, keys, existing.length), now)
  }
  const nextMem = writeMem({
    ...mem,
    phase: TUTOR_PHASE.STUDY,
    nextHint: picked[0] ? `新加入：${picked[0].art.title}` : DONE_COVER_HINT,
    updatedAt: now,
  })
  const msg = picked[0]
    ? `结合你目前的掌握进度，我为你挑好了下一篇延伸阅读「${picked[0].art.title}」，已排在学习路线末尾并标出重点段落。`
    : ALL_COVERED_MSG
  appendTurn(boardId, { role: TUTOR_ROLE.TUTOR, text: msg, chips: buildNextChips(nextMem, true) }, now)
  return nextMem
}

export function hydrateSteps(rows: readonly StepRow[]): StudyStep[] {
  const arts = new Map(articleCards(rows.map((row) => row.articleId)).map((art) => [art.id, art]))
  return rows.map((row): StudyStep => _toStep(row, arts.get(row.articleId)))
}

function _toStep(row: StepRow, art: Article | undefined): StudyStep {
  return {
    id: row.id,
    boardId: row.boardId,
    articleId: row.articleId,
    title: art?.title ?? row.articleId,
    feedTitle: art?.feedTitle ?? '',
    url: art?.url ?? '',
    order: row.order,
    stage: row.stage,
    source: row.source,
    reason: row.reason,
    focus: row.focus,
    done: row.done,
  }
}

function _applyPlanPrefs(mem: TopicMem, input: TutorPlanIn, now: number): TopicMem {
  const knownSet = input.knownIds ? new Set(input.knownIds) : null
  const prereqs = knownSet
    ? mem.prereqs.map((item) => ({ ...item, known: knownSet.has(item.id) }))
    : mem.prereqs
  const known = [...new Set([...mem.known, ...prereqs.filter((item) => item.known).map((item) => item.label)])]
  const gaps = prereqs.filter((item) => !item.known).map((item) => item.label)
  return writeMem({
    ...mem,
    goal: input.goal?.trim() || mem.goal,
    level: input.level?.trim() || mem.level,
    prereqs,
    known,
    gaps: gaps.length > 0 ? gaps : mem.gaps.filter((item) => !known.includes(item)),
    updatedAt: now,
  })
}

function _matchRss(keys: readonly string[], skipIds: Set<string>, limit: number): PoolEntry[] {
  const all = listArticles({ scope: READ_SCOPE.ALL, limit: String(RSS_POOL) }).articles
  const ranked = all
    .filter((art) => _isStudyWorthy(art, skipIds))
    .map((art): ScoredArt => ({ art, score: rankCandidate(_toCandidate(art, false, false), keys) }))
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)
  return ranked.slice(0, limit).map((item): PoolEntry => ({ art: item.art, isWeb: false, prereqHit: false }))
}

function _isStudyWorthy(art: Article, skipIds: Set<string>): boolean {
  if (skipIds.has(art.id) || art.feedId === WEB_FEED_ID) {
    return false
  }
  if (REPLY_RE.test(art.title)) {
    return false
  }
  return art.summary.trim().length >= RSS_MIN_SUM
}

async function _fetchWebArts(query: string, limit: number, now: number): Promise<PoolEntry[]> {
  const docs = await fetchScoutDocs(query, limit)
  return docs.map((doc): PoolEntry => ({ art: _persistScout(doc, now), isWeb: true, prereqHit: doc.isPrereq }))
}

function _persistScout(doc: ScoutDoc, now: number): Article {
  const id = `${WEB_PREFIX}${hashText(doc.url).slice(0, ID_SLICE)}`
  const plain = doc.html.replace(TAG_RE, SPACE)
  const words = (plain.match(WORD_RE) ?? []).length
  return saveWebArt(
    {
      id,
      remoteId: doc.url,
      feedId: WEB_FEED_ID,
      feedTitle: doc.source,
      title: doc.title,
      url: doc.url,
      author: doc.author,
      html: doc.html,
      summary: doc.summary,
      words,
      pubAt: now,
      read: false,
      starred: false,
    },
    now,
  )
}

function _buildDrafts(
  boardId: string,
  pool: readonly PoolEntry[],
  mem: TopicMem,
  keys: readonly string[],
  offset: number,
): StepDraft[] {
  const map = new Map(pool.map((item) => [item.art.id, item]))
  const ordered = sortPlanArts(
    pool.map((item) => _toCandidate(item.art, item.isWeb, item.prereqHit)),
    mem,
  )
  return ordered.map((item, idx): StepDraft => {
    const entry = map.get(item.id)
    return {
      id: randomUUID(),
      boardId,
      articleId: item.id,
      order: offset + idx,
      stage: item.stage,
      source: entry?.isWeb ? STEP_SRC.WEB : STEP_SRC.RSS,
      reason: item.reason,
      focus: _focusForArt(item.id, keys),
    }
  })
}

function _bindAndSave(boardId: string, drafts: readonly StepDraft[], now: number): void {
  for (const draft of drafts) {
    addArticle(boardId, draft.articleId, now)
  }
  putSteps(drafts, now)
}

function _focusForArt(articleId: string, keys: readonly string[]): StepDraft['focus'] {
  try {
    const full = getArticle(articleId)
    const clean = readClean(articleId, full.html).paras
    const paras = clean.length > 0 ? clean : rawParas(full.html)
    return extractFocus(paras, keys)
  } catch {
    return []
  }
}

function _webQuery(mem: TopicMem): string {
  const firstGap = mem.gaps[0]
  return firstGap && mem.gaps.length >= GAP_QUERY_MIN ? `${mem.topic}${SPACE}${firstGap}` : mem.topic
}

function _toCandidate(art: Article, isWeb: boolean, prereqHit: boolean): CandidateArt {
  return {
    id: art.id,
    title: art.title,
    summary: art.summary,
    feedTitle: art.feedTitle,
    isWeb,
    prereqHit,
  }
}

function _planSummary(mem: TopicMem, total: number, webCount: number): string {
  if (total === 0) {
    return `暂时没有找到「${mem.topic}」合适的长文，换个说法告诉我，我再帮你找。`
  }
  const srcNote = _sourceNote(total, webCount)
  const orderText = mem.gaps.length > 0 ? ORDER_PREREQ : ORDER_CORE
  return `${srcNote}（按${orderText}在后台排好了顺序）。先看当下这一篇就行，重点段落已直接标在正文里。`
}

function _sourceNote(total: number, webCount: number): string {
  const rssCount = total - webCount
  if (webCount > 0 && rssCount > 0) {
    return `结合了你订阅库的 ${String(rssCount)} 篇和联网精选的 ${String(webCount)} 篇`
  }
  if (webCount > 0) {
    return `已为你联网拉取并整理了 ${String(webCount)} 篇精选资料`
  }
  return `已从你的订阅库精选了 ${String(rssCount)} 篇相关文章`
}
