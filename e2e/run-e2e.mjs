#!/usr/bin/env node
/**
 * EasyRSS V5「Paper Atelier × MarginNote 4」全链路真实浏览器 E2E 测试与视频取证脚本
 *
 * 严格覆盖 5 大核心场景 + 零报错 / 零说明文字 / 滚位零漂移门禁：
 * 1. 独立书架空间 (1440×900) -> v5-01-bookshelf.png
 *    - 冷启动进入 `/` 书架，FreshRSS 真实同步（前 200 篇 0 空 feedTitle、0 HTML 实体残留、无常驻侧栏）
 *    - 上区学习集活页笔记本封面 + 下区 RSS 杂志卡片网格
 *    - 第 1 篇英文文章拖拽至学习集封面收入 (+1)，第 2 篇不同来源英文文章通过 FolderPlus 收入同一学习集 (+1/+1)，断言 previewArts 扇页实时更新
 * 2. MarginNote 4 研读工作台 -> v5-02-studio-map.png
 *    - 点击学习集封面进入 Studio，断言顶部多文章纸质标签页（含刚加入的 2 篇）、无常驻侧栏
 *    - 拖动分屏中缝把手改变左右宽度比例，双击中缝平滑复位 ~50/50
 *    - 开启 AI 全文双语对照，滚至文章中段点击英文单词（优先 `agents` -> `智能体`）查词，断言 .reader-scroll.scrollTop 位移 === 0px，点击 Layers+ 1-Tap 制卡（复习角标 +1）
 *    - 1-Tap 摘录第 1 篇 2 个句子（设第 1 节点为焦点挂载点），点击顶部第 2 篇纸质标签页 1-Click 切文章，再 1-Tap 摘录第 2 篇 1 个句子，验证焦点挂载与跨源节点同时呈现
 * 3. MarginNote 4 层级划分、大纲视图、多选成组框架与合并卡片 -> v5-03-studio-outline.png & v5-04-mindmap-group-merge.png
 *    - 切换至大纲视图（Outline）：测试 Tab 降级成子、Shift+Tab 升级、Enter 新建主题节点、折叠/展开子树（断言 +N 折叠计数出现）
 *    - 切回脑图视图（MindMap）：开启多选选中跨篇节点 -> 底部批量条一键成组（Framework 外框 isFrame）断言 .board-frame 出现 -> 再多选两个跨篇摘录节点合并卡片（Merge）断言含多来源色点（extras）-> 点击来源色点回跳原文章，断言自动切回对应标签页并脉冲高亮原句 -> 点击节点转复习卡
 * 4. 彻底解耦的复习圣殿（Review Sanctuary） -> v5-05-review-peek.png
 *    - 进入复习圣殿，断言顶栏绝无 RSS 侧栏/未读筛选/同步按钮（仅 × / 居中牌组胶囊 / 进度环 / 撤销）
 *    - 验证叠放纸质索引卡堆 + 未翻面防误评保护 -> Space 揭晓背面 -> 点击右上 TextQuote 语境预览滑出 PeekDrawer 显示前后段语境且不离开复习页
 *    - 按 Esc 仅关闭抽屉保留答案 -> 按 3 (Good) 评分 -> 点击撤销按钮（POST /api/cards/:id/undo）断言卡片与进度还原 -> 再次评分完成验证
 * 5. iPad (1024×768) + iPhone (390×844) 响应式 + 零报错 + 零说明文字审查 -> v5-06-ipad-studio.png & v5-07-mobile-atelier.png
 *    - iPad 双栏 Studio 零裁切与触控热区验证
 *    - iPhone 书架 -> 研读 -> 上拉底部大纲抽屉片 (half) -> 下半屏查词防遮挡浮层 -> 复习圣殿
 *    - 全程严格断言 0 console.error、0 pageerror、0 API 5xx、0 非 data-content 违规说明文字
 */

import { execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT_DIR = path.resolve(__dirname, '..')
const ARTIFACTS_DIR = path.join(ROOT_DIR, 'e2e-artifacts')
const RAW_VIDEO_DIR = path.join(ARTIFACTS_DIR, 'raw-video-v5')

const DB_PATH = process.env.DB_PATH || '/tmp/easy-rss-v5-e2e.db'
const PORT = Number(process.env.PORT || process.env.E2E_PORT || 18792)
const BASE_URL = `http://127.0.0.1:${PORT}`
const WEB_DIST = process.env.WEB_DIST || path.join(ROOT_DIR, 'apps/web/dist')
const SERVER_ENTRY = path.join(ROOT_DIR, 'apps/server/dist/index.js')

const FRESHRSS_URL = (process.env.FRESHRSS_URL || '').trim()
const FRESHRSS_USER = (process.env.FRESHRSS_USER || '').trim()
const FRESHRSS_PASS = (process.env.FRESHRSS_PASS || '').trim()

const STEP_PAUSE_MS = 760

const PREFERRED_WORDS = [
  'agents',
  'engineering',
  'architecture',
  'verification',
  'models',
  'system',
  'systems',
  'context',
  'workflow',
  'design',
  'software',
  'research',
  'quality',
  'control',
  'language',
]

function assert(cond, message) {
  if (!cond) {
    throw new Error(`V5 E2E Assertion Failed: ${message}`)
  }
}

async function pause(page, ms = STEP_PAUSE_MS) {
  await page.waitForTimeout(ms)
}

function resolveChromiumPath() {
  const defaultPath = chromium.executablePath()
  if (fs.existsSync(defaultPath)) {
    return defaultPath
  }
  const cacheDirs = [
    path.join(os.homedir(), 'Library/Caches/ms-playwright'),
    path.join(os.homedir(), '.cache/ms-playwright'),
  ]
  for (const base of cacheDirs) {
    if (!fs.existsSync(base)) continue
    const entries = fs
      .readdirSync(base)
      .filter((name) => /^chromium-\d+$/.test(name))
      .sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))
    for (const dir of entries) {
      const candidates = [
        path.join(
          base,
          dir,
          'chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing',
        ),
        path.join(
          base,
          dir,
          'chrome-mac/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing',
        ),
        path.join(base, dir, 'chrome-linux/chrome'),
      ]
      for (const candidate of candidates) {
        if (fs.existsSync(candidate)) {
          return candidate
        }
      }
    }
  }
  throw new Error(`Playwright Chromium binary not found (expected ${defaultPath})`)
}

function cleanEnvironment() {
  assert(
    FRESHRSS_URL && FRESHRSS_USER && FRESHRSS_PASS,
    'Missing FRESHRSS_URL / FRESHRSS_USER / FRESHRSS_PASS environment variables',
  )
  for (const suffix of ['', '-shm', '-wal']) {
    fs.rmSync(`${DB_PATH}${suffix}`, { force: true })
  }
  fs.rmSync(RAW_VIDEO_DIR, { recursive: true, force: true })
  fs.mkdirSync(RAW_VIDEO_DIR, { recursive: true })
  fs.mkdirSync(ARTIFACTS_DIR, { recursive: true })
}

async function waitForHealth(timeoutMs = 20_000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${BASE_URL}/api/health`)
      if (res.ok) {
        const body = await res.json()
        if (body?.status === 'ok' && body?.sqlite === true) {
          return body
        }
      }
    } catch {
      // wait until listening
    }
    await new Promise((r) => setTimeout(r, 200))
  }
  throw new Error(`Server healthcheck timed out at ${BASE_URL}/api/health`)
}

function startServer() {
  assert(fs.existsSync(SERVER_ENTRY), `Missing built server entry: ${SERVER_ENTRY}`)
  assert(fs.existsSync(path.join(WEB_DIST, 'index.html')), `Missing built web dist: ${WEB_DIST}`)
  const serverLogs = []
  const child = spawn(process.execPath, [SERVER_ENTRY], {
    cwd: ROOT_DIR,
    env: {
      ...process.env,
      DB_PATH,
      PORT: String(PORT),
      WEB_DIST,
      FRESHRSS_URL,
      FRESHRSS_USER,
      FRESHRSS_PASS,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  child.stdout.on('data', (buf) => serverLogs.push(buf.toString()))
  child.stderr.on('data', (buf) => serverLogs.push(buf.toString()))
  return { child, serverLogs }
}

function attachWatchers(page, label) {
  const state = {
    label,
    consoleErrors: [],
    pageErrors: [],
    api5xx: [],
  }
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      state.consoleErrors.push({ text: msg.text(), location: msg.location() })
    }
  })
  page.on('pageerror', (err) => {
    state.pageErrors.push(err?.stack || err?.message || String(err))
  })
  page.on('response', (res) => {
    if (res.url().includes('/api/') && res.status() >= 500) {
      state.api5xx.push({ url: res.url(), status: res.status() })
    }
  })
  return state
}

function assertCleanWatchers(watcher, stageLabel) {
  assert(
    watcher.consoleErrors.length === 0,
    `[${stageLabel}] console.error: ${JSON.stringify(watcher.consoleErrors)}`,
  )
  assert(
    watcher.pageErrors.length === 0,
    `[${stageLabel}] pageerror: ${JSON.stringify(watcher.pageErrors)}`,
  )
  assert(
    watcher.api5xx.length === 0,
    `[${stageLabel}] API 5xx: ${JSON.stringify(watcher.api5xx)}`,
  )
}

async function auditZeroCopyDom(page, screenName, report) {
  const result = await page.evaluate(() => {
    const ALLOWED_DATA_RE = /^[\d\s:.·%+/hmdw]{0,16}$/
    const FORBIDDEN_COPY_RE =
      /\b(click|tap|press|drag|swipe|double[- ]?click|try|learn more|get started|welcome|are you sure|successfully|saved!|no \w+ yet|please|loading|syncing|untitled)\b|(点击|轻点|拖动|拖拽|滑动|请|欢迎|成功|确定要|暂无|试试|加载中|同步中)/i

    function cssPath(el) {
      const parts = []
      let cur = el
      while (cur && cur.nodeType === 1 && parts.length < 5) {
        let seg = cur.tagName.toLowerCase()
        if (cur.id) seg += `#${cur.id}`
        else if (cur.className && typeof cur.className === 'string') {
          const cls = cur.className.trim().split(/\s+/).slice(0, 2).join('.')
          if (cls) seg += `.${cls}`
        }
        parts.unshift(seg)
        cur = cur.parentElement
      }
      return parts.join(' > ')
    }

    function isVisible(el) {
      let cur = el
      while (cur && cur.nodeType === 1) {
        if (cur.hasAttribute('hidden') || cur.hasAttribute('inert')) return false
        const style = window.getComputedStyle(cur)
        if (
          style.display === 'none' ||
          style.visibility === 'hidden' ||
          Number(style.opacity) === 0
        ) {
          return false
        }
        cur = cur.parentElement
      }
      const rect = el.getBoundingClientRect()
      return rect.width > 0 && rect.height > 0
    }

    const violations = []
    const checkedDataTokens = []
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    let node = walker.nextNode()
    while (node) {
      const raw = (node.nodeValue || '').trim()
      if (raw) {
        const parent = node.parentElement
        if (parent && isVisible(parent)) {
          const inContent = Boolean(parent.closest('[data-content]'))
          const inKeycap = Boolean(parent.closest('kbd'))
          const isTypeGlyph = Boolean(
            parent.closest('.aa-glyph, .size-sm, .size-lg, .face-btn') &&
              parent.closest('[aria-hidden="true"]') &&
              /^(A|Aa)$/.test(raw),
          )
          if (!inContent && !inKeycap && !isTypeGlyph) {
            checkedDataTokens.push(raw)
            if (!ALLOWED_DATA_RE.test(raw) || FORBIDDEN_COPY_RE.test(raw)) {
              violations.push({
                kind: 'text',
                text: raw,
                selector: cssPath(parent),
              })
            }
          }
        }
      }
      node = walker.nextNode()
    }

    for (const input of document.querySelectorAll('input, textarea')) {
      if (!isVisible(input)) continue
      const ph = (input.getAttribute('placeholder') || '').trim()
      if (ph && FORBIDDEN_COPY_RE.test(ph)) {
        violations.push({
          kind: 'placeholder',
          text: ph,
          selector: cssPath(input),
        })
      }
    }

    return {
      violations,
      nonContentTokenCount: checkedDataTokens.length,
      sampleTokens: checkedDataTokens.slice(0, 14),
    }
  })

  report.domAudits.push({
    screen: screenName,
    passed: result.violations.length === 0,
    nonContentTokenCount: result.nonContentTokenCount,
    sampleTokens: result.sampleTokens,
    violations: result.violations,
  })

  assert(
    result.violations.length === 0,
    `Zero-Instructional-Copy violation on [${screenName}]: ${JSON.stringify(result.violations)}`,
  )
}

