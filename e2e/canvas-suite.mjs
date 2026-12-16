#!/usr/bin/env node
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { spawn } from 'node:child_process'

const require = createRequire(path.join(process.cwd(), 'package.json'))
const { chromium } = require('@playwright/test')

const PORT = 8794
const DB = `/tmp/easy-rss-canvas-suite-${Date.now()}.db`
const BASE = `http://127.0.0.1:${PORT}`
const SHOT_DIR = process.env.CANVAS_SHOT_DIR || ''

const srv = spawn('node', ['apps/server/dist/index.js'], {
  cwd: process.cwd(),
  env: { ...process.env, PORT: String(PORT), DB_PATH: DB, WEB_DIST: path.join(process.cwd(), 'apps/web/dist') },
  stdio: 'ignore',
})

function assert(cond, msg) {
  if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`)
}

async function waitHealth() {
  for (let i = 0; i < 40; i += 1) {
    try { if ((await fetch(`${BASE}/api/health`)).ok) return } catch {}
    await new Promise((r) => setTimeout(r, 200))
  }
  throw new Error('Server failed to start')
}

async function seed() {
  const { default: Database } = await import(path.join(process.cwd(), 'apps/server/node_modules/better-sqlite3/lib/index.js'))
  const db = new Database(DB)
  const now = Date.now()
  db.prepare(`INSERT OR REPLACE INTO feeds (id, title, url, site_url, icon_url, category, unread, sort) VALUES ('f1', 'Test Feed', 'https://a.com/rss', 'https://a.com', '', 'AI', 1, 0)`).run()
  db.prepare(`
    INSERT OR REPLACE INTO articles (
      id, remote_id, feed_id, feed_title, title, url, author, html, summary, words, pub_at, read, starred, clean_on, dirty, synced_at
    ) VALUES ('art-1', 'r1', 'f1', 'Test Feed', 'Canvas Test Article', 'https://a.com/1', 'Author', '<p>Canvas functional regression test body.</p>', 'Test', 10, ?, 0, 0, 1, 0, ?)
  `).run(now, now)
  db.prepare(`INSERT OR REPLACE INTO boards (id, name, color, created_at, updated_at) VALUES ('b1', 'Canvas Suite', 'blue', ?, ?)`).run(now, now)
  db.prepare(`INSERT OR REPLACE INTO board_articles (board_id, article_id, added_at) VALUES ('b1', 'art-1', ?)`).run(now)
  db.close()
}

async function nonZeroPixels(page, sel) {
  return page.evaluate((selector) => {
    const el = document.querySelector(selector)
    if (!el) return 0
    const d = el.getContext('2d').getImageData(0, 0, el.width, el.height).data
    let nz = 0
    for (let i = 3; i < d.length; i += 4) if (d[i] > 0) nz += 1
    return nz
  }, sel)
}

async function topNodeAt(page, x, y) {
  return page.evaluate(([px, py]) => {
    const el = document.elementFromPoint(px, py)
    return el?.closest?.('[data-node-id]')?.getAttribute('data-node-id') ?? null
  }, [x, y])
}

async function runSuite() {
  await waitHealth()
  await seed()
  if (SHOT_DIR) fs.mkdirSync(SHOT_DIR, { recursive: true })

  let browser
  try {
    browser = await chromium.launch()
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))

  // Simulate non-SecureContext plain HTTP (getCoalescedEvents undefined)
  await page.addInitScript(() => { delete PointerEvent.prototype.getCoalescedEvents })

  const passed = []
  const step = async (name, fn) => {
    await fn()
    passed.push(name)
    console.log(`  ✓ ${name}`)
  }

  await page.goto(`${BASE}/studio/b1?article=art-1&theme=slate`, { waitUntil: 'networkidle' })
  await page.waitForSelector('.article-col')

  await step('T1: Immersive 1-click sidebar open/close', async () => {
    if ((await page.locator('.board-canvas').count()) > 0) {
      await page.locator('button[aria-label="Mind map"]').click()
      await page.waitForTimeout(150)
    }
    await page.keyboard.press('f')
    await page.waitForTimeout(200)
    const btn = page.locator('.focus-controls button[aria-label="Mind map"]')
    assert((await btn.count()) === 1, 'Missing immersive sidebar toggle button')
    await btn.click()
    await page.waitForSelector('.board-canvas')
    await page.waitForTimeout(250)
  })

  await step('T2: Immersive canvas dock always visible at top-center', async () => {
    const op = await page.locator('.canvas-dock-wrap').evaluate((el) => Number(getComputedStyle(el).opacity))
    assert(op >= 0.5, `Expected visible dock in immersive mode, got opacity=${op}`)
  })

  await step('T3: Live mid-drag shape preview visible in immersive mode', async () => {
    await page.locator('button[aria-label="Draw rectangle"]').click()
    await page.waitForSelector('.dock-sub button[aria-label="Sharp corners"]')
    await page.mouse.move(860, 260)
    await page.mouse.down()
    await page.mouse.move(1060, 380, { steps: 10 })
    await page.waitForTimeout(60)
    const px = await nonZeroPixels(page, '.board-fx-canvas')
    assert(px > 200, `Expected visible shape preview pixels, got ${px}`)
    await page.mouse.up()
    await page.waitForTimeout(300)
    assert((await page.locator('.board-node').count()) === 1, 'Expected 1st drawn box')
  })

  await step('T4: Drag newly drawn selected node IMMEDIATELY (even while tool locked)', async () => {
    const node = page.locator('.board-node').first()
    const b0 = await node.boundingBox()
    await page.mouse.move(b0.x + b0.width / 2, b0.y + b0.height / 2)
    await page.mouse.down()
    await page.mouse.move(b0.x + b0.width / 2 + 50, b0.y + b0.height / 2 + 30, { steps: 8 })
    await page.mouse.up()
    await page.waitForTimeout(250)
    const b1 = await node.boundingBox()
    assert(Math.abs((b1.x - b0.x) - 50) < 10 && Math.abs((b1.y - b0.y) - 30) < 10, `Node did not move! dx=${b1.x - b0.x}, dy=${b1.y - b0.y}`)
  })

  await step('T5: Continuous tool lock + NW locked start corner + sharp corners', async () => {
    const stillRect = await page.locator('button[aria-label="Draw rectangle"]').getAttribute('aria-pressed')
    assert(stillRect === 'true', 'Rectangle tool did not stay locked after 1st draw')
    await page.locator('.dock-sub button[aria-label="Sharp corners"]').click()
    await page.waitForTimeout(80)
    // Overlap 1st box intentionally so we can test T10 z-order layering right after!
    const b0 = await page.locator('.board-node').first().boundingBox()
    const sx = Math.round(b0.x + b0.width + 80)
    const sy = Math.round(b0.y + b0.height + 50)
    await page.mouse.move(sx, sy)
    await page.mouse.down()
    await page.mouse.move(b0.x + 60, b0.y + 40, { steps: 10 })
    await page.mouse.up()
    await page.waitForTimeout(300)
    const sharp = page.locator('.board-node[data-shape="rect"]')
    const sb = await sharp.boundingBox()
    assert(sb !== null, 'Expected sharp-cornered [data-shape="rect"] box')
    assert(Math.abs((sb.x + sb.width) - sx) < 3 && Math.abs((sb.y + sb.height) - sy) < 3, 'NW drag start corner drifted!')
  })

  await step('T6: Esc exits draw tool WITHOUT exiting immersive focus mode', async () => {
    await page.keyboard.press('Escape')
    await page.waitForTimeout(150)
    const rectPressed = await page.locator('button[aria-label="Draw rectangle"]').getAttribute('aria-pressed')
    const stillFocus = await page.locator('.shell[data-focus-mode]').count()
    assert(rectPressed === 'false', 'Esc did not exit draw tool')
    assert(stillFocus === 1, 'Esc accidentally exited immersive mode while exiting draw tool!')
  })

  await step('T7: Corner handle resize persists new dimensions', async () => {
    const sharp = page.locator('.board-node[data-shape="rect"]')
    await sharp.click()
    await page.waitForSelector('.board-node[data-shape="rect"] .node-handle.is-se')
    const b0 = await sharp.boundingBox()
    const handle = await page.locator('.board-node[data-shape="rect"] .node-handle.is-se').boundingBox()
    await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2)
    await page.mouse.down()
    await page.mouse.move(handle.x + handle.width / 2 + 40, handle.y + handle.height / 2 + 30, { steps: 8 })
    await page.mouse.up()
    await page.waitForTimeout(250)
    const b1 = await sharp.boundingBox()
    assert(b1.width > b0.width + 25 && b1.height > b0.height + 15, `Resize failed! ${b0.width}x${b0.height} -> ${b1.width}x${b1.height}`)
  })

  await step('T8: BatchBar 1-click corner toggle (sharp <-> round)', async () => {
    const sharp = page.locator('.board-node[data-shape="rect"]')
    const id = await sharp.getAttribute('data-node-id')
    await page.locator('button[aria-label="Toggle corner style"]').click()
    await page.waitForTimeout(250)
    const shape1 = await page.locator(`[data-node-id="${id}"]`).getAttribute('data-shape')
    assert(shape1 === 'card', `Expected card after toggle, got ${shape1}`)
    await page.locator('button[aria-label="Toggle corner style"]').click()
    await page.waitForTimeout(250)
    const shape2 = await page.locator(`[data-node-id="${id}"]`).getAttribute('data-shape')
    assert(shape2 === 'rect', `Expected rect after 2nd toggle, got ${shape2}`)
  })

  await step('T9: Layer z-order Send-to-Back / Bring-to-Front buttons & [ / ] shortcuts + reload persistence', async () => {
    const first = page.locator('.board-node[data-shape="card"]').first()
    const second = page.locator('.board-node[data-shape="rect"]').first()
    const idA = await first.getAttribute('data-node-id')
    const idB = await second.getAttribute('data-node-id')
    const bA = await first.boundingBox()
    const bB = await second.boundingBox()
    // Intersection point inside BOTH overlapping boxes
    const ox = (Math.max(bA.x, bB.x) + Math.min(bA.x + bA.width, bB.x + bB.width)) / 2
    const oy = (Math.max(bA.y, bB.y) + Math.min(bA.y + bA.height, bB.y + bB.height)) / 2

    // Initially Box B (drawn 2nd) is on top of Box A
    assert((await topNodeAt(page, ox, oy)) === idB, 'Expected Box B initially on top')

    // Click Send to back icon on Box B -> Box A MUST now be on top!
    await page.locator('button[aria-label="Send to back"]').click()
    await page.waitForTimeout(300)
    assert((await topNodeAt(page, ox, oy)) === idA, 'Expected Box A on top after Send to back!')

    if (SHOT_DIR) {
      await page.screenshot({ path: path.join(SHOT_DIR, 'v7-layer-and-batch.png') })
    }

    // Press ] shortcut (Bring forward) -> Box B MUST flip back on top!
    await page.keyboard.press(']')
    await page.waitForTimeout(300)
    assert((await topNodeAt(page, ox, oy)) === idB, 'Expected Box B back on top after ] shortcut!')

    // Press [ shortcut (Send backward) -> Box A on top again, then reload and confirm persistence!
    await page.keyboard.press('[')
    await page.waitForTimeout(350)
    await page.reload({ waitUntil: 'networkidle' })
    if ((await page.locator('.board-canvas').count()) === 0) {
      await page.locator('button[aria-label="Mind map"]').click()
    }
    await page.waitForSelector(`[data-node-id="${idA}"]`)
    await page.waitForTimeout(300)
    const bA2 = await page.locator(`[data-node-id="${idA}"]`).boundingBox()
    const bB2 = await page.locator(`[data-node-id="${idB}"]`).boundingBox()
    const ox2 = (Math.max(bA2.x, bB2.x) + Math.min(bA2.x + bA2.width, bB2.x + bB2.width)) / 2
    const oy2 = (Math.max(bA2.y, bB2.y) + Math.min(bA2.y + bA2.height, bB2.y + bB2.height)) / 2
    assert((await topNodeAt(page, ox2, oy2)) === idA, 'Layer order did not persist after reload!')
  })

  await step('T10: Wire relation edge creation + live edge follow during Select-mode drag', async () => {
    const nA = page.locator('.board-node[data-shape="card"]').first()
    const nB = page.locator('.board-node[data-shape="rect"]').first()
    // Move nB to the right so wire port is clearly visible
    const bB = await nB.boundingBox()
    await page.mouse.move(bB.x + bB.width - 20, bB.y + bB.height - 20)
    await page.mouse.down()
    await page.mouse.move(bB.x + bB.width + 120, bB.y + bB.height - 20, { steps: 8 })
    await page.mouse.up()
    await page.waitForTimeout(250)

    await nA.hover()
    await page.waitForTimeout(100)
    const port = await nA.locator('.board-wire-port').boundingBox()
    const bB2 = await nB.boundingBox()
    await page.mouse.move(port.x + port.width / 2, port.y + port.height / 2)
    await page.mouse.down()
    await page.mouse.move(bB2.x + bB2.width / 2, bB2.y + bB2.height / 2, { steps: 10 })
    await page.mouse.up()
    await page.waitForTimeout(300)

    // Drag nB down and assert fxCanvas paints hot edge live mid-drag!
    await page.mouse.move(bB2.x + bB2.width / 2, bB2.y + bB2.height / 2)
    await page.mouse.down()
    await page.mouse.move(bB2.x + bB2.width / 2, bB2.y + bB2.height / 2 + 80, { steps: 8 })
    await page.waitForTimeout(60)
    const fxLive = await nonZeroPixels(page, '.board-fx-canvas')
    assert(fxLive > 40, `Expected live connected edge pixels on fxCanvas during drag, got ${fxLive}`)
    await page.mouse.up()
    await page.waitForTimeout(250)
  })

  await step('T11: Keyboard Backspace & Delete delete selected node even when focus is on body', async () => {
    const countBefore = await page.locator('.board-node').count()
    assert(countBefore === 2, `Expected 2 nodes before delete, got ${countBefore}`)
    await page.locator('.board-node').first().click()
    await page.waitForTimeout(100)
    // Explicitly blur activeElement to document.body to prove keyboard delete doesn't depend on DOM focus!
    await page.evaluate(() => { document.activeElement?.blur?.() })
    await page.keyboard.press('Backspace')
    await page.waitForTimeout(300)
    assert((await page.locator('.board-node').count()) === 1, 'Backspace failed to delete selected node when focus was on body!')

    await page.locator('.board-node').first().click()
    await page.waitForTimeout(100)
    await page.evaluate(() => { document.activeElement?.blur?.() })
    await page.keyboard.press('Delete')
    await page.waitForTimeout(300)
    assert((await page.locator('.board-node').count()) === 0, 'Delete key failed to delete selected node!')
  })

  await step('T12: Desktop Pen (custom bold) + Highlighter (custom wide) work under plain HTTP', async () => {
    await page.locator('button[aria-label="Pen"]').click()
    await page.locator('.dock-sub button[aria-label="Pen width 5.6"]').click()
    await page.mouse.move(860, 420)
    await page.mouse.down()
    await page.mouse.move(1100, 460, { steps: 12 })
    await page.mouse.up()
    await page.waitForTimeout(250)

    await page.locator('button[aria-label="Highlighter"]').click()
    await page.locator('.dock-sub button[aria-label="Highlighter width 24"]').click()
    await page.mouse.move(860, 520)
    await page.mouse.down()
    await page.mouse.move(1100, 520, { steps: 12 })
    await page.mouse.up()
    await page.waitForTimeout(250)

    const px = await nonZeroPixels(page, '.board-stage-canvas')
    assert(px > 1000, `Expected ink pixels on stage canvas, got ${px}`)
  })

  await step('T13: Desktop Eraser custom size + live cursor ring + actual stroke erasure', async () => {
    await page.locator('button[aria-label="Eraser"]').click()
    await page.locator('.dock-sub button[aria-label="Eraser size 40"]').click()
    await page.mouse.move(980, 440)
    await page.waitForTimeout(100)
    const ringPx = await nonZeroPixels(page, '.board-fx-canvas')
    assert(ringPx > 50, `Expected visible eraser cursor ring, got ${ringPx}`)

    // Drag across both strokes to erase them!
    await page.mouse.move(960, 400)
    await page.mouse.down()
    await page.mouse.move(960, 560, { steps: 12 })
    await page.mouse.up()
    await page.waitForTimeout(350)
    const afterPx = await nonZeroPixels(page, '.board-stage-canvas')
    assert(afterPx === 0, `Expected all strokes erased, still had ${afterPx} px`)
  })

  await step('T14: Canvas pan & zoom controls work cleanly', async () => {
    await page.locator('button[aria-label="Select"]').click()
    const beforeLabel = await page.locator('button[aria-label="Fit tree"]').innerText()
    await page.locator('button[aria-label="Zoom in"]').click()
    await page.waitForTimeout(250)
    const afterLabel = await page.locator('button[aria-label="Fit tree"]').innerText()
    assert(beforeLabel !== afterLabel, `Zoom did not change scale (${beforeLabel})`)
  })

    assert(errors.length === 0, `Uncaught page errors: ${errors.join('; ')}`)
    console.log(`\nALL ${passed.length}/14 CANVAS FUNCTIONAL REGRESSION TESTS PASSED!`)
  } finally {
    await browser?.close()
  }
}

runSuite()
  .catch((err) => {
    console.error(err)
    process.exitCode = 1
  })
  .finally(() => {
    srv.kill('SIGTERM')
    try { fs.unlinkSync(DB) } catch {}
  })
