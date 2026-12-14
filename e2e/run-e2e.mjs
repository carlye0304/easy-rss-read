#!/usr/bin/env node
/**
 * EasyRSS 全链路真实浏览器 E2E 测试、P0/P1 严格回归门禁与视频取证脚本
 *
 * 严格覆盖 9 大核心链路 + 8 项回归硬门禁（零放宽）：
 * 1. 冷启动真实构建产物（清空 /tmp/easy-rss-e2e.db*）+ FreshRSS 实时同步：
 *    - 严格断言前 200 篇文章 feedTitle === '' 数量 === 0，标题/摘要残留 &gt;/&lt;/&quot;/&amp; 数量 === 0
 * 2. Apple 级阅读排版与 Aa 面板（Light / Dark / Sepia / Paper 四主题 + 字号/字体切换）：
 *    - 严格断言桌面衬线正文每行平均字符数落在 60–68 区间
 * 3. AI 全文双语对照（01-reader-bilingual.png）+ 自动分词 + 1-Tap 查词气泡（02-word-lookup.png）+ 1-Tap Layers+ 制卡
 * 4. 阅读中段滚位绝对稳定（P0-1）：
 *    - 滚至长文中段（scrollTop > 500）后切换 Sparkles 清洗/原版，首个可见锚点相对位移严格 <= 4px
 *    - 在长文中段执行点词查词、Layers+ 制卡、Network+ 摘录，.reader-scroll.scrollTop 位移严格 === 0px
 * 5. 1-Tap 跨篇摘录进 MarginNote + PanelRight 分屏脑图坞（03-reader-split-map.png）+ 跨画板摘录隔离（P0-3）：
 *    - 同一句子摘录至画板 A 后新建切换到画板 B 再次摘录，严格断言画板 A 原节点数不减少、不被误删
 * 6. 全屏 MarginNote 脑图：收件区拖拽上画布 + 右缘圆环跨篇渐变连线 SVG + ListTree 自动树状整理 +
 *    浮动栏 Layers+ 节点一键转卡（04-mindmap-cross.png）+ ArrowUpRight 回跳原文中段目标句脉冲高亮
 * 7. Anki 句子复习模式 + 正面保护（P0-2）：
 *    - 未翻面正面向上拖动 / 水平拖动 / 按评分键严格不触发 /api/cards/:id/review 请求
 *    - 按 Space 展开背面中文译文与专业语境词义（05-review-card.png），按 3 (Good) 完成评分推进队列
 * 8. iPad (1024×768) 分屏脑图坞零裁切（P1-2，06-ipad-split.png）：
 *    - 严格断言分屏脑图坞内全部节点左右边界完整落在画布边界内（0 裁切）且触控热区 >= 44px
 * 9. iPhone (390×844) 查词防遮挡与把手下滑关闭（P1-3，07-mobile-reader.png）：
 *    - 点击屏幕下半区单词后，严格断言目标词底边在浮层顶边上方 >= 16px、底部胶囊已隐藏，拖动顶部把手关闭浮层
 * 10. 全会话 0 console.error、0 pageerror、0 API 5xx、11 个关键画面 §4.5 非 data-content 零说明文字审查 0 违规
 */