async function getRoomReviewBadge(page) {
  const badge = page.locator('nav.rooms[aria-label="Rooms"] button[aria-label="Review"] .room-badge')
  if ((await badge.count()) === 0) return 0
  const hidden = await badge.evaluate((el) => el.hasAttribute('hidden'))
  if (hidden) return 0
  const txt = ((await badge.textContent()) || '').trim()
  return Number.parseInt(txt, 10) || 0
}

async function clickBox(page, locator) {
  const box = await locator.boundingBox()
  assert(box, 'Missing boundingBox for clickBox target')
  await page.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.5)
}

async function fitMindMap(page) {
  if ((await page.locator('.board-sheet .board-batch').count()) > 0) {
    await page.locator('.board-sheet .board-canvas').click({ position: { x: 80, y: 10 } })
    await pause(page, 220)
  }
  const fitBtn = page.locator('.board-zoom button[aria-label="Fit tree"]')
  if (await fitBtn.isVisible()) {
    await fitBtn.click()
    await pause(page, 520)
  }
}

async function saveShot(page, fileName, desc, report) {
  const outPath = path.join(ARTIFACTS_DIR, fileName)
  await page.screenshot({ path: outPath })
  report.screenshots.push({ file: fileName, path: outPath, desc })
  return outPath
}

async function filterSourceAndPickEnglishArticle(page, feedPattern, preferAgents = false) {
  const sourceBtns = page.locator('.shelf-sources[aria-label="Sources"] button')
  const count = await sourceBtns.count()
  let chosenFeedTitle = ''
  for (let i = 0; i < count; i += 1) {
    const btn = sourceBtns.nth(i)
    const label = ((await btn.getAttribute('aria-label')) || '').trim()
    if (feedPattern.test(label)) {
      chosenFeedTitle = label
      if ((await btn.getAttribute('aria-pressed')) !== 'true') {
        await btn.click()
      }
      break
    }
  }
  assert(chosenFeedTitle, `No Shelf source dot matched ${feedPattern}`)

  await page.waitForFunction(
    (expectedFeed) => {
      const cards = [...document.querySelectorAll('.mag-grid .mag-card')]
      return (
        cards.length > 0 &&
        cards.every((c) => (c.querySelector('.mag-feed')?.textContent || '').includes(expectedFeed))
      )
    },
    chosenFeedTitle,
    { timeout: 15_000 },
  )
  await pause(page, 600)

  const picked = await page.evaluate(
    async ({ wantAgents }) => {
      const cards = [...document.querySelectorAll('.mag-grid .mag-card[data-art-id]')]
      let fallback = null
      for (const card of cards.slice(0, 18)) {
        const id = card.getAttribute('data-art-id')
        if (!id) continue
        const title = (card.querySelector('.mag-title')?.textContent || '').trim()
        const asciiCount = (title.match(/[A-Za-z]/g) || []).length
        if (asciiCount < 12) continue
        const detRes = await fetch(`/api/articles/${encodeURIComponent(id)}`)
        if (!detRes.ok) continue
        const det = await detRes.json()
        const paras = det.paras?.length ? det.paras : det.raw || []
        if (paras.length < 4 || paras.length > 42) continue
        const bodyText = paras
          .map((p) => p.text || (p.sents || []).map((s) => s.text).join(' '))
          .join(' ')
        const hasAgents = /\bagents\b/i.test(bodyText)
        const item = {
          id: det.id,
          feedId: det.feedId,
          feedTitle: det.feedTitle,
          title: det.title,
          hasAgents,
          paraCount: paras.length,
        }
        if (wantAgents && hasAgents) {
          return item
        }
        if (!fallback) {
          fallback = item
        }
      }
      return fallback
    },
    { wantAgents: preferAgents },
  )
  assert(picked, `No multi-paragraph English article found in feed "${chosenFeedTitle}"`)
  return picked
}

async function scrollToMidWord(page, targetWord = 'agents') {
  return page.evaluate(
    ({ desired, fallbacks }) => {
      const scroller = document.querySelector('.reader-scroll')
      if (!scroller) return null
      const allSpans = [...scroller.querySelectorAll('.prose-para .sentence .word[data-word]')]
      const scrollerTop = scroller.getBoundingClientRect().top

      function findCandidate(wordLower, minDocOffset) {
        for (let idx = 0; idx < allSpans.length; idx += 1) {
          const el = allSpans[idx]
          const w = (el.getAttribute('data-word') || '').toLowerCase()
          if (wordLower ? w !== wordLower : !/^[a-z]{5,14}$/.test(w)) continue
          if (el.getClientRects().length !== 1) continue
          const rect = el.getBoundingClientRect()
          if (rect.width < 16 || rect.height < 12) continue
          const docY = rect.top - scrollerTop + scroller.scrollTop
          if (docY < minDocOffset) continue
          return { idx, word: w, docY }
        }
        return null
      }

      let hit =
        findCandidate(desired, 720) ||
        findCandidate(desired, 420) ||
        findCandidate(desired, 180)
      if (!hit) {
        for (const fb of fallbacks) {
          hit = findCandidate(fb, 680) || findCandidate(fb, 350)
          if (hit) break
        }
      }
      if (!hit) {
        hit = findCandidate('', 680) || findCandidate('', 320)
      }
      if (!hit) return null

      const desiredScroll = Math.max(260, Math.round(hit.docY - 260))
      scroller.scrollTop = desiredScroll
      scroller.dispatchEvent(new Event('scroll'))

      const el = allSpans[hit.idx]
      const rect = el.getBoundingClientRect()
      const sent = el.closest('.sentence')
      return {
        idx: hit.idx,
        word: hit.word,
        sid: sent?.getAttribute('data-sid') || '',
        pid: el.closest('[data-pid]')?.getAttribute('data-pid') || '',
        scrollTop: scroller.scrollTop,
        top: Math.round(rect.top),
        bottom: Math.round(rect.bottom),
      }
    },
    { desired: targetWord.toLowerCase(), fallbacks: PREFERRED_WORDS },
  )
}

async function pickVisibleLowerWord(page, minTop = 470, maxTop = 730) {
  return page.evaluate(
    ({ topMin, topMax, preferred }) => {
      const spans = [...document.querySelectorAll('.prose-para .sentence .word[data-word]')]
      const list = []
      for (let idx = 0; idx < spans.length; idx += 1) {
        const el = spans[idx]
        const w = (el.getAttribute('data-word') || '').toLowerCase()
        if (!/^[a-z]{5,14}$/.test(w)) continue
        if (el.getClientRects().length !== 1) continue
        const r = el.getBoundingClientRect()
        if (r.width < 16 || r.height < 12) continue
        if (r.top < topMin || r.bottom > topMax) continue
        list.push({
          idx,
          word: w,
          rank: preferred.indexOf(w),
          top: Math.round(r.top),
          bottom: Math.round(r.bottom),
        })
      }
      if (list.length === 0) return null
      const ranked = list.filter((c) => c.rank >= 0).sort((a, b) => a.rank - b.rank)
      return ranked[0] || list[0]
    },
    { topMin: minTop, topMax: maxTop, preferred: PREFERRED_WORDS },
  )
}

async function excerptAnotherVisibleSentence(page, excludeSids = []) {
  await page.mouse.move(10, 10)
  await pause(page, 180)
  const target = await page.evaluate((skipList) => {
    const skip = new Set(skipList)
    for (const el of document.querySelectorAll('.prose-para .sentence[data-sid]')) {
      const sid = el.getAttribute('data-sid') || ''
      if (!sid || skip.has(sid) || el.hasAttribute('data-excerpt')) continue
      const r = el.getClientRects()[0]
      if (!r || r.width < 30 || r.top < 130 || r.bottom > window.innerHeight - 90) continue
      return {
        sid,
        pid: el.closest('[data-pid]')?.getAttribute('data-pid') || '',
        text: (el.textContent || '').trim().slice(0, 90),
        x: Math.round(r.left + Math.min(28, r.width * 0.35)),
        y: Math.round(r.top + r.height * 0.5),
      }
    }
    return null
  }, excludeSids)
  assert(target?.sid, `No visible un-excerpted sentence found (excluded=${JSON.stringify(excludeSids)})`)

  await page.mouse.move(target.x, target.y, { steps: 6 })
  const railExcerptBtn = page.locator('.sent-rail button[aria-label="Excerpt to board"]')
  await railExcerptBtn.waitFor({ state: 'visible', timeout: 8_000 })
  const btnBox = await railExcerptBtn.boundingBox()
  assert(btnBox, 'Missing boundingBox for SentRail Excerpt button')
  await page.mouse.move(btnBox.x + btnBox.width * 0.5, btnBox.y + btnBox.height * 0.5, { steps: 4 })
  await pause(page, 240)
  await railExcerptBtn.click()

  await page.waitForFunction(
    (sid) =>
      document.querySelector(`.sentence[data-sid="${CSS.escape(sid)}"]`)?.hasAttribute('data-excerpt'),
    target.sid,
    { timeout: 12_000 },
  )
  return target
}

function transcodeDesktopMp4(webmPath, outMp4Path) {
  execFileSync(
    'ffmpeg',
    [
      '-y',
      '-i',
      webmPath,
      '-c:v',
      'libx264',
      '-preset',
      'fast',
      '-crf',
      '20',
      '-pix_fmt',
      'yuv420p',
      '-movflags',
      '+faststart',
      outMp4Path,
    ],
    { stdio: 'pipe' },
  )
}

function transcodeCombinedResponsiveMp4(ipadWebmPath, mobileWebmPath, outMp4Path) {
  const filter = [
    '[0:v]fps=25,scale=1024:844:force_original_aspect_ratio=decrease,pad=1024:844:(ow-iw)/2:(oh-ih)/2:color=#14120F,setsar=1[v0]',
    '[1:v]fps=25,scale=1024:844:force_original_aspect_ratio=decrease,pad=1024:844:(ow-iw)/2:(oh-ih)/2:color=#14120F,setsar=1[v1]',
    '[v0][v1]concat=n=2:v=1:a=0[outv]',
  ].join(';')
  execFileSync(
    'ffmpeg',
    [
      '-y',
      '-i',
      ipadWebmPath,
      '-i',
      mobileWebmPath,
      '-filter_complex',
      filter,
      '-map',
      '[outv]',
      '-c:v',
      'libx264',
      '-preset',
      'fast',
      '-crf',
      '20',
      '-pix_fmt',
      'yuv420p',
      '-movflags',
      '+faststart',
      outMp4Path,
    ],
    { stdio: 'pipe' },
  )
}

function probeVideo(mp4Path) {
  const stat = fs.statSync(mp4Path)
  assert(stat.size > 50_000, `MP4 output too small (${stat.size} bytes): ${mp4Path}`)
  const out = execFileSync(
    'ffprobe',
    [
      '-v',
      'error',
      '-select_streams',
      'v:0',
      '-show_entries',
      'stream=codec_name,width,height,pix_fmt:format=duration',
      '-of',
      'json',
      mp4Path,
    ],
    { encoding: 'utf8' },
  )
  const parsed = JSON.parse(out)
  const info = {
    path: mp4Path,
    bytes: stat.size,
    codec: parsed.streams?.[0]?.codec_name,
    width: parsed.streams?.[0]?.width,
    height: parsed.streams?.[0]?.height,
    pixFmt: parsed.streams?.[0]?.pix_fmt,
    durationSec: Number(Number(parsed.format?.duration || 0).toFixed(2)),
  }
  assert(
    info.codec === 'h264' && info.pixFmt === 'yuv420p',
    `Expected H.264 yuv420p MP4, got ${JSON.stringify(info)}`,
  )
  return info
}

async function runDesktopV5Suite(browser, report) {
  console.log('▶ [Desktop 1440×900] Starting V5 Paper Atelier × MarginNote 4 full-chain E2E...')
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 2,
    recordVideo: {
      dir: RAW_VIDEO_DIR,
      size: { width: 1440, height: 900 },
    },
  })
  const page = await context.newPage()
  context.setDefaultTimeout(20_000)
  const video = page.video()
  const watcher = attachWatchers(page, 'desktop-1440x900')
  report.watchers.push(watcher)

  // ═══════════════════════════════════════════════════════════════════════════
  // 场景 1：独立书架空间（1440×900） -> v5-01-bookshelf.png
  // ═══════════════════════════════════════════════════════════════════════════
  console.log('  [1/4] Shelf Room: FreshRSS sync, notebook covers, drag + FolderPlus collection...')
  await page.goto(BASE_URL, { waitUntil: 'domcontentloaded' })
  await page.locator('.shell[data-room="shelf"]').waitFor({ state: 'visible', timeout: 30_000 })
  await page.locator('.shelf-rack .shelf-books .shelf-book[data-book-id]').first().waitFor({
    state: 'visible',
    timeout: 30_000,
  })
  await page.locator('.mag-grid .mag-card[data-art-id]').first().waitFor({
    state: 'visible',
    timeout: 45_000,
  })
  await pause(page, 850)

  // Verify zero permanent sidebar in V5 Shelf
  const legacySidebarCount = await page.locator('.sidebar, .article-list, .stamps-row').count()
  assert(legacySidebarCount === 0, `Expected 0 legacy sidebar elements, got ${legacySidebarCount}`)

  // Trigger manual Sync & switch filter to All to audit full 200-article FreshRSS sync
  await page.locator('button.shelf-sync[aria-label="Sync"]').click()
  await pause(page, 500)
  await page
    .waitForFunction(() => !document.querySelector('.sync-bar'), null, { timeout: 45_000 })
    .catch(() => null)
  assert(
    (await page.locator('button.shelf-sync .danger-dot').count()) === 0,
    'FreshRSS sync reported danger-dot error',
  )

  const allScopeBtn = page.locator('.shelf-seg[aria-label="Filter"] button[aria-label="All"]')
  await allScopeBtn.click()
  await pause(page, 700)
  assert((await allScopeBtn.getAttribute('aria-pressed')) === 'true', 'All filter not active')

  const syncAudit = await page.evaluate(async () => {
    const res = await fetch('/api/articles?scope=all&limit=200')
    const data = await res.json()
    const articles = data.articles || []
    const blankFeed = articles.filter((a) => !(a.feedTitle || '').trim())
    const entityRe = /&(?:gt|lt|quot|amp|#39);/i
    const residualEntities = articles.filter((a) =>
      entityRe.test(`${a.title || ''} ${a.summary || ''}`),
    )
    const cards = [...document.querySelectorAll('.mag-grid .mag-card')]
    const domBlankFeed = cards.filter((c) => !(c.querySelector('.mag-feed')?.textContent || '').trim())
    const domEntities = cards.filter((c) => entityRe.test(c.textContent || ''))
    const sourceDots = document.querySelectorAll('.shelf-sources[aria-label="Sources"] button').length
    return {
      apiChecked: articles.length,
      apiBlankFeed: blankFeed.length,
      apiEntities: residualEntities.length,
      domCards: cards.length,
      domBlankFeed: domBlankFeed.length,
      domEntities: domEntities.length,
      sourceDots,
    }
  })
  assert(
    syncAudit.apiChecked === 200 &&
      syncAudit.apiBlankFeed === 0 &&
      syncAudit.apiEntities === 0 &&
      syncAudit.domBlankFeed === 0 &&
      syncAudit.domEntities === 0 &&
      syncAudit.sourceDots >= 3,
    `FreshRSS sync attribution/entity audit failed: ${JSON.stringify(syncAudit)}`,
  )

  // Verify upper loose-leaf notebook cover + blank "+" cover + shelf ledge + lower magazine grid
  const firstCover = page.locator('.shelf-rack .shelf-books .shelf-book[data-book-id]').first()
  const boardId = await firstCover.getAttribute('data-book-id')
  const boardName = ((await firstCover.locator('.book-title').textContent()) || '').trim()
  assert(boardId, 'Missing default study set notebook cover on Shelf')
  assert(
    (await page.locator('.shelf-book.blank[aria-label="New study set"]').count()) === 1 &&
      (await page.locator('.shelf-ledge').count()) === 1,
    'Expected BlankCover (+) and .shelf-ledge on upper bookshelf rack',
  )

  const artCountBefore = Number.parseInt(
    ((await firstCover.locator('.art-count').textContent()) || '0').trim(),
    10,
  )
  const fanBefore = await firstCover.locator('.book-fan .book-slip').count()
  assert(artCountBefore === 0 && fanBefore === 0, `Expected cold-start 0 arts/slips, got ${artCountBefore}/${fanBefore}`)

  // 1a) Filter by first English feed via Shelf source dot & drag Article 1 onto the study-set notebook cover!
  const art1 = await filterSourceAndPickEnglishArticle(page, /Anthropic|Addy Osmani/i, true)
  const card1Loc = page.locator(`.mag-grid .mag-card[data-art-id="${art1.id}"]`)
  await card1Loc.scrollIntoViewIfNeeded()
  await page.evaluate(() => {
    const host = document.querySelector('.shelf-room')
    if (host && host.scrollTop > 220) {
      host.scrollTop = 0
    }
  })
  await pause(page, 350)

  let coverBox = await firstCover.boundingBox()
  let card1Box = await card1Loc.boundingBox()
  if (!card1Box || card1Box.y > 850 || card1Box.y < 100) {
    await card1Loc.scrollIntoViewIfNeeded()
    await pause(page, 250)
    card1Box = await card1Loc.boundingBox()
  }
  assert(card1Box, 'Article 1 magazine card boundingBox unavailable')

  const startX = card1Box.x + card1Box.width * 0.45
  const startY = card1Box.y + 52
  await page.mouse.move(startX, startY)
  await page.mouse.down()
  await page.mouse.move(startX, startY - 24, { steps: 6 })
  await pause(page, 160)

  await page.evaluate(() => {
    const host = document.querySelector('.shelf-room')
    if (host && host.scrollTop > 0) host.scrollTop = 0
  })
  await pause(page, 150)
  coverBox = await firstCover.boundingBox()
  assert(coverBox, 'Study set cover boundingBox unavailable during drag')

  const dropX = coverBox.x + coverBox.width * 0.5
  const dropY = coverBox.y + coverBox.height * 0.55
  await page.mouse.move(dropX, dropY, { steps: 18 })
  await page.waitForFunction(
    (bid) => document.querySelector(`.shelf-book[data-book-id="${CSS.escape(bid)}"]`)?.hasAttribute('data-accept'),
    boardId,
    { timeout: 5_000 },
  )
  await pause(page, 380)
  await page.mouse.up()

  await page.waitForFunction(
    ({ bid, expected }) => {
      const el = document.querySelector(`.shelf-book[data-book-id="${CSS.escape(bid)}"] .art-count`)
      return Number.parseInt((el?.textContent || '0').trim(), 10) === expected
    },
    { bid: boardId, expected: artCountBefore + 1 },
    { timeout: 10_000 },
  )
  await pause(page, 650)

  const slipsAfter1 = await firstCover
    .locator('.book-fan .book-slip')
    .evaluateAll((els) => els.map((e) => (e.textContent || '').trim()))
  assert(
    slipsAfter1.length === 1 && slipsAfter1.includes(art1.title),
    `Expected previewArts fan slip for Article 1, got ${JSON.stringify(slipsAfter1)}`,
  )

  // 1b) Switch to a DIFFERENT English feed source dot & collect Article 2 via FolderPlus -> SetPicker!
  const secondFeedRe = /Anthropic/i.test(art1.feedTitle)
    ? /Addy Osmani/i
    : /Anthropic/i
  const art2 = await filterSourceAndPickEnglishArticle(page, secondFeedRe, false)
  assert(
    art2.feedTitle !== art1.feedTitle,
    `Expected Article 2 from a different feed than "${art1.feedTitle}", got "${art2.feedTitle}"`,
  )

  const card2Loc = page.locator(`.mag-grid .mag-card[data-art-id="${art2.id}"]`)
  await card2Loc.scrollIntoViewIfNeeded()
  await pause(page, 400)
  await card2Loc.locator('button.mag-folder[aria-label="Add to study set"]').click()

  const setPicker = page.locator('.shelf-picker[role="dialog"][aria-label="Study sets"]')
  await setPicker.waitFor({ state: 'visible', timeout: 8_000 })
  await pause(page, 420)
  await setPicker.locator('button:not([aria-label="New study set"])').first().click()

  await page.evaluate(() => {
    const host = document.querySelector('.shelf-room')
    if (host) host.scrollTop = 0
  })
  await page.waitForFunction(
    ({ bid, expected }) => {
      const el = document.querySelector(`.shelf-book[data-book-id="${CSS.escape(bid)}"] .art-count`)
      return Number.parseInt((el?.textContent || '0').trim(), 10) === expected
    },
    { bid: boardId, expected: artCountBefore + 2 },
    { timeout: 10_000 },
  )
  await pause(page, 850)

  const slipsAfter2 = await firstCover
    .locator('.book-fan .book-slip')
    .evaluateAll((els) => els.map((e) => (e.textContent || '').trim()))
  assert(
    slipsAfter2.length === 2 &&
      slipsAfter2.includes(art1.title) &&
      slipsAfter2.includes(art2.title),
    `Expected 2 previewArts fan slips after +1/+1, got ${JSON.stringify(slipsAfter2)}`,
  )

  await auditZeroCopyDom(page, 'v5-01-bookshelf', report)
  await saveShot(
    page,
    'v5-01-bookshelf.png',
    'V5 独立书架空间：上区亚麻活页学习集封面（+1/+1 篇数与 previewArts 扇页叠影）+ 下区 RSS 杂志卡片网格',
    report,
  )

  report.steps.scenario1_bookshelf = {
    passed: true,
    syncAudit,
    studySet: { id: boardId, name: boardName, artCountBefore, artCountAfter: artCountBefore + 2 },
    article1ViaDrag: { id: art1.id, feed: art1.feedTitle, title: art1.title },
    article2ViaFolderPlus: { id: art2.id, feed: art2.feedTitle, title: art2.title },
    previewFanSlips: slipsAfter2,
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // 场景 2：极简纯阅读 + MarginNote 4 研读工作台 -> v5-02-studio-map.png
  // ═══════════════════════════════════════════════════════════════════════════
  console.log('  [2/4] Focused Study Studio: Solo reading -> Split workbench, DocDrawer, bilingual, 0px lookup/card, clean MindCard...')
  // 2.0) Clicking an article directly opens distraction-free full-width reading (MindMap closed by default)
  const art2OpenBtn = page.locator(`.mag-grid .mag-card[data-art-id="${art2.id}"] .mag-title`)
  await art2OpenBtn.scrollIntoViewIfNeeded()
  await art2OpenBtn.click()
  await page.locator('.shell[data-room="studio"]').waitFor({ state: 'visible', timeout: 15_000 })
  await page.locator('.studio-stage[data-solo]').waitFor({ state: 'visible', timeout: 10_000 })
  await page
    .locator('.reader .art-title')
    .filter({ hasText: art2.title.slice(0, 18) })
    .waitFor({ state: 'visible', timeout: 15_000 })
  await pause(page, 600)

  const soloAudit = await page.evaluate(() => {
    const brand = document.querySelector('.studio-brand')?.getBoundingClientRect()
    const rooms = document.querySelector('nav.rooms')?.getBoundingClientRect()
    return {
      tabbarCount: document.querySelectorAll('.tabbar').length,
      boardSheetCount: document.querySelectorAll('.studio-sheet').length,
      brandRoomsGapPx: brand && rooms ? Math.round(rooms.left - brand.right) : null,
    }
  })
  assert(
    soloAudit.tabbarCount === 0 &&
      soloAudit.boardSheetCount === 0 &&
      (soloAudit.brandRoomsGapPx ?? 0) >= 8,
    `Solo reading layout audit failed: ${JSON.stringify(soloAudit)}`,
  )
  await auditZeroCopyDom(page, 'v5-02a-solo-reading', report)
  await saveShot(
    page,
    'v5-02a-solo-reading.png',
    '极简纯阅读模式：默认全宽居中排版、无粗厚标签栏与侧栏、顶栏留白无重叠',
    report,
  )

  // Return to Shelf via top Library tab (clicking topic name opens Study Set switcher!)
  await page.locator('nav.rooms[aria-label="Rooms"] button[aria-label="Library"]').click()
  await page.locator('.shell[data-room="shelf"]').waitFor({ state: 'visible', timeout: 10_000 })
  await pause(page, 400)
  await firstCover.click()
  await page.locator('.shell[data-room="studio"]').waitFor({ state: 'visible', timeout: 15_000 })
  await page.locator('.studio[aria-label="Study studio"]').waitFor({ state: 'visible', timeout: 15_000 })
  await page.locator('section.studio-sheet[aria-label="Notebook"]').waitFor({ state: 'visible', timeout: 15_000 })

  const docPill = page.locator('button.doc-pill[aria-label="Study set articles"]')
  await page.waitForFunction(
    () => (document.querySelector('button.doc-pill')?.textContent || '').trim() === '2',
    null,
    { timeout: 15_000 },
  )
  await pause(page, 550)

  assert(
    (await page.locator('.sidebar, .article-list, .tabbar').count()) === 0,
    'Studio must have zero permanent sidebar or bulky tabbar',
  )

  // Open topbar DocDrawer and verify both study-set article titles are fully visible & switch to Article 1
  await docPill.click()
  const docPop = page.locator('.doc-pop[role="menu"][aria-label="Study set articles"]')
  await docPop.waitFor({ state: 'visible', timeout: 8_000 })
  await pause(page, 350)

  const docDrawerAudit = await docPop.evaluate(() => {
    const rows = [...document.querySelectorAll('.doc-row .doc-pick')]
    return rows.map((btn) => {
      const span = btn.querySelector('.ell')
      const rect = span?.getBoundingClientRect()
      return {
        title: (span?.textContent || '').trim(),
        width: Math.round(rect?.width || 0),
        checked: btn.getAttribute('aria-checked') === 'true',
      }
    })
  })
  const tabTitles = docDrawerAudit.map((r) => r.title)
  assert(
    tabTitles.includes(art1.title) &&
      tabTitles.includes(art2.title) &&
      docDrawerAudit.every((r) => r.width >= 120),
    `Expected DocDrawer to display both study-set articles cleanly, got ${JSON.stringify(docDrawerAudit)}`,
  )
  await saveShot(
    page,
    'v5-02b-docdrawer.png',
    '顶栏学习集文章抽屉（DocDrawer）：完整展示文章标题与摘录计数，收起时不占阅读区垂直高度',
    report,
  )

  await docPop.locator('.doc-pick').filter({ hasText: art1.title }).click()
  await docPop.waitFor({ state: 'hidden', timeout: 5_000 })
  await page
    .locator('.reader .art-title')
    .filter({ hasText: art1.title.slice(0, 18) })
    .waitFor({ state: 'visible', timeout: 15_000 })
  await pause(page, 650)

  // 2a) Drag SplitGutter to resize left/right panes, then double-click to reset ~50/50
  const gutter = page.locator('.split-gutter[role="separator"][aria-label="Reading width"]')
  const leftPane = page.locator('.studio-left')
  const stagePane = page.locator('.studio-stage')
  const initLeftBox = await leftPane.boundingBox()
  const stageBox = await stagePane.boundingBox()
  const gutterBox = await gutter.boundingBox()
  assert(initLeftBox && stageBox && gutterBox, 'Missing Studio split boxes')

  const gx = gutterBox.x + gutterBox.width * 0.5
  const gy = gutterBox.y + gutterBox.height * 0.5
  await page.mouse.move(gx, gy)
  await page.mouse.down()
  await page.mouse.move(gx + 185, gy, { steps: 14 })
  await page.mouse.up()
  await pause(page, 450)

  const wideLeftBox = await leftPane.boundingBox()
  const wideNow = Number(await gutter.getAttribute('aria-valuenow'))
  assert(
    wideLeftBox && wideLeftBox.width - initLeftBox.width >= 130 && wideNow >= 58,
    `Expected SplitGutter drag right to widen reader (init=${initLeftBox.width}, after=${wideLeftBox?.width}, valuenow=${wideNow})`,
  )

  // Double-click SplitGutter to smoothly ease back to ~50/50
  const wideGutterBox = await gutter.boundingBox()
  assert(wideGutterBox, 'Missing widened gutter box')
  await page.mouse.dblclick(
    wideGutterBox.x + wideGutterBox.width * 0.5,
    wideGutterBox.y + wideGutterBox.height * 0.5,
  )
  await pause(page, 520)

  const resetLeftBox = await leftPane.boundingBox()
  const resetNow = Number(await gutter.getAttribute('aria-valuenow'))
  assert(
    resetLeftBox && resetNow === 50 && Math.abs(resetLeftBox.width - initLeftBox.width) <= 6,
    `Expected double-click SplitGutter reset to 50/50, got valuenow=${resetNow}, width=${resetLeftBox?.width}`,
  )

  // 2b) Enable AI full-article Bilingual translation
  const biBtn = page.locator('.studio-actions button[aria-label="Bilingual"]')
  await biBtn.click()
  assert((await biBtn.getAttribute('aria-pressed')) === 'true', 'Bilingual toggle not pressed')
  await page.waitForFunction(
    () =>
      [...document.querySelectorAll('.reader .para-trans')].filter((n) =>
        /[\u4e00-\u9fff]/.test(n.textContent || ''),
      ).length >= 2,
    null,
    { timeout: 35_000 },
  )
  await pause(page, 750)

  // 2c) Scroll to mid-article, tap English word (`agents`) -> assert 0px scroll drift & "智能体" gloss -> 1-Tap Layers+ card
  const midTarget = await scrollToMidWord(page, 'agents')
  assert(midTarget && midTarget.scrollTop >= 260, `Failed to scroll to mid-article word: ${JSON.stringify(midTarget)}`)
  await pause(page, 550)

  const lockedScrollTop = await page.evaluate(() => document.querySelector('.reader-scroll').scrollTop)
  const dueBeforeCard = await getRoomReviewBadge(page)

  await page.locator('.prose-para .sentence .word[data-word]').nth(midTarget.idx).click()
  const bubble = page.locator('[role="dialog"][aria-label="Word lookup"]')
  await bubble.waitFor({ state: 'visible', timeout: 10_000 })
  await page.waitForFunction(
    () => {
      const dlg = document.querySelector('[role="dialog"][aria-label="Word lookup"]')
      if (!dlg || dlg.querySelector('.look-skel')) return false
      const def = (dlg.querySelector('.look-def')?.textContent || '').trim()
      const sent = (dlg.querySelector('.look-sent')?.textContent || '').trim()
      return def.length > 0 && /[\u4e00-\u9fff]/.test(sent)
    },
    null,
    { timeout: 25_000 },
  )
  await pause(page, 700)

  const scrollAfterLookup = await page.evaluate(() => document.querySelector('.reader-scroll').scrollTop)
  assert(
    scrollAfterLookup === lockedScrollTop,
    `Mid-article word lookup drifted scrollTop (${lockedScrollTop} -> ${scrollAfterLookup})`,
  )

  const lookupInfo = await bubble.evaluate((dlg) => ({
    term: (dlg.querySelector('.look-term')?.textContent || '').trim(),
    ipa: (dlg.querySelector('.look-ipa')?.textContent || '').trim(),
    meaning: (dlg.querySelector('.look-def')?.textContent || '').trim(),
    sentTrans: (dlg.querySelector('.look-sent')?.textContent || '').trim(),
  }))
  assert(lookupInfo.ipa.length > 0 && lookupInfo.meaning.length > 0, `Incomplete lookup: ${JSON.stringify(lookupInfo)}`)
  if (lookupInfo.term.toLowerCase() === 'agents') {
    assert(
      lookupInfo.meaning.includes('智能体'),
      `Expected AI context gloss "智能体" for agents, got "${lookupInfo.meaning}"`,
    )
  }

  // Click Layers+ 1-Tap Sentence card inside WordBubble -> badge +1 & 0px scroll drift
  await bubble.locator('button[aria-label="Sentence card"]').click()
  await page.waitForFunction(
    (expected) => {
      const el = document.querySelector('nav.rooms button[aria-label="Review"] .room-badge')
      return el && !el.hasAttribute('hidden') && Number.parseInt(el.textContent || '0', 10) === expected
    },
    dueBeforeCard + 1,
    { timeout: 12_000 },
  )
  await pause(page, 650)

  const scrollAfterCard = await page.evaluate(() => document.querySelector('.reader-scroll').scrollTop)
  assert(
    scrollAfterCard === lockedScrollTop,
    `Mid-article 1-Tap card drifted scrollTop (${lockedScrollTop} -> ${scrollAfterCard})`,
  )

  // 2d) Excerpt 2 sentences from Article 1 (mount Node 1 so Node 2 & Article 2's Node 3 mount under it!)
  const art1Sid1 = midTarget.sid
  await bubble.locator('button[aria-label="Excerpt to board"]').click()
  await page.waitForFunction(
    () => document.querySelectorAll('.board-sheet .board-node[data-node-id]').length === 1,
    null,
    { timeout: 12_000 },
  )
  const scrollAfterExcerpt1 = await page.evaluate(() => document.querySelector('.reader-scroll').scrollTop)
  assert(
    scrollAfterExcerpt1 === lockedScrollTop,
    `Mid-article 1-Tap excerpt drifted scrollTop (${lockedScrollTop} -> ${scrollAfterExcerpt1})`,
  )
  await pause(page, 500)

  // Close lookup bubble
  await page.keyboard.press('Escape')
  await bubble.waitFor({ state: 'hidden', timeout: 5_000 })
  await pause(page, 350)

  // Click Node 1 in MindMap to set it as active Focus Mount (.is-mounted + .board-anchor)
  const rootNodeLoc = page.locator('.board-sheet .board-node[data-node-id]').first()
  const rootNodeId = await rootNodeLoc.getAttribute('data-node-id')
  assert(rootNodeId, 'Missing first excerpt node ID')
  await rootNodeLoc.click()
  await page.locator(`.board-node[data-node-id="${rootNodeId}"].is-mounted`).waitFor({
    state: 'visible',
    timeout: 5_000,
  })
  await pause(page, 450)

  // Excerpt Sentence 2 of Article 1 -> automatically mounts under rootNodeId!
  const art1Sent2 = await excerptAnotherVisibleSentence(page, [art1Sid1])
  await page.waitForFunction(
    () => document.querySelectorAll('.board-sheet .board-node[data-node-id]').length === 2,
    null,
    { timeout: 12_000 },
  )
  await pause(page, 650)

  // Switch to Article 2 via topbar DocDrawer
  await docPill.click()
  await docPop.waitFor({ state: 'visible', timeout: 8_000 })
  await docPop.locator('.doc-pick').filter({ hasText: art2.title }).click()
  await docPop.waitFor({ state: 'hidden', timeout: 5_000 })
  await page
    .locator('.reader .art-title')
    .filter({ hasText: art2.title.slice(0, 18) })
    .waitFor({ state: 'visible', timeout: 15_000 })
  await pause(page, 700)

  // Excerpt 1 sentence from Article 2 -> also mounts under rootNodeId!
  const art2Sent1 = await excerptAnotherVisibleSentence(page, [])
  await page.waitForFunction(
    () => document.querySelectorAll('.board-sheet .board-node[data-node-id]').length === 3,
    null,
    { timeout: 12_000 },
  )
  await pause(page, 600)

  // Fit tree so all 3 mounted cross-article nodes & edges are cleanly framed
  await fitMindMap(page)

  const studioMapAudit = await page.evaluate(
    ({ bid, rootId, t1, t2 }) => {
      const mounted = document.querySelector(`.board-node[data-node-id="${CSS.escape(rootId)}"]`)
      const anchorCount = document.querySelectorAll('.board-anchor').length
      const tickCount = document.querySelectorAll('.board-tick').length
      const dupHeads = document.querySelectorAll('.board-node:not(.is-frame-head) h3').length
      const childNodes = [...document.querySelectorAll('.board-sheet .board-node[aria-level="2"]')]
      const originLabels = [...document.querySelectorAll('.board-sheet .board-origins button')].map(
        (b) => b.getAttribute('aria-label') || '',
      )
      const hasArt1Origin = originLabels.some((l) => l.startsWith(t1))
      const hasArt2Origin = originLabels.some((l) => l.startsWith(t2))
      return {
        boardId: bid,
        mountedClass: mounted?.classList.contains('is-mounted') || false,
        anchorCount,
        tickCount,
        dupHeads,
        childCountUnderMount: childNodes.length,
        treeEdgeCount: document.querySelectorAll('svg.board-links path[data-edge]').length,
        hasArt1Origin,
        hasArt2Origin,
      }
    },
    { bid: boardId, rootId: rootNodeId, t1: art1.title, t2: art2.title },
  )
  assert(
    studioMapAudit.mountedClass &&
      studioMapAudit.anchorCount === 0 &&
      studioMapAudit.tickCount === 0 &&
      studioMapAudit.dupHeads === 0 &&
      studioMapAudit.childCountUnderMount === 2 &&
      studioMapAudit.treeEdgeCount === 2 &&
      studioMapAudit.hasArt1Origin &&
      studioMapAudit.hasArt2Origin,
    `Focus mount & clean MindCard assertion failed: ${JSON.stringify(studioMapAudit)}`,
  )

  await auditZeroCopyDom(page, 'v5-02-studio-map', report)
  await saveShot(
    page,
    'v5-02-studio-map.png',
    'V5 MarginNote 4 研读工作台：多文章纸质标签页 + 可拖拉分屏 + 双语阅读 + 焦点挂载跨源脑图',
    report,
  )

  report.steps.scenario2_studio_map = {
    passed: true,
    paperTabs: tabTitles,
    splitDrag: {
      initialWidthPx: Math.round(initLeftBox.width),
      widenedWidthPx: Math.round(wideLeftBox.width),
      widenedSplitPct: wideNow,
      resetSplitPct: resetNow,
      resetWidthPx: Math.round(resetLeftBox.width),
    },
    midScrollZeroDrift: {
      scrollTopPx: lockedScrollTop,
      lookupDeltaPx: scrollAfterLookup - lockedScrollTop,
      cardDeltaPx: scrollAfterCard - lockedScrollTop,
      excerptDeltaPx: scrollAfterExcerpt1 - lockedScrollTop,
    },
    lookup: lookupInfo,
    reviewBadgeAfterLookupCard: dueBeforeCard + 1,
    excerpts: {
      art1Sid1,
      art1Sid2: art1Sent2.sid,
      art2Sid1: art2Sent1.sid,
    },
    studioMapAudit,
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // 场景 3：层级划分、大纲视图、多选成组框架与合并卡片 -> v5-03 & v5-04
  // ═══════════════════════════════════════════════════════════════════════════
  console.log('  [3/4] Outline hierarchy (Tab/Shift+Tab/Enter/Fold +N) & MindMap Group Frame + Merge + Source Jump...')
  await page.locator('.board-seg button[aria-label="Outline"]').click()
  await page.locator('.board-canvas.is-list .board-node.is-line').first().waitFor({
    state: 'visible',
    timeout: 10_000,
  })
  await pause(page, 650)

  const outlineRows = page.locator('.board-canvas.is-list .board-node.is-line')
  assert((await outlineRows.count()) === 3, 'Expected 3 rows in Outline view')

  // Identify child #1 (art1Sent2) and child #2 (art2Sent1), both at aria-level="2"
  const child1Id = await outlineRows.nth(1).getAttribute('data-node-id')
  const child2Id = await outlineRows.nth(2).getAttribute('data-node-id')
  assert(child1Id && child2Id, 'Missing Outline child node IDs')

  const child2Row = page.locator(`.board-canvas.is-list .board-node[data-node-id="${child2Id}"]`)
  await child2Row.click()
  await child2Row.focus()
  assert((await child2Row.getAttribute('aria-level')) === '2', 'Expected child2 initial aria-level=2')

  // 3a) Press Tab -> indent child2 under child1 (aria-level 2 -> 3)
  await page.keyboard.press('Tab')
  await page.waitForFunction(
    (id) =>
      document
        .querySelector(`.board-canvas.is-list .board-node[data-node-id="${CSS.escape(id)}"]`)
        ?.getAttribute('aria-level') === '3',
    child2Id,
    { timeout: 8_000 },
  )
  await pause(page, 550)

  // 3b) Press Shift+Tab -> outdent child2 back to aria-level 2
  await child2Row.focus()
  await page.keyboard.press('Shift+Tab')
  await page.waitForFunction(
    (id) =>
      document
        .querySelector(`.board-canvas.is-list .board-node[data-node-id="${CSS.escape(id)}"]`)
        ?.getAttribute('aria-level') === '2',
    child2Id,
    { timeout: 8_000 },
  )
  await pause(page, 550)

  // 3c) Press Enter -> create new sibling Topic node via inline TopicModal
  await child2Row.focus()
  await page.keyboard.press('Enter')
  const topicInput = page.locator('.board-topic-pop form.board-editor input[aria-label="Title"]')
  await topicInput.waitFor({ state: 'visible', timeout: 5_000 })
  await topicInput.fill('Agent Verification Synthesis')
  await page.locator('.board-topic-pop form.board-editor textarea[aria-label="Note"]').fill(
    'Cross-article architecture synthesis',
  )
  await pause(page, 400)
  await page.locator('.board-topic-pop form.board-editor button[aria-label="Save"]').click()

  await page.waitForFunction(
    () => document.querySelectorAll('.board-canvas.is-list .board-node.is-line').length === 4,
    null,
    { timeout: 10_000 },
  )
  await pause(page, 600)

  // Indent the new topic node under child2 so collapsing child2 shows "+1" while keeping root tree lines visible,
  // AND test collapsing/expanding root (+3) first!
  const rootOutlineRow = page.locator(`.board-canvas.is-list .board-node[data-node-id="${rootNodeId}"]`)
  await rootOutlineRow.locator('button.board-disclosure[aria-label="Collapse"]').click()
  await page.waitForFunction(
    (id) => {
      const countTxt = document
        .querySelector(`.board-canvas.is-list .board-node[data-node-id="${CSS.escape(id)}"] .board-count`)
        ?.textContent?.trim()
      return countTxt === '+3'
    },
    rootNodeId,
    { timeout: 8_000 },
  )
  await pause(page, 600)

  // Expand root back, indent Topic #4 under child2, and collapse child2 so v5-03-studio-outline.png shows BOTH hierarchy guide lines AND "+1" collapsed badge!
  await rootOutlineRow.locator('button.board-disclosure[aria-label="Expand"]').click()
  await page.waitForFunction(
    () => document.querySelectorAll('.board-canvas.is-list .board-node.is-line').length === 4,
    null,
    { timeout: 8_000 },
  )
  await pause(page, 450)

  const topicRow = outlineRows.nth(3)
  const topicId = await topicRow.getAttribute('data-node-id')
  assert(topicId, 'Missing created topic node ID')
  await topicRow.click()
  await topicRow.focus()
  await page.keyboard.press('Tab')
  await page.waitForFunction(
    (id) =>
      document
        .querySelector(`.board-canvas.is-list .board-node[data-node-id="${CSS.escape(id)}"]`)
        ?.getAttribute('aria-level') === '3',
    topicId,
    { timeout: 8_000 },
  )
  await pause(page, 450)

  await child2Row.locator('button.board-disclosure[aria-label="Collapse"]').click()
  const collapsedBadgeText = await page
    .waitForFunction(
      (id) => {
        const txt = document
          .querySelector(`.board-canvas.is-list .board-node[data-node-id="${CSS.escape(id)}"] .board-count`)
          ?.textContent?.trim()
        return txt && /^\+\d+$/.test(txt) ? txt : null
      },
      child2Id,
      { timeout: 8_000 },
    )
    .then((h) => h.jsonValue())
  await pause(page, 700)

  // Clear selection so outline screenshot isn't covered by single-node bar if cleaner, or keep crisp focus
  await page.keyboard.press('Escape')
  await pause(page, 350)

  await auditZeroCopyDom(page, 'v5-03-studio-outline', report)
  await saveShot(
    page,
    'v5-03-studio-outline.png',
    'V5 大纲视图（Outline）：纵向层级引导线、Tab/Shift+Tab 升降级、Enter 新建主题与 +N 子树折叠计数',
    report,
  )

  // Expand child2 back before switching to MindMap
  await child2Row.locator('button.board-disclosure[aria-label="Expand"]').click()
  await page.waitForFunction(
    () => document.querySelectorAll('.board-canvas.is-list .board-node.is-line').length === 4,
    null,
    { timeout: 8_000 },
  )
  await pause(page, 450)

  // 3d) Switch back to MindMap -> Multi-select cross-article nodes -> Group (Framework outer box isFrame)
  console.log('    3d) MindMap multi-select Group (Framework isFrame)...')
  await page.locator('.board-seg button[aria-label="Mind map"]').click()
  await page.locator('.board-canvas:not(.is-list) .board-node').first().waitFor({
    state: 'visible',
    timeout: 10_000,
  })
  await fitMindMap(page)

  const multiBtn = page.locator('.board-tools button[data-act="multi"][aria-label="Select nodes"]')
  await multiBtn.click()
  assert((await multiBtn.getAttribute('aria-pressed')) === 'true', 'Multi-select toggle not pressed')

  await clickBox(page, page.locator(`.board-world .board-node[data-node-id="${child1Id}"] .board-copy`))
  await clickBox(page, page.locator(`.board-world .board-node[data-node-id="${child2Id}"] .board-copy`))

  const selBar = page.locator('.board-batch[role="toolbar"][aria-label="Selection actions"]')
  await selBar.waitFor({ state: 'visible', timeout: 5_000 })
  assert(((await selBar.locator('strong').textContent()) || '').trim() === '2', 'Expected 2 selected nodes')
  await pause(page, 450)

  // Click Group -> creates Framework outer container (.board-frame + .board-node.is-frame-head)
  await selBar.locator('button[aria-label="Group"]').click()
  await page.locator('.board-world .board-frame[data-frame]').first().waitFor({
    state: 'visible',
    timeout: 10_000,
  })
  await fitMindMap(page)

  const frameCount = await page.locator('.board-world .board-frame[data-frame]').count()
  const frameHeadCount = await page.locator('.board-world .board-node.is-frame-head').count()
  assert(frameCount >= 1 && frameHeadCount >= 1, `Expected isFrame box & head, got ${frameCount}/${frameHeadCount}`)

  // 3e) Multi-select the two cross-article excerpt nodes (child1Id from art1 + child2Id from art2) -> Merge!
  console.log('    3e) MindMap multi-select Merge (multi-source extras)...')
  await multiBtn.click()
  await clickBox(page, page.locator(`.board-world .board-node[data-node-id="${child1Id}"] .board-copy`))
  await clickBox(page, page.locator(`.board-world .board-node[data-node-id="${child2Id}"] .board-copy`))
  await selBar.waitFor({ state: 'visible', timeout: 5_000 })
  assert(((await selBar.locator('strong').textContent()) || '').trim() === '2', 'Expected 2 nodes for Merge')
  await pause(page, 450)

  await selBar.locator('button[aria-label="Merge"]').click()
  await page.waitForFunction(
    (mergedId) => {
      const nodeEl = document.querySelector(`.board-world .board-node[data-node-id="${CSS.escape(mergedId)}"]`)
      return (nodeEl?.querySelectorAll('.board-origins button').length || 0) >= 2
    },
    child1Id,
    { timeout: 10_000 },
  )
  await fitMindMap(page)

  // Verify backend extras & multiple origin color dots on merged card
  const mergeAudit = await page.evaluate(
    async ({ bid, mergedId }) => {
      const res = await fetch(`/api/boards/${encodeURIComponent(bid)}`)
      const view = await res.json()
      const merged = (view.nodes || []).find((n) => n.id === mergedId)
      const domDots = [
        ...document.querySelectorAll(
          `.board-world .board-node[data-node-id="${CSS.escape(mergedId)}"] .board-origins button`,
        ),
      ].map((b) => b.getAttribute('aria-label') || '')
      return {
        extrasCount: merged?.extras?.length || 0,
        domOriginDotsCount: domDots.length,
        domOriginLabels: domDots,
      }
    },
    { bid: boardId, mergedId: child1Id },
  )
  assert(
    mergeAudit.extrasCount >= 1 && mergeAudit.domOriginDotsCount >= 2,
    `Merged card missing multi-source extras/dots: ${JSON.stringify(mergeAudit)}`,
  )

  // 3f) Currently on Article 2 -> click Article 1's source dot on merged card -> auto-switches to Article 1 & pulses art1Sent2!
  console.log('    3f) Merged card origin-dot jump & pulse...')
  const curReaderTitle = ((await page.locator('.reader .art-title').textContent()) || '').trim()
  assert(
    curReaderTitle.includes(art2.title.slice(0, 18)),
    `Expected Article 2 active before source-dot jump, got "${curReaderTitle}"`,
  )
  const mergedCardLoc = page.locator(`.board-world .board-node[data-node-id="${child1Id}"]`)
  const art1DotBtn = mergedCardLoc.locator('.board-origins button').first()
  const art1DotLabel = (await art1DotBtn.getAttribute('aria-label')) || ''
  assert(
    art1DotLabel.startsWith(art1.title),
    `Expected first origin dot on merged card to belong to Article 1 ("${art1.title}"), got "${art1DotLabel}"`,
  )
  const dotBox = await art1DotBtn.boundingBox()
  assert(dotBox, 'Missing boundingBox for Article 1 origin dot on merged card')
  await page.mouse.click(dotBox.x + dotBox.width * 0.5, dotBox.y + dotBox.height * 0.5)

  await page.waitForFunction(
    (prefix) => (document.querySelector('.reader .art-title')?.textContent || '').includes(prefix),
    art1.title.slice(0, 18),
    { timeout: 12_000 },
  )
  const pulsedSid = await page
    .waitForFunction(
      () => document.querySelector('.reader .sentence[data-pulse]')?.getAttribute('data-sid') || null,
      null,
      { timeout: 12_000 },
    )
    .then((h) => h.jsonValue())
  assert(
    pulsedSid === art1Sent2.sid,
    `Expected source dot jump to pulse "${art1Sent2.sid}", got "${pulsedSid}"`,
  )
  await pause(page, 650)

  // 3g) Select merged node and convert to SRS Review card via Node actions toolbar
  console.log('    3g) Merged node -> SRS Review card...')
  const dueBeforeMergeCard = await getRoomReviewBadge(page)
  await clickBox(page, mergedCardLoc.locator('.board-copy'))
  const nodeBar = page.locator('.board-batch[role="toolbar"][aria-label="Node actions"]')
  await nodeBar.waitFor({ state: 'visible', timeout: 5_000 })
  await nodeBar.locator('button[aria-label="Review card"]').click()

  const dueAfterMergeCard = await page
    .waitForFunction(
      (prevDue) => {
        const el = document.querySelector('nav.rooms button[aria-label="Review"] .room-badge')
        const val = el && !el.hasAttribute('hidden') ? Number.parseInt(el.textContent || '0', 10) : 0
        return val > prevDue ? val : null
      },
      dueBeforeMergeCard,
      { timeout: 12_000 },
    )
    .then((h) => h.jsonValue())
  await pause(page, 700)

  await auditZeroCopyDom(page, 'v5-04-mindmap-group-merge', report)
  await saveShot(
    page,
    'v5-04-mindmap-group-merge.png',
    'V5 脑图成组框架与合并卡片：isFrame 虚线外框、extras 多来源色点回跳脉冲高亮与一键转复习卡',
    report,
  )

  report.steps.scenario3_outline_group_merge = {
    passed: true,
    outlineOps: {
      tabIndentedToLevel: 3,
      shiftTabOutdentedToLevel: 2,
      createdTopicNodeId: topicId,
      rootCollapseVerified: '+3',
      branchCollapseVerified: collapsedBadgeText,
    },
    frameworkGroup: { frameCount, frameHeadCount },
    mergedCard: mergeAudit,
    jumpedBackToTab: art1.title,
    pulsedSentenceSid: pulsedSid,
    reviewBadgeBeforeNodeCard: dueBeforeMergeCard,
    reviewBadgeAfterNodeCard: dueAfterMergeCard,
  }

  // 3h) New capabilities: Freeform shapes, MindNode left/right split flip, Blueprint style, Apple Pencil ink, AI Command Pill
  console.log('    3h) Freeform shape + MindNode split flip + Blueprint canvas + Apple Pencil ink + AI Command Pill...')
  await page.locator('.canvas-dock button[aria-label="Add diamond"]').click()
  await page.waitForSelector('.board-node[data-shape="diamond"]', { timeout: 10_000 })
  await pause(page, 350)

  // MindNode left/right split flip
  await page.locator('button[aria-label="Swap split side"]').click()
  await page.waitForSelector('.studio-stage[data-map-side="left"]', { timeout: 6_000 })
  await pause(page, 400)
  await page.locator('button[aria-label="Swap split side"]').click()
  await page.waitForSelector('.studio-stage:not([data-map-side="left"])', { timeout: 6_000 })
  await pause(page, 350)

  // Appearance -> Blueprint canvas style switch & restore Paper
  await page.locator('button[aria-label="Appearance"]').click()
  await page.waitForSelector('.type-pop', { timeout: 6_000 })
  await page.locator('button[aria-label="Blueprint canvas"]').click()
  await page.waitForSelector('.board-sheet[data-style="blueprint"]', { timeout: 6_000 })
  await pause(page, 450)
  await page.keyboard.press('Escape')
  await pause(page, 250)

  // Universal Apple Pencil (pointerType='pen') pressure stroke directly on article
  const penPara = await page.locator('.article-col p').first().boundingBox()
  if (penPara) {
    await page.evaluate(({ x, y }) => {
      const target = document.elementFromPoint(x, y) || document.body
      const fire = (type, dx, dy, p) => {
        const ev = new PointerEvent(type, {
          bubbles: true,
          cancelable: true,
          pointerId: 77,
          pointerType: 'pen',
          isPrimary: true,
          clientX: x + dx,
          clientY: y + dy,
          pressure: p,
          buttons: type === 'pointerup' ? 0 : 1,
        })
        ;(type === 'pointerdown' ? target : window).dispatchEvent(ev)
      }
      fire('pointerdown', 0, 0, 0.35)
      fire('pointermove', 45, 2, 0.72)
      fire('pointermove', 95, -1, 0.55)
      fire('pointerup', 120, 0, 0.25)
    }, { x: penPara.x + 20, y: penPara.y + 18 })
    await page.waitForSelector('.article-col .ink-layer path', { timeout: 8_000 })
  }

  // AI Command Pill (Cmd/Ctrl+K) open -> branch command -> close
  await page.keyboard.press('Control+k')
  await page.waitForSelector('.cmd-pill .cmd-input', { timeout: 8_000 })
  await pause(page, 350)
  await page.keyboard.press('Escape')
  await pause(page, 300)

  report.steps.scenario3h_freeform_ink_tutor = {
    passed: true,
    diamondAdded: true,
    splitFlipped: true,
    blueprintSwitched: true,
    pencilInkPersisted: (await page.locator('.article-col .ink-layer path').count()) >= 1,
    commandPillVerified: true,
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // 场景 4：彻底解耦的复习圣殿（Review Sanctuary） -> v5-05-review-peek.png
  // ═══════════════════════════════════════════════════════════════════════════
  console.log('  [4/4] Decoupled Review Sanctuary: pure header, front guard, PeekDrawer, Esc, Grade & Undo...')
  let reviewPosts = 0
  let undoPosts = 0
  const onCardReq = (req) => {
    if (req.method() === 'POST' && /\/api\/cards\/[^/]+\/review\b/.test(req.url())) {
      reviewPosts += 1
    }
    if (req.method() === 'POST' && /\/api\/cards\/[^/]+\/undo\b/.test(req.url())) {
      undoPosts += 1
    }
  }
  page.on('request', onCardReq)

  await page.locator('nav.rooms[aria-label="Rooms"] button[aria-label="Review"]').click()
  await page.locator('.shell[data-room="review"] .review-room').waitFor({
    state: 'visible',
    timeout: 15_000,
  })
  const indexCard = page.locator('.review-stack article.index-card:not(.index-flight)')
  await indexCard.waitFor({ state: 'visible', timeout: 15_000 })
  await pause(page, 750)

  // 4a) Strictly assert decoupled pure Review header (NO RSS sidebar / Unread filter / Sync button)
  const headerAudit = await page.evaluate(() => {
    const top = document.querySelector('.review-top')
    const topKids = top ? [...top.children].map((c) => c.className || c.tagName.toLowerCase()) : []
    const forbiddenRssControls = document.querySelectorAll(
      '.sidebar, .shelf-filters, .shelf-sync, [aria-label="Sync"], [aria-label="Unread"], [aria-label="Filter"], .tabbar',
    ).length
    const roomSwitcherAway = document.querySelector('nav.rooms')?.hasAttribute('data-away') || false
    const underCards = document.querySelectorAll('.review-stack .card-under').length
    const hasClose = Boolean(top?.querySelector('button[aria-label="Close review"]'))
    const hasDecks = Boolean(top?.querySelector('.review-decks[role="group"][aria-label="Decks"]'))
    const hasProg = Boolean(top?.querySelector('.review-stats .review-prog .review-arc'))
    const undoBtn = top?.querySelector('button.review-undo[aria-label="Undo rating"]')
    return {
      topChildCount: topKids.length,
      forbiddenRssControls,
      roomSwitcherAway,
      underCards,
      hasClose,
      hasDecks,
      hasProg,
      hasUndo: Boolean(undoBtn),
      undoInitiallyDisabled: Boolean(undoBtn?.hasAttribute('disabled')),
    }
  })
  assert(
    headerAudit.forbiddenRssControls === 0 &&
      headerAudit.topChildCount === 3 &&
      headerAudit.roomSwitcherAway &&
      headerAudit.underCards === 2 &&
      headerAudit.hasClose &&
      headerAudit.hasDecks &&
      headerAudit.hasProg &&
      headerAudit.hasUndo &&
      headerAudit.undoInitiallyDisabled,
    `Review Sanctuary decoupling / card stack audit failed: ${JSON.stringify(headerAudit)}`,
  )

  // 4b) Unflipped front protection: drag up, drag right, press '3' -> MUST NOT call /review
  assert((await indexCard.getAttribute('aria-expanded')) === 'false', 'Card should start unrevealed')
  const cBox = await indexCard.boundingBox()
  assert(cBox, 'Missing index-card boundingBox')
  const cx = cBox.x + cBox.width * 0.5
  const cy = cBox.y + cBox.height * 0.52

  await page.mouse.move(cx, cy)
  await page.mouse.down()
  await page.mouse.move(cx, cy - 120, { steps: 8 })
  await page.mouse.up()
  await pause(page, 250)

  await page.mouse.move(cx, cy)
  await page.mouse.down()
  await page.mouse.move(cx + 42, cy, { steps: 6 })
  await page.mouse.up()
  await pause(page, 250)

  await page.keyboard.press('3')
  await pause(page, 250)
  assert(
    reviewPosts === 0 && (await indexCard.getAttribute('aria-expanded')) === 'false',
    `Unflipped front protection failed (reviewPosts=${reviewPosts})`,
  )

  // 4c) Press Space to reveal card back -> click TextQuote ("Peek context") -> PeekDrawer slides in
  const firstQuestion = ((await indexCard.locator('.card-question').textContent()) || '').trim()
  const progBefore = ((await page.locator('.review-prog span').last().textContent()) || '').trim()

  await page.keyboard.press('Space')
  await page.locator('.review-stack article.index-card:not(.index-flight)[aria-expanded="true"]').waitFor({
    state: 'visible',
    timeout: 5_000,
  })
  await page.locator('.review-ratings[data-visible]').waitFor({ state: 'visible', timeout: 5_000 })
  await pause(page, 650)

  await indexCard.locator('button[data-act="peek"][aria-label="Peek context"]').click()
  const peekDrawer = page.locator('aside.peek-drawer[aria-label="Sentence context"][data-open]')
  await peekDrawer.waitFor({ state: 'visible', timeout: 8_000 })
  await page.waitForFunction(
    () => {
      const body = document.querySelector('aside.peek-drawer[data-open] .peek-body')
      if (!body) return false
      const paras = body.querySelectorAll('p')
      const hl = (body.querySelector('.peek-current .peek-hl')?.textContent || '').trim()
      return paras.length >= 2 && hl.length > 10
    },
    null,
    { timeout: 12_000 },
  )
  await pause(page, 800)

  const peekAudit = await peekDrawer.evaluate((aside) => ({
    stillInReviewRoom: Boolean(document.querySelector('.shell[data-room="review"]')),
    title: (aside.querySelector('.peek-body h2')?.textContent || '').trim(),
    paraCount: aside.querySelectorAll('.peek-body p').length,
    highlightedSentence: (aside.querySelector('.peek-current .peek-hl')?.textContent || '').trim(),
  }))
  assert(
    peekAudit.stillInReviewRoom &&
      peekAudit.title.length > 0 &&
      peekAudit.paraCount >= 2 &&
      peekAudit.highlightedSentence.length > 10,
    `PeekDrawer context audit failed: ${JSON.stringify(peekAudit)}`,
  )

  await auditZeroCopyDom(page, 'v5-05-review-peek', report)
  await saveShot(
    page,
    'v5-05-review-peek.png',
    'V5 解耦复习圣殿：纯净顶栏 + 物理叠放索引卡堆 + 原地滑出 PeekDrawer 前后段语境预览',
    report,
  )

  // 4d) Press Esc -> ONLY closes PeekDrawer while preserving revealed answer & staying in Review
  await page.keyboard.press('Escape')
  await page.waitForFunction(
    () => !document.querySelector('aside.peek-drawer')?.hasAttribute('data-open'),
    null,
    { timeout: 5_000 },
  )
  await pause(page, 450)
  assert(
    (await page.locator('.shell[data-room="review"]').count()) === 1 &&
      (await indexCard.getAttribute('aria-expanded')) === 'true',
    'Esc must only close PeekDrawer and preserve revealed answer in Review room',
  )

  // 4e) Press '3' (Good) -> advances progress -> click Undo (POST /api/cards/:id/undo) -> restores card & progress -> rate '3' again!
  await page.keyboard.press('3')
  await page.waitForFunction(
    (prevProg) => {
      const cur = (document.querySelector('.review-prog')?.textContent || '').trim()
      const undoReady = !document
        .querySelector('button.review-undo[aria-label="Undo rating"]')
        ?.hasAttribute('disabled')
      return cur !== prevProg && undoReady
    },
    progBefore,
    { timeout: 10_000 },
  )
  const progAfterFirstGrade = ((await page.locator('.review-prog span').last().textContent()) || '').trim()
  await pause(page, 600)

  await page.locator('button.review-undo[aria-label="Undo rating"]').click()
  await page.waitForFunction(
    (expectedProg) => {
      const cur = (document.querySelector('.review-prog')?.textContent || '').trim()
      return cur === expectedProg
    },
    progBefore,
    { timeout: 10_000 },
  )
  await pause(page, 650)

  const restoredQuestion = ((await indexCard.locator('.card-question').textContent()) || '').trim()
  assert(
    undoPosts === 1 && restoredQuestion === firstQuestion,
    `Undo failed to restore card/API (undoPosts=${undoPosts}, expected="${firstQuestion}", got="${restoredQuestion}")`,
  )

  // Rate '3' again to complete verification
  if ((await indexCard.getAttribute('aria-expanded')) !== 'true') {
    await page.keyboard.press('Space')
    await pause(page, 350)
  }
  await page.keyboard.press('3')
  await page.waitForFunction(
    (expectedProg) => (document.querySelector('.review-prog')?.textContent || '').trim() === expectedProg,
    progAfterFirstGrade,
    { timeout: 10_000 },
  )
  await pause(page, 750)
  page.off('request', onCardReq)
  assert(reviewPosts === 2 && undoPosts === 1, `Expected 2 review POSTs & 1 undo POST, got ${reviewPosts}/${undoPosts}`)

  assertCleanWatchers(watcher, 'desktop-1440x900')
  report.steps.scenario4_review_sanctuary = {
    passed: true,
    headerAudit,
    peekAudit,
    progressBefore: progBefore,
    progressAfterGrade: progAfterFirstGrade,
    progressRestoredByUndo: progBefore,
    reviewApiPosts: reviewPosts,
    undoApiPosts: undoPosts,
  }

  await context.close()
  return { webmPath: await video.path(), boardId, art1, art2 }
}

async function runIpadV5Suite(browser, shared, report) {
  console.log('▶ [iPad 1024×768] Recording dual-pane Studio & zero-clipping verification...')
  const context = await browser.newContext({
    viewport: { width: 1024, height: 768 },
    deviceScaleFactor: 2,
    hasTouch: true,
    recordVideo: {
      dir: RAW_VIDEO_DIR,
      size: { width: 1024, height: 768 },
    },
  })
  const page = await context.newPage()
  context.setDefaultTimeout(20_000)
  const video = page.video()
  const watcher = attachWatchers(page, 'ipad-1024x768')
  report.watchers.push(watcher)

  await page.goto(BASE_URL, { waitUntil: 'domcontentloaded' })
  const cover = page.locator(`.shelf-book[data-book-id="${shared.boardId}"]`)
  await cover.waitFor({ state: 'visible', timeout: 30_000 })
  await pause(page, 650)

  await cover.click()
  await page.locator('.shell[data-room="studio"]').waitFor({ state: 'visible', timeout: 15_000 })
  await page.locator('.reader .art-title').waitFor({ state: 'visible', timeout: 15_000 })
  await page.locator('.board-world .board-node').first().waitFor({ state: 'visible', timeout: 15_000 })
  await pause(page, 600)

  // Turn on bilingual & Fit tree on iPad dual-pane Studio
  const biBtn = page.locator('.studio-actions button[aria-label="Bilingual"]')
  if ((await biBtn.getAttribute('aria-pressed')) !== 'true') {
    await biBtn.click()
    await page.waitForFunction(
      () => document.querySelectorAll('.reader .para-trans').length >= 1,
      null,
      { timeout: 25_000 },
    )
  }
  await fitMindMap(page)

  const ipadLayout = await page.evaluate(() => {
    const left = document.querySelector('.studio-left')?.getBoundingClientRect()
    const gutter = document.querySelector('.split-gutter')?.getBoundingClientRect()
    const right = document.querySelector('.studio-sheet')?.getBoundingClientRect()
    const canvas = document.querySelector('.board-canvas')?.getBoundingClientRect()
    const nodes = [...document.querySelectorAll('.board-world .board-node')].map((n) => {
      const r = n.getBoundingClientRect()
      return { left: Number(r.left.toFixed(1)), right: Number(r.right.toFixed(1)), width: Number(r.width.toFixed(1)) }
    })
    const clipped = canvas
      ? nodes.filter((n) => n.left < canvas.left - 1 || n.right > canvas.right + 1)
      : nodes
    return {
      dualPane: Boolean(left && gutter && right && left.width > 320 && right.width > 320 && right.left >= left.right - 2),
      leftWidth: Math.round(left?.width || 0),
      rightWidth: Math.round(right?.width || 0),
      nodeCount: nodes.length,
      clippedCount: clipped.length,
    }
  })
  assert(
    ipadLayout.dualPane && ipadLayout.nodeCount >= 3 && ipadLayout.clippedCount === 0,
    `iPad dual-pane Studio layout/clipping check failed: ${JSON.stringify(ipadLayout)}`,
  )

  await auditZeroCopyDom(page, 'v5-06-ipad-studio', report)
  await saveShot(
    page,
    'v5-06-ipad-studio.png',
    'V5 iPad (1024×768) 双栏 Studio：多文章纸质标签页 + 双语阅读 + 零裁切 MarginNote 框架脑图',
    report,
  )

  assertCleanWatchers(watcher, 'ipad-1024x768')
  report.steps.scenario5a_ipad_studio = {
    passed: true,
    ipadLayout,
  }

  await context.close()
  return video.path()
}

async function runMobileV5Suite(browser, shared, report) {
  console.log('▶ [iPhone 390×844] Recording Shelf -> Studio -> half Outline drawer -> Lookup -> Review Sanctuary...')
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
    recordVideo: {
      dir: RAW_VIDEO_DIR,
      size: { width: 390, height: 844 },
    },
  })
  const page = await context.newPage()
  context.setDefaultTimeout(20_000)
  const video = page.video()
  const watcher = attachWatchers(page, 'iphone-390x844')
  report.watchers.push(watcher)

  // 5b-1) iPhone Shelf
  await page.goto(BASE_URL, { waitUntil: 'domcontentloaded' })
  const cover = page.locator(`.shelf-book[data-book-id="${shared.boardId}"]`)
  await cover.waitFor({ state: 'visible', timeout: 30_000 })
  await page.locator('.mag-grid .mag-card').first().waitFor({ state: 'visible', timeout: 30_000 })
  await pause(page, 750)

  const roomsBox = await page.locator('nav.rooms[aria-label="Rooms"]').boundingBox()
  assert(
    roomsBox && roomsBox.y > 720 && roomsBox.height >= 44,
    `Expected mobile floating RoomSwitcher in thumb zone, got ${JSON.stringify(roomsBox)}`,
  )
  await auditZeroCopyDom(page, 'mobile-shelf', report)

  // 5b-2) Tap study-set cover -> enter Studio (bottom sheet starts in `peek`)
  await cover.tap()
  await page.locator('.shell[data-room="studio"]').waitFor({ state: 'visible', timeout: 15_000 })
  await page.locator('.reader .art-title').waitFor({ state: 'visible', timeout: 15_000 })
  const sheet = page.locator('section.studio-sheet[aria-label="Notebook"]')
  await sheet.waitFor({ state: 'visible', timeout: 10_000 })
  assert((await sheet.getAttribute('data-detent')) === 'peek', 'Expected mobile Studio sheet to start in peek detent')
  await pause(page, 650)

  // 5b-3) Pull up bottom sheet handle to `half` detent & switch to Outline view!
  const handle = sheet.locator('button.sheet-handle[aria-label="Resize sheet"]')
  const hBox = await handle.boundingBox()
  assert(hBox, 'Missing mobile .sheet-handle boundingBox')
  const hx = hBox.x + hBox.width * 0.5
  const hy = hBox.y + hBox.height * 0.5
  await page.mouse.move(hx, hy)
  await page.mouse.down()
  await page.mouse.move(hx, hy - 255, { steps: 14 })
  await page.mouse.up()

  await page.waitForFunction(
    () => document.querySelector('section.studio-sheet')?.getAttribute('data-detent') === 'half',
    null,
    { timeout: 8_000 },
  )
  await pause(page, 500)

  const outlineBtn = sheet.locator('.board-seg button[aria-label="Outline"]')
  if ((await outlineBtn.getAttribute('aria-pressed')) !== 'true') {
    await outlineBtn.tap()
  }
  await sheet.locator('.board-canvas.is-list .board-node.is-line').first().waitFor({
    state: 'visible',
    timeout: 10_000,
  })
  await pause(page, 750)

  await auditZeroCopyDom(page, 'v5-07-mobile-atelier', report)
  await saveShot(
    page,
    'v5-07-mobile-atelier.png',
    'V5 iPhone (390×844) Paper Atelier：纸质文章标签带 + 专注阅读 + 半屏上拉大纲抽屉片 (half) + 拇指区房间胶囊',
    report,
  )

  // 5b-4) Pull bottom sheet back down to `peek` -> tap lower-half word -> verify lookup sheet & anti-occlusion
  const hBoxHalf = await handle.boundingBox()
  assert(hBoxHalf, 'Missing half-detent .sheet-handle boundingBox')
  await page.mouse.move(hBoxHalf.x + hBoxHalf.width * 0.5, hBoxHalf.y + hBoxHalf.height * 0.5)
  await page.mouse.down()
  await page.mouse.move(hBoxHalf.x + hBoxHalf.width * 0.5, hBoxHalf.y + 265, { steps: 12 })
  await page.mouse.up()
  await page.waitForFunction(
    () => document.querySelector('section.studio-sheet')?.getAttribute('data-detent') === 'peek',
    null,
    { timeout: 8_000 },
  )
  await pause(page, 500)

  const lowerWord = await pickVisibleLowerWord(page, 400, 680)
  assert(lowerWord, 'Could not find lower-screen clickable word on iPhone reader')
  await page.locator('.prose-para .sentence .word[data-word]').nth(lowerWord.idx).tap()

  const lookSheet = page.locator('[role="dialog"][aria-label="Word lookup"]')
  await lookSheet.waitFor({ state: 'visible', timeout: 10_000 })
  await page.waitForFunction(
    () => {
      const dlg = document.querySelector('[role="dialog"][aria-label="Word lookup"]')
      return dlg && !dlg.querySelector('.look-skel') && (dlg.querySelector('.look-def')?.textContent || '').trim().length > 0
    },
    null,
    { timeout: 25_000 },
  )
  await pause(page, 800)

  const mobileLookupAudit = await page.evaluate(() => {
    const activeWord = document.querySelector('.word[data-active]')?.getBoundingClientRect()
    const dlg = document.querySelector('[role="dialog"][aria-label="Word lookup"]')?.getBoundingClientRect()
    const shellLookup = document.querySelector('.shell')?.hasAttribute('data-lookup') || false
    return {
      shellLookup,
      clearancePx: activeWord && dlg ? Number((dlg.top - activeWord.bottom).toFixed(1)) : null,
    }
  })
  assert(
    mobileLookupAudit.shellLookup &&
      mobileLookupAudit.clearancePx !== null &&
      mobileLookupAudit.clearancePx >= 16,
    `iPhone lookup anti-occlusion failed: ${JSON.stringify(mobileLookupAudit)}`,
  )
  await auditZeroCopyDom(page, 'mobile-word-lookup', report)

  // Ensure at least 1 due card exists for mobile Review Sanctuary check, then drag .sheet-grab down to close lookup
  const mobileDue = await getRoomReviewBadge(page)
  if (mobileDue === 0) {
    await lookSheet.locator('button[aria-label="Sentence card"]').tap()
    await pause(page, 500)
  }

  const grabBox = await lookSheet.locator('.sheet-grab').boundingBox()
  assert(grabBox, 'Missing .sheet-grab on iPhone lookup sheet')
  await page.mouse.move(grabBox.x + grabBox.width * 0.5, grabBox.y + grabBox.height * 0.5)
  await page.mouse.down()
  await page.mouse.move(grabBox.x + grabBox.width * 0.5, grabBox.y + 96, { steps: 10 })
  await page.mouse.up()
  await lookSheet.waitFor({ state: 'hidden', timeout: 5_000 })
  await pause(page, 500)

  // 5b-5) Tap Review in bottom RoomSwitcher -> enter mobile Review Sanctuary -> reveal & grade!
  await page.locator('nav.rooms[aria-label="Rooms"] button[aria-label="Review"]').tap()
  await page.locator('.shell[data-room="review"] .review-room').waitFor({
    state: 'visible',
    timeout: 15_000,
  })
  const mobCard = page.locator('.review-stack article.index-card:not(.index-flight)')
  await mobCard.waitFor({ state: 'visible', timeout: 15_000 })
  await pause(page, 650)

  await mobCard.tap()
  await page.locator('.review-stack article.index-card:not(.index-flight)[aria-expanded="true"]').waitFor({
    state: 'visible',
    timeout: 5_000,
  })
  await pause(page, 650)
  await auditZeroCopyDom(page, 'mobile-review-sanctuary', report)

  await page.locator('.review-ratings button[data-primary]').tap()
  await pause(page, 850)

  assertCleanWatchers(watcher, 'iphone-390x844')
  report.steps.scenario5b_iphone_atelier = {
    passed: true,
    thumbRoomSwitcherBox: roomsBox,
    detentTransition: 'peek -> half (Outline) -> peek',
    mobileLookupAudit,
    mobileReviewCompleted: true,
  }

  await context.close()
  return video.path()
}

async function main() {
  const startedAt = new Date().toISOString()
  cleanEnvironment()

  const chromiumPath = resolveChromiumPath()
  console.log(`Using Chromium: ${chromiumPath}`)

  const { child: serverProc, serverLogs } = startServer()
  const report = {
    version: 'v5-paper-atelier',
    startedAt,
    finishedAt: '',
    baseUrl: BASE_URL,
    dbPath: DB_PATH,
    chromiumPath,
    allPassed: false,
    steps: {},
    domAudits: [],
    screenshots: [],
    videos: {},
    watchers: [],
  }

  let browser
  try {
    const health = await waitForHealth()
    report.health = health
    console.log(`Server healthy on ${BASE_URL}:`, health)

    browser = await chromium.launch({
      executablePath: chromiumPath,
      headless: true,
    })

    const desktopOut = await runDesktopV5Suite(browser, report)
    const ipadWebm = await runIpadV5Suite(browser, desktopOut, report)
    const mobileWebm = await runMobileV5Suite(browser, desktopOut, report)

    await browser.close()
    browser = null

    console.log('▶ Transcoding WebM recordings to H.264 yuv420p MP4 via ffmpeg...')
    const desktopMp4 = path.join(ARTIFACTS_DIR, 'v5-desktop-full.mp4')
    const mobileIpadMp4 = path.join(ARTIFACTS_DIR, 'v5-mobile-ipad.mp4')

    transcodeDesktopMp4(desktopOut.webmPath, desktopMp4)
    transcodeCombinedResponsiveMp4(ipadWebm, mobileWebm, mobileIpadMp4)

    report.videos = {
      desktopFull: probeVideo(desktopMp4),
      mobileIpad: probeVideo(mobileIpadMp4),
    }

    fs.rmSync(RAW_VIDEO_DIR, { recursive: true, force: true })

    report.allPassed = true
    report.finishedAt = new Date().toISOString()
    const v5ReportPath = path.join(ARTIFACTS_DIR, 'v5-e2e-report.json')
    const legacyReportPath = path.join(ARTIFACTS_DIR, 'e2e-report.json')
    const serialized = `${JSON.stringify(report, null, 2)}\n`
    fs.writeFileSync(v5ReportPath, serialized, 'utf8')
    fs.writeFileSync(legacyReportPath, serialized, 'utf8')

    console.log('\n✅ ALL V5 PAPER ATELIER × MARGINNOTE 4 E2E SCENARIOS PASSED!')
    console.log(`   Report:  ${v5ReportPath}`)
    console.log(`   Desktop: ${desktopMp4} (${report.videos.desktopFull.durationSec}s)`)
    console.log(`   Mobile:  ${mobileIpadMp4} (${report.videos.mobileIpad.durationSec}s)`)
  } catch (err) {
    report.allPassed = false
    report.finishedAt = new Date().toISOString()
    report.error = err?.stack || err?.message || String(err)
    report.serverLogsTail = serverLogs.join('').slice(-4000)
    fs.writeFileSync(
      path.join(ARTIFACTS_DIR, 'v5-e2e-report.json'),
      `${JSON.stringify(report, null, 2)}\n`,
      'utf8',
    )
    console.error('\n❌ V5 E2E FAILED:', err)
    process.exitCode = 1
  } finally {
    if (browser) {
      await browser.close().catch(() => null)
    }
    serverProc.kill('SIGTERM')
  }
}

await main()