import { spawn, execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT_DIR = path.resolve(__dirname, '..')
const ARTIFACTS_DIR = path.join(ROOT_DIR, 'e2e-artifacts')
const RAW_VIDEO_DIR = path.join(ARTIFACTS_DIR, 'raw-video')

const DB_PATH = '/tmp/easy-rss-e2e.db'
const PORT = Number(process.env.E2E_PORT || 18790)
const BASE_URL = `http://127.0.0.1:${PORT}`
const WEB_DIST = path.join(ROOT_DIR, 'apps/web/dist')
const SERVER_ENTRY = path.join(ROOT_DIR, 'apps/server/dist/index.js')

const FRESHRSS_URL = process.env.FRESHRSS_URL || 'https://rss.spiralpuff.com'
const FRESHRSS_USER = process.env.FRESHRSS_USER || ''
const FRESHRSS_PASS = process.env.FRESHRSS_PASS || ''

const STEP_PAUSE_MS = 760

const PREFERRED_WORDS = [
  'agents',
  'engineering',
  'architecture',
  'verification',
  'models',
  'system',
  'systems',
  'writing',
  'context',
  'design',
  'software',
  'workflow',
  'problem',
  'process',
  'quality',
  'control',
  'research',
  'language',
  'building',
  'thinking',
  'developer',
  'developers',
  'review',
  'human',
  'tools',
]

function assert(cond, message) {
  if (!cond) {
    throw new Error(`E2E Assertion Failed: ${message}`)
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
  for (const suffix of ['', '-shm', '-wal']) {
    fs.rmSync(`${DB_PATH}${suffix}`, { force: true })
  }
  fs.rmSync(RAW_VIDEO_DIR, { recursive: true, force: true })
  fs.mkdirSync(RAW_VIDEO_DIR, { recursive: true })
}

async function waitForHealth(timeoutMs = 15_000) {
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

async function auditZeroCopyDom(page, screenName, report) {
  const result = await page.evaluate(() => {
    const ALLOWED_DATA_RE = /^[\d\s:.·%+hmdw]{0,12}$/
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
        if (cur.hasAttribute('hidden')) return false
        const style = window.getComputedStyle(cur)
        if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) {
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
      sampleTokens: checkedDataTokens.slice(0, 12),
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
    `§4.5 Zero-Instructional-Copy violation on [${screenName}]: ${JSON.stringify(result.violations)}`,
  )
}

async function measureTypography(page) {
  return page.evaluate(() => {
    const col = document.querySelector('.article-col')
    if (!col) return null
    const cs = window.getComputedStyle(col)
    const fontSize = parseFloat(cs.fontSize)
    const lineHeight = parseFloat(cs.lineHeight)
    const colRect = col.getBoundingClientRect()

    const paras = [...col.querySelectorAll('.prose-para')]
    const fullLineCounts = []

    for (const para of paras) {
      const fullText = para.textContent || ''
      if (fullText.trim().length < 150) continue
      const walker = document.createTreeWalker(para, NodeFilter.SHOW_TEXT)
      const lines = []
      const range = document.createRange()
      let tn = walker.nextNode()
      while (tn) {
        const val = tn.nodeValue || ''
        for (let i = 0; i < val.length; i += 1) {
          range.setStart(tn, i)
          range.setEnd(tn, i + 1)
          const rect = range.getBoundingClientRect()
          if (rect.width === 0 && rect.height === 0) continue
          const line = lines.find((item) => Math.abs(item.top - rect.top) <= 5)
          if (line) {
            line.chars += 1
          } else {
            lines.push({ top: rect.top, chars: 1 })
          }
        }
        tn = walker.nextNode()
      }
      lines.sort((a, b) => a.top - b.top)
      if (lines.length >= 2) {
        for (const line of lines.slice(0, -1)) {
          if (line.chars >= 35) {
            fullLineCounts.push(line.chars)
          }
        }
      }
      if (fullLineCounts.length >= 12) break
    }

    const avgCharsPerLine =
      fullLineCounts.length > 0
        ? Number((fullLineCounts.reduce((a, b) => a + b, 0) / fullLineCounts.length).toFixed(1))
        : 0

    return {
      fontSize,
      lineHeight,
      lineHeightRatio: Number((lineHeight / fontSize).toFixed(2)),
      fontFamily: cs.fontFamily,
      columnWidthPx: Math.round(colRect.width),
      sampledFullLines: fullLineCounts.length,
      avgCharsPerLine,
      minLineChars: fullLineCounts.length ? Math.min(...fullLineCounts) : 0,
      maxLineChars: fullLineCounts.length ? Math.max(...fullLineCounts) : 0,
    }
  })
}

async function auditTouchTargets(page, viewportLabel, selectors) {
  const details = []
  for (const sel of selectors) {
    const loc = page.locator(sel)
    const count = await loc.count()
    for (let i = 0; i < count; i += 1) {
      const item = loc.nth(i)
      if (!(await item.isVisible())) continue
      const box = await item.boundingBox()
      if (!box) continue
      const w = Math.round(box.width)
      const h = Math.round(box.height)
      const label = (await item.getAttribute('aria-label')) || `${sel}[${i}]`
      details.push({ selector: sel, label, width: w, height: h, ok: w >= 44 && h >= 44 })
    }
  }
  const failed = details.filter((d) => !d.ok)
  assert(
    details.length > 0 && failed.length === 0,
    `Touch target <44px on [${viewportLabel}]: ${JSON.stringify(failed)}`,
  )
  return {
    viewport: viewportLabel,
    checkedCount: details.length,
    minWidth: Math.min(...details.map((d) => d.width)),
    minHeight: Math.min(...details.map((d) => d.height)),
    samples: details.slice(0, 10),
  }
}

async function pickVisibleLookupWord(page, minTop = 100, maxTop = 580, excludeWords = []) {
  const picked = await page.evaluate(
    ({ preferred, topMin, topMax, excluded }) => {
      const skip = new Set(excluded.map((w) => w.toLowerCase()))
      const spans = [...document.querySelectorAll('.prose-para .sentence .word[data-word]')]
      const candidates = []
      for (let idx = 0; idx < spans.length; idx += 1) {
        const el = spans[idx]
        const word = (el.getAttribute('data-word') || '').toLowerCase()
        if (!/^[a-z]{5,14}$/.test(word) || skip.has(word)) continue
        if (el.getClientRects().length !== 1) continue
        const rect = el.getBoundingClientRect()
        if (rect.width < 18 || rect.height < 12) continue
        if (rect.top < topMin || rect.bottom > topMax) continue
        const sentEl = el.closest('.sentence')
        const sid = sentEl?.getAttribute('data-sid') || ''
        candidates.push({
          idx,
          word,
          raw: el.textContent || word,
          sid,
          prefRank: preferred.indexOf(word),
          top: Math.round(rect.top),
          bottom: Math.round(rect.bottom),
        })
      }
      if (candidates.length === 0) return null
      const hitPref = candidates
        .filter((c) => c.prefRank >= 0)
        .sort((a, b) => a.prefRank - b.prefRank)[0]
      return hitPref || candidates[0]
    },
    { preferred: PREFERRED_WORDS, topMin: minTop, topMax: maxTop, excluded: excludeWords },
  )
  assert(picked, `Could not find a visible 5+ letter English word in [${minTop}, ${maxTop}]`)
  return picked
}

async function openEnglishArticleFromFeed(page, feedPattern, excludeTitle = '') {
  const stamps = page.locator('[role="toolbar"][aria-label="Feeds"] .stamp-btn')
  const stampCount = await stamps.count()
  let clickedStampTitle = ''
  for (let i = 0; i < stampCount; i += 1) {
    const btn = stamps.nth(i)
    const label = (await btn.getAttribute('aria-label')) || ''
    if (feedPattern.test(label)) {
      const alreadyPressed = (await btn.getAttribute('aria-pressed')) === 'true'
      if (!alreadyPressed) {
        await btn.click()
        await pause(page, 720)
      }
      clickedStampTitle = label
      break
    }
  }
  assert(clickedStampTitle, `Feed stamp matching ${feedPattern} not found`)

  const entries = page.locator('.article-list .entry')
  await entries.first().waitFor({ state: 'visible', timeout: 15_000 })
  const count = await entries.count()
  for (let i = 0; i < Math.min(count, 15); i += 1) {
    const entry = entries.nth(i)
    const title = ((await entry.locator('.entry-title').textContent()) || '').trim()
    if (!title || title === excludeTitle) continue
    const asciiLetters = (title.match(/[A-Za-z]/g) || []).length
    if (asciiLetters < 12) continue
    await entry.click()
    await page.locator('.reader .art-title').filter({ hasText: title.slice(0, 18) }).waitFor({
      state: 'visible',
      timeout: 15_000,
    })
    await pause(page, 680)
    const paraCount = await page.locator('.reader .prose-para').count()
    if (paraCount >= 3) {
      return { feedTitle: clickedStampTitle, articleTitle: title }
    }
  }
  throw new Error(`No multi-paragraph English article found in feed ${clickedStampTitle}`)
}

async function getReviewBadgeCount(page, floating = false) {
  const scope = floating ? '.float-nav' : '.topbar-mid'
  const badge = page.locator(`${scope} [role="tab"][aria-label="Review"] .badge`)
  if ((await badge.count()) === 0) return 0
  const txt = ((await badge.first().textContent()) || '').trim()
  return Number.parseInt(txt, 10) || 0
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
  try {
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
    return {
      path: mp4Path,
      bytes: stat.size,
      codec: parsed.streams?.[0]?.codec_name,
      width: parsed.streams?.[0]?.width,
      height: parsed.streams?.[0]?.height,
      pixFmt: parsed.streams?.[0]?.pix_fmt,
      durationSec: Number(Number(parsed.format?.duration || 0).toFixed(2)),
    }
  } catch {
    return { path: mp4Path, bytes: stat.size }
  }
}

async function runDesktopSuite(browser, report) {
  console.log('▶ [Desktop 1440×900] Starting strict full-chain 9-step + P0/P1 regression E2E...')
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 2,
    recordVideo: {
      dir: RAW_VIDEO_DIR,
      size: { width: 1440, height: 900 },
    },
  })
  const page = await context.newPage()
  const video = page.video()
  const watcher = attachWatchers(page, 'desktop-1440x900')
  report.watchers.push(watcher)

  // ── 1. 冷启动打开页面 → FreshRSS 真实同步 + 100% 归属完整断言 + 零 &gt; 残留断言 ──
  console.log('  1/9 Cold-start, FreshRSS real sync & 100% feed attribution check...')
  await page.goto(BASE_URL, { waitUntil: 'domcontentloaded' })
  const stamps = page.locator('[role="toolbar"][aria-label="Feeds"] .stamp-btn')
  await stamps.first().waitFor({ state: 'visible', timeout: 45_000 })
  await page.locator('.article-list .entry').first().waitFor({ state: 'visible', timeout: 45_000 })
  await pause(page, 850)

  const feedTitles = await stamps.evaluateAll((btns) =>
    btns.map((b) => b.getAttribute('aria-label') || '').filter(Boolean),
  )
  const stampTexts = await stamps.evaluateAll((btns) =>
    btns.map((b) => (b.textContent || '').trim()),
  )
  assert(feedTitles.length >= 3, `Expected >=3 real FreshRSS feeds, got ${feedTitles.length}`)
  assert(
    new Set(stampTexts).size === stampTexts.length,
    `Expected deduplicated stamp labels (P1-7), got ${JSON.stringify(stampTexts)}`,
  )

  // Trigger manual Sync click and wait for completion (0 danger-dot)
  await page.locator('button[aria-label="Sync"]').click()
  await pause(page, 600)
  await page
    .waitForFunction(() => !document.querySelector('.sync-bar'), null, { timeout: 45_000 })
    .catch(() => null)
  assert(
    (await page.locator('button[aria-label="Sync"] .danger-dot').count()) === 0,
    'FreshRSS sync showed danger-dot error',
  )
  await pause(page, 650)

  // Toggle scope filters: All → Unread → All
  const allBtn = page.locator('[role="group"][aria-label="Filter"] button[aria-label="All"]')
  const unreadBtn = page.locator('[role="group"][aria-label="Filter"] button[aria-label="Unread"]')
  await allBtn.click()
  await pause(page, 700)
  assert((await allBtn.getAttribute('aria-pressed')) === 'true', 'All scope filter not pressed')

  // Strict Regression #1: Top 200 articles must have 0 empty feedTitle & 0 residual &gt;/&lt;/&quot;/&amp;
  const attributionAudit = await page.evaluate(async () => {
    const res = await fetch('/api/articles?scope=all&limit=200')
    const data = await res.json()
    const articles = data.articles || []
    const blankFeed = articles.filter((a) => !(a.feedTitle || '').trim())
    const residualEntities = articles.filter((a) =>
      /&(?:gt|lt|quot|amp|#39);/i.test(`${a.title || ''} ${a.summary || ''}`),
    )
    const domRows = [...document.querySelectorAll('.article-list .entry')]
    const domBlankFeed = domRows.filter(
      (r) => !(r.querySelector('.entry-feed')?.textContent || '').trim(),
    )
    const domEntities = domRows.filter((r) =>
      /&(?:gt|lt|quot|amp|#39);/i.test(r.textContent || ''),
    )
    return {
      apiTotalChecked: articles.length,
      apiBlankFeedCount: blankFeed.length,
      apiResidualEntityCount: residualEntities.length,
      domVisibleRows: domRows.length,
      domBlankFeedCount: domBlankFeed.length,
      domResidualEntityCount: domEntities.length,
      sampleEntityHit: residualEntities[0]?.title || null,
    }
  })
  assert(
    attributionAudit.apiTotalChecked === 200 &&
      attributionAudit.apiBlankFeedCount === 0 &&
      attributionAudit.domBlankFeedCount === 0,
    `Regression #1 failed (empty feedTitle): ${JSON.stringify(attributionAudit)}`,
  )
  assert(
    attributionAudit.apiResidualEntityCount === 0 && attributionAudit.domResidualEntityCount === 0,
    `Regression #1 failed (residual &gt;/HTML entities): ${JSON.stringify(attributionAudit)}`,
  )

  await unreadBtn.click()
  await pause(page, 700)
  assert((await unreadBtn.getAttribute('aria-pressed')) === 'true', 'Unread scope filter not pressed')
  const unreadCount = await page.locator('.article-list .entry').count()

  await allBtn.click()
  await pause(page, 650)

  // Click feed stamp to filter by source and open English long-form article
  const art1 = await openEnglishArticleFromFeed(page, /Addy Osmani|Thariq|Anthropic/i)
  const activeFeedBadge = ((await page.locator('.active-feed-name').textContent()) || '').trim()
  assert(activeFeedBadge === art1.feedTitle, `Expected active feed pill "${art1.feedTitle}"`)
  await auditZeroCopyDom(page, 'desktop-01-freshrss-library', report)

  report.steps.desktop_1_freshrss_sync = {
    passed: true,
    feedsCount: feedTitles.length,
    feedTitles,
    stampAbbrevs: stampTexts,
    attributionAudit,
    unreadArticlesVisible: unreadCount,
    filteredFeed: activeFeedBadge,
    openedArticle1: art1.articleTitle,
  }

  // ── 2. Apple 级阅读排版（严格 60–68 chars/line）+ Aa 四主题与字号调节 ──
  console.log('  2/9 Strict Apple-grade typography (60-68 chars/line) & Aa appearance controls...')
  const typo = await measureTypography(page)
  assert(typo && typo.fontSize === 20, `Expected default Mac fontSize 20px, got ${typo?.fontSize}`)
  assert(
    typo.lineHeightRatio >= 1.65 && typo.lineHeightRatio <= 1.75,
    `Expected lineHeight ratio 1.65..1.75, got ${typo.lineHeightRatio}`,
  )
  // Strict Regression #2: avgCharsPerLine strictly within [60, 68]
  assert(
    typo.avgCharsPerLine >= 60 && typo.avgCharsPerLine <= 68,
    `Regression #2 failed: expected 60-68 chars/line, got ${typo.avgCharsPerLine} (width=${typo.columnWidthPx}px)`,
  )

  await page.locator('button[aria-label="Appearance"]').click()
  const typeDialog = page.locator('[role="dialog"][aria-label="Appearance"]')
  await typeDialog.waitFor({ state: 'visible' })
  await pause(page, 700)
  await auditZeroCopyDom(page, 'desktop-02-appearance-panel', report)

  const themesChecked = []
  for (const [label, expectedAttr] of [
    ['Light', 'light'],
    ['Dark', 'dark'],
    ['Sepia', 'sepia'],
    ['Paper', 'paper'],
  ]) {
    await typeDialog.locator(`button[aria-label="${label}"]`).click()
    await pause(page, 700)
    const activeTheme = await page.evaluate(() => document.documentElement.dataset.theme)
    assert(activeTheme === expectedAttr, `Theme "${label}" expected ${expectedAttr}, got ${activeTheme}`)
    themesChecked.push(`${label}->${activeTheme}`)
  }

  const largerBtn = typeDialog.locator('button[aria-label="Larger font"]')
  const smallerBtn = typeDialog.locator('button[aria-label="Smaller font"]')
  await largerBtn.click()
  await pause(page, 380)
  await largerBtn.click()
  await pause(page, 620)
  const sizeAfterGrow = ((await typeDialog.locator('.size-num').textContent()) || '').trim()
  const computed22 = await page.evaluate(
    () => window.getComputedStyle(document.querySelector('.article-col')).fontSize,
  )
  assert(sizeAfterGrow === '22' && computed22 === '22px', `Expected 22px, got ${sizeAfterGrow}/${computed22}`)

  await typeDialog.locator('button[aria-label="Sans"]').click()
  await pause(page, 580)
  assert((await page.evaluate(() => document.documentElement.dataset.font)) === 'sans', 'Sans switch failed')

  await typeDialog.locator('button[aria-label="Serif"]').click()
  await pause(page, 580)
  assert((await page.evaluate(() => document.documentElement.dataset.font)) === 'serif', 'Serif switch failed')

  await smallerBtn.click()
  await pause(page, 350)
  await smallerBtn.click()
  await pause(page, 580)
  assert(((await typeDialog.locator('.size-num').textContent()) || '').trim() === '20', 'Restore 20px failed')

  await page.locator('.pop-backdrop').click()
  await typeDialog.waitFor({ state: 'hidden' })
  await pause(page, 620)

  report.steps.desktop_2_typography_themes = {
    passed: true,
    typography: typo,
    themesChecked,
    fontSizeAdjustedTo: 22,
    restoredTo: 20,
  }

  // ── 3 & 4a. Languages 开启 AI 全文双语对照 + 零布局跳动 + 01-reader-bilingual.png ──
  console.log('  3/9 Languages full-article bilingual translation (01-reader-bilingual.png)...')
  const colBeforeTrans = await page.evaluate(() => {
    const col = document.querySelector('.article-col').getBoundingClientRect()
    const head = document.querySelector('.art-title').getBoundingClientRect()
    return { left: Math.round(col.left), width: Math.round(col.width), headTop: Math.round(head.top) }
  })

  const transBtn = page.locator('button[aria-label="Translate"]')
  await transBtn.click()
  assert((await transBtn.getAttribute('aria-pressed')) === 'true', 'Translate button not pressed')

  await page.waitForFunction(
    () => {
      const nodes = [...document.querySelectorAll('.para-trans')]
      return nodes.filter((n) => /[\u4e00-\u9fff]/.test(n.textContent || '')).length >= 2
    },
    null,
    { timeout: 35_000 },
  )
  await pause(page, 850)

  const colAfterTrans = await page.evaluate(() => {
    const col = document.querySelector('.article-col').getBoundingClientRect()
    const head = document.querySelector('.art-title').getBoundingClientRect()
    const zhSamples = [...document.querySelectorAll('.para-trans')]
      .map((n) => (n.textContent || '').trim())
      .filter((t) => /[\u4e00-\u9fff]/.test(t))
    return {
      left: Math.round(col.left),
      width: Math.round(col.width),
      headTop: Math.round(head.top),
      zhCount: zhSamples.length,
      sampleZh: zhSamples[0]?.slice(0, 90) || '',
    }
  })
  assert(
    Math.abs(colAfterTrans.left - colBeforeTrans.left) <= 2 &&
      Math.abs(colAfterTrans.width - colBeforeTrans.width) <= 2 &&
      Math.abs(colAfterTrans.headTop - colBeforeTrans.headTop) <= 2,
    `Layout jumped on bilingual toggle: ${JSON.stringify({ colBeforeTrans, colAfterTrans })}`,
  )
  await auditZeroCopyDom(page, 'desktop-03-bilingual', report)
  const shot01 = path.join(ARTIFACTS_DIR, '01-reader-bilingual.png')
  await page.screenshot({ path: shot01 })
  report.screenshots.push({ file: '01-reader-bilingual.png', path: shot01, desc: 'AI 全文双语对照阅读视图（63ch 黄金行宽）' })

  report.steps.desktop_4_bilingual_translation = {
    passed: true,
    translatedParagraphs: colAfterTrans.zhCount,
    sampleZh: colAfterTrans.sampleZh,
    layoutDeltaPx: {
      left: colAfterTrans.left - colBeforeTrans.left,
      width: colAfterTrans.width - colBeforeTrans.width,
      headTop: colAfterTrans.headTop - colBeforeTrans.headTop,
    },
  }

  // ── 5. 自动分词 + 1-Tap 查词气泡 (02-word-lookup.png) + 1-Tap Layers+ 制卡 ──
  console.log('  4/9 Auto word segmentation, 1-Tap lookup (02-word-lookup.png) & 1-Tap SRS card...')
  const totalWords = await page.locator('.prose-para .sentence .word[data-word]').count()
  assert(totalWords >= 30, `Expected >=30 segmented clickable words, got ${totalWords}`)
  const dueBeforeCard1 = await getReviewBadgeCount(page, false)

  const targetWord = await pickVisibleLookupWord(page, 130, 560)
  await page.locator('.prose-para .sentence .word[data-word]').nth(targetWord.idx).click()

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
  await pause(page, 850)

  const lookupDetails = await bubble.evaluate((dlg) => ({
    term: (dlg.querySelector('.look-term')?.textContent || '').trim(),
    ipa: (dlg.querySelector('.look-ipa')?.textContent || '').trim(),
    pos: (dlg.querySelector('.look-pos')?.textContent || '').trim(),
    meaning: (dlg.querySelector('.look-def')?.textContent || '').trim(),
    sentTrans: (dlg.querySelector('.look-sent')?.textContent || '').trim(),
  }))
  assert(lookupDetails.ipa.length > 0, `Expected phonetic IPA for "${lookupDetails.term}"`)
  assert(lookupDetails.meaning.length > 0, `Expected meaning for "${lookupDetails.term}"`)
  assert(/[\u4e00-\u9fff]/.test(lookupDetails.sentTrans), 'Expected Chinese sentence translation in bubble')
  if (lookupDetails.term.toLowerCase() === 'agents') {
    assert(
      lookupDetails.meaning.includes('智能体'),
      `Expected AI-domain gloss "智能体" for agents, got "${lookupDetails.meaning}"`,
    )
  }

  await auditZeroCopyDom(page, 'desktop-04-word-lookup', report)
  const shot02 = path.join(ARTIFACTS_DIR, '02-word-lookup.png')
  await page.screenshot({ path: shot02 })
  report.screenshots.push({
    file: '02-word-lookup.png',
    path: shot02,
    desc: '1-Tap 语境查词气泡（音标 / AI 专业语境释义 / 整句中文译文）',
  })

  await bubble.locator('button[aria-label="Sentence card"]').click()
  await page.waitForFunction(
    (expected) => {
      const b = document.querySelector('.topbar-mid [role="tab"][aria-label="Review"] .badge')
      return Number.parseInt(b?.textContent || '0', 10) === expected
    },
    dueBeforeCard1 + 1,
    { timeout: 10_000 },
  )
  await pause(page, 720)

  const wordMarkInfo = await page.evaluate((w) => {
    const el = document.querySelector(`.prose-para .word[data-word="${CSS.escape(w)}"]`)
    if (!el) return null
    return {
      state: el.getAttribute('data-state'),
      textDecorationLine: window.getComputedStyle(el).textDecorationLine,
    }
  }, targetWord.word)
  assert(
    wordMarkInfo &&
      (wordMarkInfo.state === 'learning' || wordMarkInfo.state === 'due') &&
      wordMarkInfo.textDecorationLine.includes('underline'),
    `Expected saved word underline state, got ${JSON.stringify(wordMarkInfo)}`,
  )

  await page.keyboard.press('Escape')
  await bubble.waitFor({ state: 'hidden', timeout: 5_000 })
  await pause(page, 550)

  report.steps.desktop_5_word_lookup_and_card = {
    passed: true,
    segmentedWords: totalWords,
    lookup: lookupDetails,
    reviewBadgeBefore: dueBeforeCard1,
    reviewBadgeAfter: dueBeforeCard1 + 1,
    wordUnderlineState: wordMarkInfo,
  }

  // ── 3b & P0-1. 长文中段 (scrollTop > 500) 滚位绝对稳定 + Sparkles 清洗/原版锚定 <= 4px ──
  console.log('  5/9 Strict mid-article scroll lock (P0-1: scrollTop > 500, delta === 0px & Sparkles <= 4px)...')
  const midScrollSetup = await page.evaluate(() => {
    const scroller = document.querySelector('.reader-scroll')
    scroller.scrollTop = 680
    scroller.dispatchEvent(new Event('scroll'))
    return Math.round(scroller.scrollTop)
  })
  assert(midScrollSetup > 500, `Expected mid-article scrollTop > 500, got ${midScrollSetup}`)
  await pause(page, 700)

  // Capture first visible sentence anchor relative offset before Sparkles toggle (TOP_OFFSET = 72 in useReaderScroll.ts)
  const readTopVisibleAnchor = () =>
    page.evaluate(() => {
      const host = document.querySelector('.reader-scroll')
      const hostTop = host.getBoundingClientRect().top
      const threshold = hostTop + 72
      for (const sent of host.querySelectorAll('[data-sid]')) {
        const rect = sent.getBoundingClientRect()
        if (rect.bottom >= threshold) {
          return {
            sid: sent.getAttribute('data-sid'),
            pid: sent.closest('[data-pid]')?.getAttribute('data-pid') || null,
            offset: rect.top - hostTop,
            scrollTop: host.scrollTop,
          }
        }
      }
      return null
    })

  const anchorBeforeClean = await readTopVisibleAnchor()
  assert(anchorBeforeClean?.sid, 'Could not find mid-article visible sentence anchor')

  const cleanBtn = page.locator('button[aria-label="Clean"]')
  assert((await cleanBtn.getAttribute('aria-pressed')) === 'true', 'Clean should start pressed')
  await cleanBtn.click() // -> Raw view
  await pause(page, 700)
  assert((await cleanBtn.getAttribute('aria-pressed')) === 'false', 'Clean should toggle off')

  const offsetInRaw = await page.evaluate(
    ({ sid, pid }) => {
      const host = document.querySelector('.reader-scroll')
      const el =
        host.querySelector(`[data-sid="${CSS.escape(sid)}"]`) ||
        (pid ? host.querySelector(`[data-pid="${CSS.escape(pid)}"]`) : null)
      return el ? el.getBoundingClientRect().top - host.getBoundingClientRect().top : null
    },
    { sid: anchorBeforeClean.sid, pid: anchorBeforeClean.pid },
  )
  const rawDelta = offsetInRaw === null ? 999 : Number(Math.abs(offsetInRaw - anchorBeforeClean.offset).toFixed(2))
  assert(
    rawDelta <= 4,
    `Regression #3 failed (Clean->Raw anchor delta > 4px): delta=${rawDelta}px`,
  )

  await cleanBtn.click() // -> AI Clean view (also triggers async cleanArticle update!)
  await pause(page, 850)
  assert((await cleanBtn.getAttribute('aria-pressed')) === 'true', 'Clean should toggle back on')

  const offsetBackClean = await page.evaluate(
    ({ sid, pid }) => {
      const host = document.querySelector('.reader-scroll')
      const el =
        host.querySelector(`[data-sid="${CSS.escape(sid)}"]`) ||
        (pid ? host.querySelector(`[data-pid="${CSS.escape(pid)}"]`) : null)
      return el ? el.getBoundingClientRect().top - host.getBoundingClientRect().top : null
    },
    { sid: anchorBeforeClean.sid, pid: anchorBeforeClean.pid },
  )
  const cleanDelta =
    offsetBackClean === null ? 999 : Number(Math.abs(offsetBackClean - anchorBeforeClean.offset).toFixed(2))
  assert(
    cleanDelta <= 4,
    `Regression #3 failed (Raw->Clean anchor delta > 4px): delta=${cleanDelta}px`,
  )

  // Now strictly assert scrollTop delta === 0 during mid-article lookup, card save, AND excerpt!
  const scrollLockedAt = await page.evaluate(() => document.querySelector('.reader-scroll').scrollTop)
  assert(scrollLockedAt > 500, `Expected mid-article scrollTop > 500, got ${scrollLockedAt}`)

  const midWord = await pickVisibleLookupWord(page, 160, 620, [targetWord.word])
  await page.locator('.prose-para .sentence .word[data-word]').nth(midWord.idx).click()
  await bubble.waitFor({ state: 'visible', timeout: 10_000 })
  await page.waitForFunction(
    () => {
      const dlg = document.querySelector('[role="dialog"][aria-label="Word lookup"]')
      return dlg && !dlg.querySelector('.look-skel')
    },
    null,
    { timeout: 25_000 },
  )
  await pause(page, 500)
  const scrollAfterLookup = await page.evaluate(() => document.querySelector('.reader-scroll').scrollTop)
  assert(
    scrollAfterLookup === scrollLockedAt,
    `Regression #3 failed: scrollTop moved during mid-article word lookup (${scrollLockedAt} -> ${scrollAfterLookup})`,
  )

  const dueBeforeMidCard = await getReviewBadgeCount(page, false)
  await bubble.locator('button[aria-label="Sentence card"]').click()
  await page.waitForFunction(
    (expected) => {
      const b = document.querySelector('.topbar-mid [role="tab"][aria-label="Review"] .badge')
      return Number.parseInt(b?.textContent || '0', 10) === expected
    },
    dueBeforeMidCard + 1,
    { timeout: 10_000 },
  )
  await pause(page, 500)
  const scrollAfterCard = await page.evaluate(() => document.querySelector('.reader-scroll').scrollTop)
  assert(
    scrollAfterCard === scrollLockedAt,
    `Regression #3 failed: scrollTop moved during mid-article card creation (${scrollLockedAt} -> ${scrollAfterCard})`,
  )

  // Excerpt Article 1 sentence right here at mid-article via 1-Tap Network+!
  const art1Sid = midWord.sid
  await bubble.locator('button[aria-label="Excerpt to board"]').click()
  await page.waitForFunction(
    (sid) => document.querySelector(`.sentence[data-sid="${CSS.escape(sid)}"]`)?.hasAttribute('data-excerpt'),
    art1Sid,
    { timeout: 10_000 },
  )
  await pause(page, 500)
  const scrollAfterExcerpt = await page.evaluate(() => document.querySelector('.reader-scroll').scrollTop)
  assert(
    scrollAfterExcerpt === scrollLockedAt,
    `Regression #3 failed: scrollTop moved during mid-article excerpt (${scrollLockedAt} -> ${scrollAfterExcerpt})`,
  )

  await page.keyboard.press('Escape')
  await bubble.waitFor({ state: 'hidden', timeout: 5_000 })
  await pause(page, 500)

  report.steps.desktop_3_ai_clean_and_scroll_lock = {
    passed: true,
    anchoredSid: anchorBeforeClean.sid,
    cleanToRawDeltaPx: rawDelta,
    rawToCleanDeltaPx: cleanDelta,
    midScrollTop: scrollLockedAt,
    deltaOnLookupPx: scrollAfterLookup - scrollLockedAt,
    deltaOnCardSavePx: scrollAfterCard - scrollLockedAt,
    deltaOnExcerptPx: scrollAfterExcerpt - scrollLockedAt,
  }

  // ── 6 & P0-3. 跨篇摘录进 MarginNote + PanelRight 分屏脑图坞 (03) + 跨画板摘录隔离断言 ──
  console.log('  6/9 Cross-article excerpt, split Board dock (03-reader-split-map.png) & cross-board isolation (P0-3)...')
  const secondFeedRe = /Anthropic/i.test(art1.feedTitle)
    ? /Addy Osmani|Thariq/i
    : /Anthropic|Thariq|大厂 Agent/i
  const art2 = await openEnglishArticleFromFeed(page, secondFeedRe, art1.articleTitle)
  assert(art2.articleTitle !== art1.articleTitle, 'Second article must differ from first article')

  // Excerpt a sentence from Article 2 via SentRail Network+
  await page.mouse.move(12, 12)
  await pause(page, 200)
  const art2Pt = await page.evaluate(() => {
    for (const el of document.querySelectorAll('.prose-para .sentence')) {
      const r = el.getClientRects()[0]
      if (r && r.width > 24 && r.top > 90 && r.bottom < window.innerHeight - 100) {
        return {
          sid: el.getAttribute('data-sid') || '',
          x: Math.round(r.left + Math.min(20, r.width * 0.4)),
          railX: Math.max(8, Math.round(r.left - 22)),
          y: Math.round(r.top + r.height * 0.5),
        }
      }
    }
    return null
  })
  assert(art2Pt?.sid, 'No visible sentence found in Article 2')
  const art2Sid = art2Pt.sid
  await page.mouse.move(art2Pt.x, art2Pt.y, { steps: 5 })
  await page.locator('.sent-rail button[aria-label="Excerpt to board"]').waitFor({ state: 'visible' })
  await page.mouse.move(art2Pt.railX, art2Pt.y, { steps: 4 })
  await pause(page, 350)
  await page.locator('.sent-rail button[aria-label="Excerpt to board"]').click()
  await page.waitForFunction(
    (sid) => document.querySelector(`.sentence[data-sid="${CSS.escape(sid)}"]`)?.hasAttribute('data-excerpt'),
    art2Sid,
    { timeout: 10_000 },
  )
  await pause(page, 700)

  // Open PanelRight Board dock
  await page.locator('button[aria-label="Board dock"]').click()
  const dockedMap = page.locator('.map[data-docked]')
  await dockedMap.waitFor({ state: 'visible', timeout: 10_000 })
  await page.waitForFunction(
    () => document.querySelectorAll('.map[data-docked] .map-node').length >= 2,
    null,
    { timeout: 10_000 },
  )
  await pause(page, 850)

  const dockNodeTitles = await dockedMap
    .locator('.map-node .node-title')
    .evaluateAll((els) => els.map((e) => (e.textContent || '').trim()))
  assert(
    dockNodeTitles.includes(art1.articleTitle) && dockNodeTitles.includes(art2.articleTitle),
    `Expected docked board nodes from both articles, got ${JSON.stringify(dockNodeTitles)}`,
  )

  await auditZeroCopyDom(page, 'desktop-06-reader-split-map', report)
  const shot03 = path.join(ARTIFACTS_DIR, '03-reader-split-map.png')
  await page.screenshot({ path: shot03 })
  report.screenshots.push({
    file: '03-reader-split-map.png',
    path: shot03,
    desc: '右侧分屏 MarginNote 脑图坞单列无裁切展示跨两篇文章摘录节点',
  })

  // Strict Regression #5 (P0-3): Cross-board excerpt isolation
  const boardAInfo = await page.evaluate(async () => {
    const res = await fetch('/api/boards')
    const data = await res.json()
    return { boardAId: data.currentId, countBefore: data.boards.find((b) => b.id === data.currentId)?.nodeCount || 0 }
  })
  assert(boardAInfo.countBefore === 2, `Expected Board A to have 2 nodes, got ${boardAInfo.countBefore}`)

  // Create & switch to Board B via BoardBar menu
  await dockedMap.locator('button[aria-label="Boards"]').click()
  await dockedMap.locator('button[aria-label="New board"]').waitFor({ state: 'visible' })
  await pause(page, 400)
  await dockedMap.locator('button[aria-label="New board"]').click()
  await page.waitForFunction(
    () => document.querySelectorAll('.map[data-docked] .map-node').length === 0,
    null,
    { timeout: 10_000 },
  )
  await pause(page, 550)

  // In Board B, art2Sid should NOT be marked excerpted yet; excerpt art2Sid into Board B!
  const excerptedInEmptyBoardB = await page.evaluate(
    (sid) => document.querySelector(`.sentence[data-sid="${CSS.escape(sid)}"]`)?.hasAttribute('data-excerpt') || false,
    art2Sid,
  )
  assert(!excerptedInEmptyBoardB, 'Regression #5 failed: sentence remained highlighted after switching to empty Board B')

  await page.mouse.move(12, 12)
  await pause(page, 150)
  const art2PtB = await page.evaluate((sid) => {
    const el = document.querySelector(`.sentence[data-sid="${CSS.escape(sid)}"]`)
    const r = el?.getClientRects()[0]
    if (!r) return null
    return {
      x: Math.round(r.left + Math.min(20, r.width * 0.4)),
      railX: Math.max(8, Math.round(r.left - 22)),
      y: Math.round(r.top + r.height * 0.5),
    }
  }, art2Sid)
  assert(art2PtB, 'Could not relocate art2Sid sentence for Board B excerpt')
  await page.mouse.move(art2PtB.x, art2PtB.y, { steps: 4 })
  await page.locator('.sent-rail button[aria-label="Excerpt to board"]').waitFor({ state: 'visible' })
  await page.mouse.move(art2PtB.railX, art2PtB.y, { steps: 3 })
  await page.locator('.sent-rail button[aria-label="Excerpt to board"]').click()
  await page.waitForFunction(
    () => document.querySelectorAll('.map[data-docked] .map-node').length === 1,
    null,
    { timeout: 10_000 },
  )
  await pause(page, 600)

  // Verify Board A STILL has its 2 original nodes (not deleted!) and switch back to Board A
  const isolationCheck = await page.evaluate(async (boardAId) => {
    const [viewA, list] = await Promise.all([
      fetch(`/api/boards/${boardAId}`).then((r) => r.json()),
      fetch('/api/boards').then((r) => r.json()),
    ])
    return {
      boardANodesCount: viewA.nodes?.length || 0,
      boardBId: list.currentId,
      totalBoards: list.boards?.length || 0,
    }
  }, boardAInfo.boardAId)
  assert(
    isolationCheck.boardANodesCount === 2 && isolationCheck.boardBId !== boardAInfo.boardAId,
    `Regression #5 failed: Board A lost nodes when excerpting same sentence to Board B (${JSON.stringify(isolationCheck)})`,
  )

  // Switch back to Board A via BoardBar menu for Step 7 full-screen cross-article mindmap
  await dockedMap.locator('button[aria-label="Boards"]').click()
  await dockedMap.locator('[role="menuitemradio"]').first().waitFor({ state: 'visible' })
  const menuItems = dockedMap.locator('[role="menuitemradio"]')
  const menuCount = await menuItems.count()
  for (let i = 0; i < menuCount; i += 1) {
    const item = menuItems.nth(i)
    if ((await item.getAttribute('aria-checked')) !== 'true') {
      await item.click()
      break
    }
  }
  await page.waitForFunction(
    () => document.querySelectorAll('.map[data-docked] .map-node').length === 2,
    null,
    { timeout: 10_000 },
  )
  await pause(page, 600)

  report.steps.desktop_6_cross_article_and_board_isolation = {
    passed: true,
    article1: { feed: art1.feedTitle, title: art1.articleTitle, sid: art1Sid },
    article2: { feed: art2.feedTitle, title: art2.articleTitle, sid: art2Sid },
    dockNodeTitles,
    crossBoardIsolation: isolationCheck,
  }

  // ── 7. 全屏 MarginNote 脑图：拖拽出收件区 → 圆环跨篇连线 → ListTree 整理 → Layers+ 节点转卡 (04) → ArrowUpRight 回跳脉冲 ──
  console.log('  7/9 Full-screen MarginNote mindmap: drag, cross-wire, layout, node->card (04) & jump back...')
  await page.locator('.topbar-mid [role="tab"][aria-label="Board"]').click()
  const fullMap = page.locator('.map:not([data-docked])')
  await fullMap.waitFor({ state: 'visible', timeout: 10_000 })
  await pause(page, 800)

  const initialInboxCount = await fullMap.locator('.map-node[data-inbox]').count()
  assert(initialInboxCount === 2, `Expected 2 inbox nodes in Board A, got ${initialInboxCount}`)

  const inboxNodeA = fullMap.locator('.map-node[data-inbox]').first()
  const boxA = await inboxNodeA.boundingBox()
  assert(boxA, 'Missing boundingBox for first inbox node')
  await page.mouse.move(boxA.x + boxA.width * 0.5, boxA.y + boxA.height * 0.5)
  await page.mouse.down()
  await page.mouse.move(boxA.x + boxA.width * 0.5 + 240, boxA.y + boxA.height * 0.5 + 40, { steps: 16 })
  await page.mouse.up()
  await pause(page, 700)

  const inboxNodeB = fullMap.locator('.map-node[data-inbox]').first()
  const boxB = await inboxNodeB.boundingBox()
  assert(boxB, 'Missing boundingBox for second inbox node')
  await page.mouse.move(boxB.x + boxB.width * 0.5, boxB.y + boxB.height * 0.5)
  await page.mouse.down()
  await page.mouse.move(boxB.x + boxB.width * 0.5 + 620, boxB.y + boxB.height * 0.5 + 160, { steps: 18 })
  await page.mouse.up()
  await pause(page, 700)

  assert((await fullMap.locator('.map-node[data-inbox]').count()) === 0, 'Nodes should exit Inbox')

  // Drag right-edge ring handle (now 44×44px!) from Node 0 -> Node 1
  const ring0 = fullMap.locator('.map-node').nth(0).locator('.node-ring')
  const targetNode1 = fullMap.locator('.map-node').nth(1)
  const ringBox = await ring0.boundingBox()
  const targetBox = await targetNode1.boundingBox()
  assert(ringBox && targetBox, 'Missing boxes for wire connection')
  assert(
    Math.round(ringBox.width) >= 44 && Math.round(ringBox.height) >= 44,
    `Expected >=44x44 .node-ring touch target, got ${ringBox.width}x${ringBox.height}`,
  )

  await page.mouse.move(ringBox.x + ringBox.width * 0.5, ringBox.y + ringBox.height * 0.5)
  await page.mouse.down()
  await page.mouse.move(targetBox.x + targetBox.width * 0.45, targetBox.y + targetBox.height * 0.5, {
    steps: 20,
  })
  await pause(page, 280)
  await page.mouse.up()

  await page.waitForFunction(
    () => document.querySelectorAll('svg.map-edges path.map-edge').length >= 1,
    null,
    { timeout: 10_000 },
  )
  await pause(page, 750)

  const edgeStats = await page.evaluate(() => ({
    edgeCount: document.querySelectorAll('svg.map-edges path.map-edge').length,
    gradientCount: document.querySelectorAll('svg.map-edges linearGradient').length,
  }))
  assert(edgeStats.edgeCount === 1, `Expected 1 SVG edge, got ${edgeStats.edgeCount}`)

  // Click ListTree Auto layout
  await fullMap.locator('button[aria-label="Auto layout"]').click()
  await pause(page, 800)

  // Select Article 2 node and convert to SRS card via NodeTools Layers+
  const art2Node = fullMap.locator('.map-node').filter({ hasText: art2.articleTitle.slice(0, 20) }).first()
  const art2NodeBox = await art2Node.boundingBox()
  assert(art2NodeBox, 'Missing Article 2 mindmap node')
  await page.mouse.click(art2NodeBox.x + art2NodeBox.width * 0.5, art2NodeBox.y + art2NodeBox.height * 0.5)

  const nodeTools = fullMap.locator('[role="toolbar"][aria-label="Node actions"]')
  await nodeTools.waitFor({ state: 'visible', timeout: 5_000 })
  await pause(page, 550)

  // Verify >=44x44 touch targets on NodeTools buttons too!
  await auditTouchTargets(page, 'desktop-mindmap-node-tools', [
    '[role="toolbar"][aria-label="Node actions"] button',
  ])

  const dueBeforeNodeCard = await getReviewBadgeCount(page, false)
  await nodeTools.locator('button[aria-label="Sentence card"]').click()
  await page.waitForFunction(
    (expected) => {
      const b = document.querySelector('.topbar-mid [role="tab"][aria-label="Review"] .badge')
      return Number.parseInt(b?.textContent || '0', 10) === expected
    },
    dueBeforeNodeCard + 1,
    { timeout: 10_000 },
  )
  await pause(page, 800)
  assert((await art2Node.locator('.node-card-flag').count()) === 1, 'Expected .node-card-flag on converted node')

  await auditZeroCopyDom(page, 'desktop-07-mindmap-cross', report)
  const shot04 = path.join(ARTIFACTS_DIR, '04-mindmap-cross.png')
  await page.screenshot({ path: shot04 })
  report.screenshots.push({
    file: '04-mindmap-cross.png',
    path: shot04,
    desc: '全屏 MarginNote 跨源渐变连线、自动树状布局与节点一键转卡',
  })

  // Select Article 1 node and click ArrowUpRight ("Open source") to jump back to mid-article sentence with pulse!
  const art1Node = fullMap.locator('.map-node').filter({ hasText: art1.articleTitle.slice(0, 20) }).first()
  const art1NodeBox = await art1Node.boundingBox()
  assert(art1NodeBox, 'Missing Article 1 mindmap node')
  await page.mouse.click(art1NodeBox.x + art1NodeBox.width * 0.5, art1NodeBox.y + art1NodeBox.height * 0.5)
  await nodeTools.waitFor({ state: 'visible', timeout: 5_000 })
  await pause(page, 480)

  await nodeTools.locator('button[aria-label="Open source"]').click()
  await page.locator('.shell[data-mode="read"]').waitFor({ state: 'visible', timeout: 10_000 })
  await page
    .locator('.reader .art-title')
    .filter({ hasText: art1.articleTitle.slice(0, 18) })
    .waitFor({ state: 'visible', timeout: 15_000 })

  const pulsedHandle = await page.waitForFunction(
    () => document.querySelector('.sentence[data-pulse]')?.getAttribute('data-sid') || null,
    null,
    { timeout: 10_000 },
  )
  const pulsedSidVal = await pulsedHandle.jsonValue()
  assert(pulsedSidVal === art1Sid, `Expected pulse on "${art1Sid}", got "${pulsedSidVal}"`)
  await pause(page, 900)

  report.steps.desktop_7_mindmap_full = {
    passed: true,
    edgesCreated: edgeStats.edgeCount,
    crossSourceGradients: edgeStats.gradientCount,
    reviewBadgeAfterNodeCard: dueBeforeNodeCard + 1,
    jumpedBackToArticle: art1.articleTitle,
    pulsedSentenceSid: pulsedSidVal,
  }

  // ── 8 & P0-2. Anki 句子复习模式 + 正面防误评保护 + Space 翻面 (05-review-card.png) + 按 3 评分 ──
  console.log('  8/9 Anki SRS Review mode & unflipped front drag protection (P0-2)...')
  let reviewApiCalls = 0
  const onReviewReq = (req) => {
    if (req.method() === 'POST' && /\/api\/cards\/[^/]+\/review\b/.test(req.url())) {
      reviewApiCalls += 1
    }
  }
  page.on('request', onReviewReq)

  await page.locator('.topbar-mid [role="tab"][aria-label="Review"]').click()
  const reviewCard = page.locator('.review-card')
  await reviewCard.waitFor({ state: 'visible', timeout: 10_000 })
  await pause(page, 750)

  const dueAtReviewStart = await getReviewBadgeCount(page, false)
  assert(dueAtReviewStart >= 2, `Expected >=2 due cards, got ${dueAtReviewStart}`)

  const frontInfo = await reviewCard.evaluate((el) => ({
    frontText: (el.querySelector('.review-front')?.textContent || '').trim(),
    highlightedWord: (el.querySelector('.review-front mark.review-mark')?.textContent || '').trim(),
    flipped: el.hasAttribute('data-flipped'),
  }))
  assert(frontInfo.frontText.length > 15 && frontInfo.highlightedWord.length > 0 && !frontInfo.flipped, 'Invalid card front')

  // Strict Regression #4 (P0-2): Upward drag, horizontal drag & key '3' on UNFLIPPED front MUST NOT trigger /review API!
  const cardBox = await reviewCard.boundingBox()
  assert(cardBox, 'Missing review card bounding box')
  const cx = cardBox.x + cardBox.width * 0.5
  const cy = cardBox.y + cardBox.height * 0.55

  // Attempt upward drag on unflipped card
  await page.mouse.move(cx, cy)
  await page.mouse.down()
  await page.mouse.move(cx, cy - 130, { steps: 10 })
  await page.mouse.up()
  await pause(page, 350)

  // Attempt horizontal right drag on unflipped card
  await page.mouse.move(cx, cy)
  await page.mouse.down()
  await page.mouse.move(cx + 140, cy, { steps: 10 })
  await page.mouse.up()
  await pause(page, 350)

  // Attempt grade shortcut '3' while unflipped
  await page.keyboard.press('3')
  await pause(page, 300)

  assert(
    reviewApiCalls === 0 && !(await reviewCard.evaluate((el) => el.hasAttribute('data-flipped'))),
    `Regression #4 (P0-2) failed: unflipped front drag/key triggered reviewApiCalls=${reviewApiCalls}`,
  )
  await auditZeroCopyDom(page, 'desktop-08-review-front', report)

  // Now press Space to expand card back
  await page.keyboard.press('Space')
  await page.locator('.review-card[data-flipped]').waitFor({ state: 'visible', timeout: 5_000 })
  await page.locator('.review-rates:not([hidden])').waitFor({ state: 'visible', timeout: 5_000 })
  await pause(page, 850)

  const backInfo = await reviewCard.evaluate((el) => ({
    trans: (el.querySelector('.review-trans')?.textContent || '').trim(),
    targetsCount: el.querySelectorAll('.review-targets .review-target').length,
    firstTarget: (el.querySelector('.review-targets .review-target')?.textContent || '').trim(),
  }))
  assert(/[\u4e00-\u9fff]/.test(backInfo.trans) && backInfo.targetsCount >= 1, 'Invalid card back')

  await auditZeroCopyDom(page, 'desktop-08-review-flipped', report)
  const shot05 = path.join(ARTIFACTS_DIR, '05-review-card.png')
  await page.screenshot({ path: shot05 })
  report.screenshots.push({
    file: '05-review-card.png',
    path: shot05,
    desc: 'Anki 纸质索引句子卡展开背面（自适应高度、智能体专业释义与四色间隔点）',
  })

  // Press '3' (Good) after flipping -> must trigger /review API & advance queue
  await page.keyboard.press('3')
  await page.waitForFunction(
    (expected) => {
      const b = document.querySelector('.topbar-mid [role="tab"][aria-label="Review"] .badge')
      return (b ? Number.parseInt(b.textContent || '0', 10) : 0) === expected
    },
    dueAtReviewStart - 1,
    { timeout: 10_000 },
  )
  await pause(page, 850)
  page.off('request', onReviewReq)
  assert(reviewApiCalls === 1, `Expected 1 /review POST after flipped grade, got ${reviewApiCalls}`)

  report.steps.desktop_8_srs_review = {
    passed: true,
    unflippedBlockedReviewCalls: 0,
    flippedGradeReviewCalls: reviewApiCalls,
    frontSentence: frontInfo.frontText.slice(0, 100),
    highlightedTarget: frontInfo.highlightedWord,
    backTranslation: backInfo.trans.slice(0, 80),
    firstTargetAnalysis: backInfo.firstTarget,
    dueBeforeGrade: dueAtReviewStart,
    dueAfterGrade: dueAtReviewStart - 1,
  }

  // ── 9. 全画面 DOM & 零报错终检 ──
  console.log('  9/9 Verifying zero console/page/API errors...')
  await page.locator('.topbar-mid [role="tab"][aria-label="Read"]').click()
  await pause(page, 450)
  const biBtn = page.locator('button[aria-label="Translate"]')
  if ((await biBtn.count()) > 0 && (await biBtn.getAttribute('aria-pressed')) === 'true') {
    await biBtn.click()
    await pause(page, 350)
  }

  assert(watcher.consoleErrors.length === 0, `Desktop console.error: ${JSON.stringify(watcher.consoleErrors)}`)
  assert(watcher.pageErrors.length === 0, `Desktop pageerror: ${JSON.stringify(watcher.pageErrors)}`)
  assert(watcher.api5xx.length === 0, `Desktop 5xx API: ${JSON.stringify(watcher.api5xx)}`)

  report.steps.desktop_9_dom_and_console_audit = {
    passed: true,
    consoleErrors: 0,
    pageErrors: 0,
    api5xx: 0,
    auditedScreensCount: report.domAudits.length,
  }

  await context.close()
  return video.path()
}

async function runIpadSuite(browser, report) {
  console.log('▶ [iPad 1024×768] Recording Split View Reader + Zero-Clipping MarginNote Dock (P1-2)...')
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
  const video = page.video()
  const watcher = attachWatchers(page, 'ipad-1024x768')
  report.watchers.push(watcher)

  await page.goto(BASE_URL, { waitUntil: 'domcontentloaded' })
  await page.locator('.reader .art-title').waitFor({ state: 'visible', timeout: 25_000 })
  await pause(page, 750)

  // Scroll reader to top for clean iPad Split View presentation
  await page.evaluate(() => {
    const scroller = document.querySelector('.reader-scroll')
    if (scroller) scroller.scrollTop = 0
  })

  const dockBtn = page.locator('button[aria-label="Board dock"]')
  if ((await dockBtn.getAttribute('aria-pressed')) !== 'true') {
    await dockBtn.click()
  }
  const dockedMap = page.locator('.map[data-docked]')
  await dockedMap.waitFor({ state: 'visible', timeout: 10_000 })
  await page.waitForFunction(
    () => document.querySelectorAll('.map[data-docked] .map-node').length >= 2,
    null,
    { timeout: 10_000 },
  )
  await pause(page, 800)

  const transBtn = page.locator('button[aria-label="Translate"]')
  if ((await transBtn.getAttribute('aria-pressed')) !== 'true') {
    await transBtn.click()
    await page.waitForFunction(
      () => document.querySelectorAll('.para-trans').length >= 1,
      null,
      { timeout: 25_000 },
    )
  }
  await pause(page, 850)

  // Strict Regression #6 (P1-2): All docked mindmap nodes must have right <= canvas.right & left >= canvas.left (0 clipping!)
  const ipadAudit = await page.evaluate(() => {
    const r = document.querySelector('.reader')?.getBoundingClientRect()
    const canvas = document.querySelector('.map[data-docked] .map-canvas')?.getBoundingClientRect()
    const nodes = [...document.querySelectorAll('.map[data-docked] .map-node')].map((el) => {
      const box = el.getBoundingClientRect()
      return {
        title: (el.querySelector('.node-title')?.textContent || '').trim().slice(0, 30),
        left: Number(box.left.toFixed(1)),
        right: Number(box.right.toFixed(1)),
        width: Number(box.width.toFixed(1)),
      }
    })
    const clipped = canvas
      ? nodes.filter((n) => n.right > canvas.right + 0.5 || n.left < canvas.left - 0.5)
      : nodes
    return {
      reader: r ? { left: Math.round(r.left), width: Math.round(r.width) } : null,
      canvas: canvas
        ? {
            left: Number(canvas.left.toFixed(1)),
            right: Number(canvas.right.toFixed(1)),
            width: Number(canvas.width.toFixed(1)),
          }
        : null,
      nodes,
      clippedCount: clipped.length,
      clipped,
    }
  })
  assert(
    ipadAudit.canvas && ipadAudit.nodes.length >= 2 && ipadAudit.clippedCount === 0,
    `Regression #6 (P1-2) failed: iPad docked mindmap clipped nodes: ${JSON.stringify(ipadAudit)}`,
  )

  const touchAudit = await auditTouchTargets(page, 'ipad-1024x768', [
    '.topbar-left > button',
    '.scope-bar > button',
    '.topbar-mid .mode-tab',
    '.topbar-right > button',
    '.map-actions > button',
  ])
  await auditZeroCopyDom(page, 'ipad-06-split-view', report)

  const shot06 = path.join(ARTIFACTS_DIR, '06-ipad-split.png')
  await page.screenshot({ path: shot06 })
  report.screenshots.push({
    file: '06-ipad-split.png',
    path: shot06,
    desc: 'iPad (1024×768) Split View 双语阅读与单列自适应零裁切 MarginNote 脑图坞',
  })

  if ((await transBtn.getAttribute('aria-pressed')) === 'true') {
    await transBtn.click()
    await pause(page, 350)
  }
  await dockBtn.click()
  await pause(page, 450)

  assert(watcher.consoleErrors.length === 0, `iPad console.error: ${JSON.stringify(watcher.consoleErrors)}`)
  assert(watcher.pageErrors.length === 0, `iPad pageerror: ${JSON.stringify(watcher.pageErrors)}`)

  report.steps.ipad_split_view = {
    passed: true,
    dockZeroClippingAudit: ipadAudit,
    touchTargets: touchAudit,
  }

  await context.close()
  return video.path()
}

async function runMobileSuite(browser, report) {
  console.log('▶ [Mobile 390×844] Recording single-hand Reader + Anti-occlusion Sheet & Drag-close (P1-3)...')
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
  const video = page.video()
  const watcher = attachWatchers(page, 'mobile-390x844')
  report.watchers.push(watcher)

  await page.goto(BASE_URL, { waitUntil: 'domcontentloaded' })
  await page.locator('.float-nav .mode-tabs').waitFor({ state: 'visible', timeout: 25_000 })
  await page.locator('.article-list .entry').first().waitFor({ state: 'visible', timeout: 25_000 })
  await pause(page, 800)

  const mobileLibTouch = await auditTouchTargets(page, 'mobile-library-390x844', [
    '.topbar-left button',
    '.topbar-right button',
    '.float-nav .mode-tab',
    '.stamps-row .stamp-btn',
  ])

  // Open an English article on mobile & reset scrollTop = 0 so lower-half words sit in [500, 770]
  const mobArt = await openEnglishArticleFromFeed(page, /Addy Osmani|Thariq|Anthropic/i)
  await page.evaluate(() => {
    const scroller = document.querySelector('.reader-scroll')
    if (scroller) scroller.scrollTop = 0
  })
  await pause(page, 700)

  const floatCapsuleBox = await page.locator('.float-nav .mode-tabs').boundingBox()
  assert(
    floatCapsuleBox && floatCapsuleBox.y > 740 && floatCapsuleBox.height >= 44,
    `Expected floating bottom capsule in thumb zone, got ${JSON.stringify(floatCapsuleBox)}`,
  )

  // Strict Regression #7 (P1-3): Tap a word in the LOWER HALF of screen (y in [500, 770])
  const lowerWord = await pickVisibleLookupWord(page, 500, 770)
  await page.locator('.prose-para .sentence .word[data-word]').nth(lowerWord.idx).tap()

  const sheet = page.locator('[role="dialog"][aria-label="Word lookup"]')
  await sheet.waitFor({ state: 'visible', timeout: 10_000 })
  await page.waitForFunction(
    () => {
      const dlg = document.querySelector('[role="dialog"][aria-label="Word lookup"]')
      if (!dlg || dlg.querySelector('.look-skel')) return false
      return ((dlg.querySelector('.look-def')?.textContent || '').trim().length > 0)
    },
    null,
    { timeout: 25_000 },
  )
  await pause(page, 850) // allow rAF dodge scroll to settle

  const dodgeAudit = await page.evaluate(() => {
    const activeWord = document.querySelector('.word[data-active]')?.getBoundingClientRect()
    const sheetEl = document.querySelector('[role="dialog"][aria-label="Word lookup"]')?.getBoundingClientRect()
    const floatNav = document.querySelector('.float-nav')
    const floatHidden =
      !floatNav ||
      window.getComputedStyle(floatNav).display === 'none' ||
      window.getComputedStyle(floatNav).visibility === 'hidden' ||
      Number(window.getComputedStyle(floatNav).opacity) === 0
    return {
      wordBottom: activeWord ? Number(activeWord.bottom.toFixed(1)) : null,
      sheetTop: sheetEl ? Number(sheetEl.top.toFixed(1)) : null,
      clearancePx:
        activeWord && sheetEl ? Number((sheetEl.top - activeWord.bottom).toFixed(1)) : null,
      floatCapsuleHidden: floatHidden,
    }
  })
  assert(
    dodgeAudit.clearancePx !== null && dodgeAudit.clearancePx >= 16,
    `Regression #7 (P1-3) failed: active word not >=16px above sheet top: ${JSON.stringify(dodgeAudit)}`,
  )
  assert(
    dodgeAudit.floatCapsuleHidden === true,
    `Regression #7 (P1-3) failed: floating bottom capsule not hidden while lookup sheet open`,
  )

  const mobileReaderTouch = await auditTouchTargets(page, 'mobile-reader-sheet-390x844', [
    '.topbar-left button',
    '.topbar-right button',
    '.look-actions button',
  ])
  await auditZeroCopyDom(page, 'mobile-07-reader-bottom-lookup', report)

  const shot07 = path.join(ARTIFACTS_DIR, '07-mobile-reader.png')
  await page.screenshot({ path: shot07 })
  report.screenshots.push({
    file: '07-mobile-reader.png',
    path: shot07,
    desc: 'iPhone (390×844) 下半屏点词自动上滚防遮挡、隐藏悬浮胶囊与 1-Tap 底部查词浮层',
  })

  // Drag .sheet-grab downward (>= 48px) to close the mobile lookup sheet!
  const grab = sheet.locator('.sheet-grab')
  const grabBox = await grab.boundingBox()
  assert(grabBox, 'Missing .sheet-grab handle on mobile lookup sheet')
  const gx = grabBox.x + grabBox.width * 0.5
  const gy = grabBox.y + grabBox.height * 0.5
  await page.mouse.move(gx, gy)
  await page.mouse.down()
  await page.mouse.move(gx, gy + 92, { steps: 10 })
  await pause(page, 120)
  const sheetTransformDuringDrag = await sheet.evaluate((el) => el.style.transform)
  await page.mouse.up()
  await sheet.waitFor({ state: 'hidden', timeout: 5_000 })
  await page.locator('.float-nav .mode-tabs').waitFor({ state: 'visible', timeout: 5_000 })
  await pause(page, 650)

  // Tap Review mode in floating bottom capsule -> flip & grade
  await page.locator('.float-nav [role="tab"][aria-label="Review"]').tap()
  const mobCard = page.locator('.review-card')
  await mobCard.waitFor({ state: 'visible', timeout: 10_000 })
  await pause(page, 750)

  await mobCard.tap()
  await page.locator('.review-card[data-flipped]').waitFor({ state: 'visible', timeout: 5_000 })
  await pause(page, 750)

  const mobileReviewTouch = await auditTouchTargets(page, 'mobile-review-390x844', [
    '.review-rates .review-rate',
    '.float-nav .mode-tab',
  ])
  await auditZeroCopyDom(page, 'mobile-08-review-card', report)

  await page.locator('.review-rate[data-grade="good"]').tap()
  await pause(page, 850)

  assert(watcher.consoleErrors.length === 0, `Mobile console.error: ${JSON.stringify(watcher.consoleErrors)}`)
  assert(watcher.pageErrors.length === 0, `Mobile pageerror: ${JSON.stringify(watcher.pageErrors)}`)

  report.steps.mobile_responsive_flow = {
    passed: true,
    openedArticle: mobArt.articleTitle,
    tappedLowerHalfWord: lowerWord,
    dodgeAudit,
    dragDismissTransform: sheetTransformDuringDrag,
    touchTargets: {
      library: mobileLibTouch,
      readerSheet: mobileReaderTouch,
      review: mobileReviewTouch,
    },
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
    startedAt,
    finishedAt: '',
    baseUrl: BASE_URL,
    freshRssUrl: FRESHRSS_URL,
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

    const desktopWebm = await runDesktopSuite(browser, report)
    const ipadWebm = await runIpadSuite(browser, report)
    const mobileWebm = await runMobileSuite(browser, report)

    await browser.close()
    browser = null

    console.log('▶ Transcoding WebM recordings to H.264 MP4 via ffmpeg...')
    const desktopMp4 = path.join(ARTIFACTS_DIR, 'e2e-desktop-full.mp4')
    const mobileIpadMp4 = path.join(ARTIFACTS_DIR, 'e2e-mobile-ipad.mp4')

    transcodeDesktopMp4(desktopWebm, desktopMp4)
    transcodeCombinedResponsiveMp4(ipadWebm, mobileWebm, mobileIpadMp4)

    report.videos = {
      desktopFull: probeVideo(desktopMp4),
      mobileIpad: probeVideo(mobileIpadMp4),
    }

    fs.rmSync(RAW_VIDEO_DIR, { recursive: true, force: true })

    report.allPassed = true
    report.finishedAt = new Date().toISOString()
    const reportPath = path.join(ARTIFACTS_DIR, 'e2e-report.json')
    fs.writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8')

    console.log('\n✅ ALL STRICT E2E & P0/P1 REGRESSION FLOWS PASSED!')
    console.log(`   Report:  ${reportPath}`)
    console.log(`   Desktop: ${desktopMp4} (${report.videos.desktopFull.durationSec}s)`)
    console.log(`   Mobile:  ${mobileIpadMp4} (${report.videos.mobileIpad.durationSec}s)`)
  } catch (err) {
    report.allPassed = false
    report.finishedAt = new Date().toISOString()
    report.error = err?.stack || err?.message || String(err)
    report.serverLogsTail = serverLogs.join('').slice(-4000)
    fs.mkdirSync(ARTIFACTS_DIR, { recursive: true })
    fs.writeFileSync(
      path.join(ARTIFACTS_DIR, 'e2e-report.json'),
      `${JSON.stringify(report, null, 2)}\n`,
      'utf8',
    )
    console.error('\n❌ E2E FAILED:', err)
    process.exitCode = 1
  } finally {
    if (browser) {
      await browser.close().catch(() => null)
    }
    serverProc.kill('SIGTERM')
  }
}

await main()
