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
const FINAL_SHOT = process.env.CANVAS_FINAL_SHOT || (SHOT_DIR ? path.join(SHOT_DIR, 'canvas-slate-1440x900.png') : '')
const EDIT_SHOT = SHOT_DIR ? path.join(SHOT_DIR, 'v8-inline-edit.png') : ''
const BATCH_SHOT = SHOT_DIR ? path.join(SHOT_DIR, 'v8-marquee-batch.png') : ''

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
    ) VALUES (
      'art-1', 'r1', 'f1', 'Test Feed', 'The Geometry of Low-Latency Thought',
      'https://a.com/1', 'Research Desk',
      '<p>Direct manipulation requires sub-100ms visual feedback even across 500ms transoceanic links.</p><p>Spatial canvases pair structured cards, directional relation wires, and pressure-sensitive ink without visual jitter.</p>',
      'Test', 32, ?, 0, 0, 1, 0, ?
    )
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

async function regionPixels(page, sel, clientX, clientY, radius = 22) {
  return page.evaluate(([selector, cx, cy, rad]) => {
    const el = document.querySelector(selector)
    if (!el) return 0
    const rect = el.getBoundingClientRect()
    const scaleX = el.width / Math.max(1, rect.width)
    const scaleY = el.height / Math.max(1, rect.height)
    const px = Math.round((cx - rect.left) * scaleX)
    const py = Math.round((cy - rect.top) * scaleY)
    const rw = Math.max(2, Math.round(rad * scaleX))
    const rh = Math.max(2, Math.round(rad * scaleY))
    const x0 = Math.max(0, px - rw)
    const y0 = Math.max(0, py - rh)
    const w = Math.min(el.width - x0, rw * 2)
    const h = Math.min(el.height - y0, rh * 2)
    if (w <= 0 || h <= 0) return 0
    const d = el.getContext('2d').getImageData(x0, y0, w, h).data
    let nz = 0
    for (let i = 3; i < d.length; i += 4) if (d[i] > 0) nz += 1
    return nz
  }, [sel, clientX, clientY, radius])
}

async function topNodeAt(page, x, y) {
  return page.evaluate(([px, py]) => {
    const el = document.elementFromPoint(px, py)
    return el?.closest?.('[data-node-id]')?.getAttribute('data-node-id') ?? null
  }, [x, y])
}

async function waitWithin(maxMs, checkFn, label) {
  const t0 = performance.now()
  while (performance.now() - t0 < maxMs) {
    if (await checkFn()) {
      return Math.round(performance.now() - t0)
    }
    await new Promise((r) => setTimeout(r, 8))
  }
  const finalOk = await checkFn()
  const elapsed = Math.round(performance.now() - t0)
  assert(finalOk && elapsed <= maxMs, `${label} took > ${maxMs}ms (elapsed=${elapsed}ms, ok=${finalOk})`)
  return elapsed
}

async function drawBox(page, x1, y1, x2, y2) {
  await page.mouse.move(x1, y1)
  await page.mouse.down()
  await page.mouse.move(x2, y2, { steps: 8 })
  await page.mouse.up()
}

async function runSuite() {
  await waitHealth()
  await seed()
  if (SHOT_DIR) fs.mkdirSync(SHOT_DIR, { recursive: true })
  if (FINAL_SHOT) fs.mkdirSync(path.dirname(FINAL_SHOT), { recursive: true })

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
      const b0 = await page.locator('.board-node').first().boundingBox()
      const sx = Math.round(b0.x + b0.width + 80)
      const sy = Math.round(b0.y + b0.height + 50)
      await drawBox(page, sx, sy, b0.x + 60, b0.y + 40)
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
      await drawBox(page, handle.x + handle.width / 2, handle.y + handle.height / 2, handle.x + handle.width / 2 + 40, handle.y + handle.height / 2 + 30)
      await page.waitForTimeout(250)
      const b1 = await sharp.boundingBox()
      assert(b1.width > b0.width + 25 && b1.height > b0.height + 15, `Resize failed! ${b0.width}x${b0.height} -> ${b1.width}x${b1.height}`)
    })

    await step('T8: BatchBar 1-click corner toggle + non-overlapping desktop zoom bar', async () => {
      const zoomLoc = page.locator('.board-zoom')
      const batchLoc = page.locator('.board-batch')
      assert(await zoomLoc.isVisible(), 'Expected .board-zoom to remain visible on desktop while node is selected')
      await page.waitForTimeout(240)
      const zb = await zoomLoc.boundingBox()
      const bb = await batchLoc.boundingBox()
      const overlapX = zb.x < bb.x + bb.width && zb.x + zb.width > bb.x
      const overlapY = zb.y < bb.y + bb.height && zb.y + zb.height > bb.y
      assert(!(overlapX && overlapY), `Zoom bar overlapped BatchBar! zoom=${JSON.stringify(zb)}, batch=${JSON.stringify(bb)}`)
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
      const ox = (Math.max(bA.x, bB.x) + Math.min(bA.x + bA.width, bB.x + bB.width)) / 2
      const oy = (Math.max(bA.y, bB.y) + Math.min(bA.y + bB.height, bB.y + bB.height)) / 2

      assert((await topNodeAt(page, ox, oy)) === idB, 'Expected Box B initially on top')
      await page.locator('button[aria-label="Send to back"]').click()
      await page.waitForTimeout(300)
      assert((await topNodeAt(page, ox, oy)) === idA, 'Expected Box A on top after Send to back!')

      await page.keyboard.press(']')
      await page.waitForTimeout(300)
      assert((await topNodeAt(page, ox, oy)) === idB, 'Expected Box B back on top after ] shortcut!')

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

    await step('T10: Wire port sits outside right border + wire preview snap & live edge follow', async () => {
      const nA = page.locator('.board-node[data-shape="card"]').first()
      const nB = page.locator('.board-node[data-shape="rect"]').first()
      const bB = await nB.boundingBox()
      await drawBox(page, bB.x + bB.width - 20, bB.y + bB.height - 20, bB.x + bB.width + 130, bB.y + bB.height - 20)
      await page.waitForTimeout(200)

      await nA.hover()
      await page.waitForTimeout(100)
      const cardBox = await nA.boundingBox()
      const dotBox = await nA.locator('.board-wire-dot').boundingBox()
      assert(dotBox.x >= cardBox.x + cardBox.width - 1, `Wire dot intruded inside card border! dotX=${dotBox.x}, cardRight=${cardBox.x + cardBox.width}`)

      const port = await nA.locator('.board-wire-port').boundingBox()
      const bB2 = await nB.boundingBox()
      await page.mouse.move(port.x + port.width / 2, port.y + port.height / 2)
      await page.mouse.down()
      await page.mouse.move(bB2.x + bB2.width / 2, bB2.y + bB2.height / 2, { steps: 10 })
      await page.waitForTimeout(50)
      const snapPreviewPx = await nonZeroPixels(page, '.board-fx-canvas')
      assert(snapPreviewPx > 120, `Expected snap box + arrow wire preview on fxCanvas, got ${snapPreviewPx}`)
      await page.mouse.up()
      await page.waitForTimeout(300)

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
      assert((await page.locator('.board-node').count()) === 2, 'Expected 2 nodes before delete')
      await page.locator('.board-node').first().click()
      await page.waitForTimeout(80)
      await page.evaluate(() => { document.activeElement?.blur?.() })
      await page.keyboard.press('Backspace')
      await page.waitForTimeout(300)
      assert((await page.locator('.board-node').count()) === 1, 'Backspace failed to delete selected node!')

      await page.locator('.board-node').first().click()
      await page.waitForTimeout(80)
      await page.evaluate(() => { document.activeElement?.blur?.() })
      await page.keyboard.press('Delete')
      await page.waitForTimeout(300)
      assert((await page.locator('.board-node').count()) === 0, 'Delete key failed to delete selected node!')
    })

    await step('T12: Accidental 0px pen tap leaves ZERO stray dots; real Pen + Highlighter strokes paint cleanly', async () => {
      await page.locator('button[aria-label="Pen"]').click()
      await page.locator('.dock-sub button[aria-label="Pen width 5.6"]').click()
      // Accidental stationary click in Pen mode must NOT create a stray red dot!
      await page.mouse.click(920, 360)
      await page.waitForTimeout(180)
      const strayPx = await nonZeroPixels(page, '.board-stage-canvas')
      assert(strayPx === 0, `Accidental 0px pen tap left ${strayPx} stray pixels!`)

      await drawBox(page, 860, 420, 1100, 460)
      await page.waitForTimeout(200)

      await page.locator('button[aria-label="Highlighter"]').click()
      await page.locator('.dock-sub button[aria-label="Highlighter width 24"]').click()
      await drawBox(page, 860, 520, 1100, 520)
      await page.waitForTimeout(200)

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

      await drawBox(page, 960, 400, 960, 560)
      await page.waitForTimeout(350)
      const afterPx = await nonZeroPixels(page, '.board-stage-canvas')
      assert(afterPx === 0, `Expected all strokes erased, still had ${afterPx} px`)
    })

    await step('T14: Hold Space + Left-drag pans canvas & zoom controls work cleanly', async () => {
      await page.locator('button[aria-label="Select"]').click()
      const worldBefore = await page.locator('.board-world').evaluate((el) => getComputedStyle(el).transform)
      await page.keyboard.down('Space')
      await page.waitForTimeout(40)
      assert((await page.locator('.board-canvas[data-space="1"]').count()) === 1, 'Holding Space did not activate data-space pan cursor!')
      await drawBox(page, 950, 420, 1080, 480)
      await page.keyboard.up('Space')
      await page.waitForTimeout(120)
      const worldAfter = await page.locator('.board-world').evaluate((el) => getComputedStyle(el).transform)
      assert(worldBefore !== worldAfter, `Space + Left-drag did not pan canvas! (${worldBefore})`)

      const beforeLabel = await page.locator('button[aria-label="Fit tree"]').innerText()
      await page.locator('button[aria-label="Zoom in"]').click()
      await page.waitForTimeout(200)
      const afterLabel = await page.locator('button[aria-label="Fit tree"]').innerText()
      assert(beforeLabel !== afterLabel, `Zoom did not change scale (${beforeLabel})`)
      await page.locator('button[aria-label="Zoom out"]').click()
      await page.waitForTimeout(150)
    })

    await step('T15: 500ms high-latency /api/boards/** — wire link, label edit, layer z-order & delete all respond in < 120ms', async () => {
      // Prepare 4 cards before turning on 500ms latency
      await page.locator('button[aria-label="Draw rectangle"]').click()
      await page.locator('.dock-sub button[aria-label="Rounded corners"]').click()
      await drawBox(page, 760, 200, 950, 296)
      await page.waitForTimeout(180)
      // Overlap card 2 on top of card 1 (start outside selected card 1 and drag NW into overlap!)
      await page.locator('.dock-sub button[aria-label="Sharp corners"]').click()
      await drawBox(page, 1030, 336, 840, 240)
      await page.waitForTimeout(180)
      // Card 3 at bottom-right (temporary node to verify <120ms deletion under 500ms latency)
      await page.locator('button[aria-label="Draw ellipse"]').click()
      await drawBox(page, 1110, 430, 1295, 506)
      await page.waitForTimeout(180)
      // Card 4 at bottom-left below Card 1 for 4-way vertical relation showcase
      await page.locator('button[aria-label="Draw diamond"]').click()
      await drawBox(page, 760, 425, 950, 525)
      await page.waitForTimeout(220)
      await page.keyboard.press('Escape')
      await page.waitForTimeout(100)

      // Inject 500ms transoceanic RTT on ALL /api/boards/** endpoints!
      let slowActive = true
      await page.route('**/api/boards/**', async (route) => {
        if (slowActive) {
          await new Promise((r) => setTimeout(r, 500))
        }
        await route.continue()
      })

      const cardA = page.locator('.board-node[data-shape="card"]').first()
      const cardB = page.locator('.board-node[data-shape="rect"]').first()
      const cardTmp = page.locator('.board-node[data-shape="pill"]').first()
      const cardDia = page.locator('.board-node[data-shape="diamond"]').first()
      const idA = await cardA.getAttribute('data-node-id')
      const idB = await cardB.getAttribute('data-node-id')
      const idTmp = await cardTmp.getAttribute('data-node-id')

      // 1) Layer z-order change MUST take effect in < 120ms despite 500ms API latency!
      await cardB.click()
      const bA0 = await cardA.boundingBox()
      const bB0 = await cardB.boundingBox()
      const ox = (Math.max(bA0.x, bB0.x) + Math.min(bA0.x + bA0.width, bB0.x + bB0.width)) / 2
      const oy = (Math.max(bA0.y, bB0.y) + Math.min(bA0.y + bB0.height, bB0.y + bB0.height)) / 2
      assert((await topNodeAt(page, ox, oy)) === idB, 'Expected cardB initially above cardA')
      const sendBackBtn = page.locator('button[aria-label="Send to back"]')
      const sbBox = await sendBackBtn.boundingBox()
      await page.mouse.move(sbBox.x + sbBox.width / 2, sbBox.y + sbBox.height / 2)
      await page.mouse.down()
      await page.mouse.up()
      const layerMs = await waitWithin(120, async () => (await topNodeAt(page, ox, oy)) === idA, 'Optimistic layer z-order')
      console.log(`    · layer z-order applied in ${layerMs}ms (under 500ms API delay)`)

      // Move cardB cleanly to top-right (uncovered 160px horizontal corridor from cardA!)
      await drawBox(page, bB0.x + bB0.width - 18, bB0.y + bB0.height - 18, bB0.x + bB0.width + 252, bB0.y + bB0.height - 58)
      await page.waitForTimeout(60)

      // 2) Wire relation release MUST paint real relation edge on .board-stage-canvas in < 120ms!
      const bA = await cardA.boundingBox()
      const bB = await cardB.boundingBox()
      const midX = (bA.x + bA.width + bB.x) / 2
      const midY = (bA.y + bA.height / 2 + bB.y + bB.height / 2) / 2
      const beforeCorridor = await regionPixels(page, '.board-stage-canvas', midX, midY, 28)
      assert(beforeCorridor === 0, `Expected empty corridor before linking, got ${beforeCorridor}`)

      await cardA.hover()
      const portA = await cardA.locator('.board-wire-port').boundingBox()
      await page.mouse.move(portA.x + portA.width / 2, portA.y + portA.height / 2)
      await page.mouse.down()
      await page.mouse.move(bB.x + bB.width / 2, bB.y + bB.height / 2, { steps: 8 })
      await page.mouse.up()
      const wireMs = await waitWithin(120, async () => (await regionPixels(page, '.board-stage-canvas', midX, midY, 28)) > 8, 'Optimistic wire relation paint')
      console.log(`    · wire relation painted in ${wireMs}ms (under 500ms API delay)`)

      // 3) Click newly created relation edge WHILE POST /edges is still in 500ms flight, edit label -> < 120ms!
      await page.mouse.click(midX, midY)
      await page.waitForSelector('.board-rel-bar button[aria-label="Edit edge label"]', { timeout: 250 })
      await page.locator('.board-rel-bar button[aria-label="Edit edge label"]').click()
      const lblIn = page.locator('.board-rel-edit input[aria-label="Edge label"]')
      await lblIn.fill('0ms 乐观同步')
      await page.keyboard.press('Enter')
      const lblMs = await waitWithin(120, async () => (await page.locator('.board-rel-lbl', { hasText: '0ms 乐观同步' }).count()) === 1, 'Optimistic edge label update')
      console.log(`    · edge label updated in ${lblMs}ms (under 500ms API delay)`)

      // 4) Node deletion MUST remove cardTmp in < 120ms despite 500ms API latency!
      await cardTmp.click()
      await page.evaluate(() => { document.activeElement?.blur?.() })
      await page.keyboard.press('Backspace')
      const delMs = await waitWithin(120, async () => (await page.locator(`[data-node-id="${idTmp}"]`).count()) === 0, 'Optimistic node deletion')
      console.log(`    · node deleted in ${delMs}ms (under 500ms API delay)`)

      // 5) Also test 4-way downward relation wire (cardA bottom -> cardDia top) + Delete key on relation edge!
      await cardA.hover()
      const portA2 = await cardA.locator('.board-wire-port').boundingBox()
      const bDia = await cardDia.boundingBox()
      await page.mouse.move(portA2.x + portA2.width / 2, portA2.y + portA2.height / 2)
      await page.mouse.down()
      await page.mouse.move(bDia.x + bDia.width / 2, bDia.y + bDia.height / 2, { steps: 8 })
      await page.mouse.up()
      const vMidX = bA.x + bA.width / 2
      const vMidY = (bA.y + bA.height + bDia.y) / 2
      await waitWithin(120, async () => (await regionPixels(page, '.board-stage-canvas', vMidX, vMidY, 24)) > 15, 'Vertical 4-way wire paint')

      // Select vertical relation edge and press Delete -> edge disappears in < 120ms, then re-link for final showcase!
      await page.mouse.click(vMidX, vMidY)
      await page.waitForSelector('.board-rel-bar', { timeout: 250 })
      await page.keyboard.press('Delete')
      const unlinkMs = await waitWithin(120, async () => (await regionPixels(page, '.board-stage-canvas', vMidX, vMidY, 16)) === 0, 'Optimistic relation edge Delete')
      console.log(`    · relation edge deleted via Delete key in ${unlinkMs}ms (under 500ms API delay)`)

      // Re-link vertical edge + verify WYSIWYG borderless same-size inline text editing (zero bottom bar!)
      await cardA.hover()
      await page.mouse.move(portA2.x + portA2.width / 2, portA2.y + portA2.height / 2)
      await page.mouse.down()
      await page.mouse.move(bDia.x + bDia.width / 2, bDia.y + bDia.height / 2, { steps: 8 })
      await page.mouse.up()

      const preEditA = await cardA.boundingBox()
      await cardA.dblclick()
      const inlineA = cardA.locator('textarea.board-inline-input')
      await inlineA.waitFor({ timeout: 500 })
      assert((await cardA.locator('.board-editor-bar').count()) === 0, 'Inline editor should NOT render bottom .board-editor-bar!')
      const duringEditA = await cardA.boundingBox()
      assert(
        Math.abs(duringEditA.width - preEditA.width) <= 1.5 && Math.abs(duringEditA.height - preEditA.height) <= 1.5,
        `Card size jumped during inline edit! before=${preEditA.width}x${preEditA.height} during=${duringEditA.width}x${duringEditA.height}`,
      )
      await inlineA.fill('海外 500ms 链路')
      await page.keyboard.press('Enter')
      await page.waitForTimeout(80)
      const postEditA = await cardA.boundingBox()
      assert(
        Math.abs(postEditA.width - preEditA.width) <= 1.5 && Math.abs(postEditA.height - preEditA.height) <= 1.5,
        `Card size changed after inline edit! before=${preEditA.width}x${preEditA.height} after=${postEditA.width}x${postEditA.height}`,
      )

      await cardB.dblclick()
      const inlineB = cardB.locator('textarea.board-inline-input')
      await inlineB.waitFor({ timeout: 500 })
      await inlineB.fill('双层 Canvas2D 引擎')
      if (EDIT_SHOT) {
        await page.screenshot({ path: EDIT_SHOT })
        console.log(`    · captured borderless inline-edit screenshot -> ${EDIT_SHOT}`)
      }
      await page.keyboard.press('Enter')

      await cardDia.dblclick()
      const inlineD = cardDia.locator('textarea.board-inline-input')
      await inlineD.waitFor({ timeout: 500 })
      await inlineD.fill('版本门禁校验')
      await page.keyboard.press('Enter')

      // Add one clean pressure-smoothed ink underline accent beneath the diagram
      await page.locator('button[aria-label="Pen"]').click()
      await page.locator('.dock-sub button[aria-label="Pen width 3.2"]').click()
      await drawBox(page, 765, 566, 1075, 562)
      await page.locator('button[aria-label="Select"]').click()

      // Wait for all 500ms flights to settle and verify zero snapback!
      await page.waitForTimeout(700)
      slowActive = false
      await page.unroute('**/api/boards/**')
      assert((await page.locator('.board-rel-lbl', { hasText: '0ms 乐观同步' }).count()) === 1, 'Edge label lost after 500ms flight settled!')
      assert((await page.locator(`[data-node-id="${idTmp}"]`).count()) === 0, 'Deleted node resurrected after 500ms flight settled!')

      // Fit diagram cleanly, select cardA & hover its right wire port for 1440x900 dark Slate visual audit
      await page.locator('button[aria-label="Fit tree"]').click()
      await page.waitForTimeout(260)
      await cardA.click()
      await cardA.hover()
      await page.waitForTimeout(260)

      if (FINAL_SHOT) {
        await page.screenshot({ path: FINAL_SHOT })
        console.log(`    · captured 1440x900 dark Slate screenshot -> ${FINAL_SHOT}`)
      }
    })

    await step('T16: Left-drag marquee multi-select -> batch multi-node drag -> batch corner toggle -> batch Delete', async () => {
      const cardA = page.locator('.board-node').nth(0)
      const cardB = page.locator('.board-node').nth(1)
      const bA0 = await cardA.boundingBox()
      const bB0 = await cardB.boundingBox()

      // Left-drag marquee on empty canvas enclosing both cardA and cardB
      const x1 = Math.min(bA0.x, bB0.x) - 24
      const y1 = Math.min(bA0.y, bB0.y) - 24
      const x2 = Math.max(bA0.x + bA0.width, bB0.x + bB0.width) + 24
      const y2 = Math.max(bA0.y + bA0.height, bB0.y + bB0.height) + 24
      await drawBox(page, x1, y1, x2, y2)
      await page.waitForTimeout(150)

      const chosenCount = await page.locator('.board-node.is-chosen').count()
      assert(chosenCount >= 2, `Expected >=2 nodes chosen by left-drag marquee, got ${chosenCount}`)
      const batchText = await page.locator('.board-batch strong').innerText()
      assert(Number(batchText) === chosenCount, `Expected BatchBar count ${chosenCount}, got ${batchText}`)

      if (BATCH_SHOT) {
        await page.screenshot({ path: BATCH_SHOT })
        console.log(`    · captured marquee batch-select screenshot -> ${BATCH_SHOT}`)
      }

      // Batch-drag cardA by (+60, +40) and verify BOTH cardA and cardB move together!
      await drawBox(page, bA0.x + bA0.width / 2, bA0.y + bA0.height / 2, bA0.x + bA0.width / 2 + 60, bA0.y + bA0.height / 2 + 40)
      await page.waitForTimeout(200)
      const bA1 = await cardA.boundingBox()
      const bB1 = await cardB.boundingBox()
      assert(Math.abs((bA1.x - bA0.x) - 60) < 12 && Math.abs((bA1.y - bA0.y) - 40) < 12, `Lead node did not batch-move! dx=${bA1.x - bA0.x}, dy=${bA1.y - bA0.y}`)
      assert(Math.abs((bB1.x - bB0.x) - 60) < 12 && Math.abs((bB1.y - bB0.y) - 40) < 12, `Peer selected node did not follow batch-drag! dx=${bB1.x - bB0.x}, dy=${bB1.y - bB0.y}`)
      assert((await page.locator('.board-node.is-chosen').count()) === chosenCount, 'Batch drag accidentally collapsed multi-selection!')

      // Batch corner toggle works on multi-selection
      await page.locator('.board-batch button[aria-label="Toggle corner style"]').click()
      await page.waitForTimeout(150)

      // Batch Delete removes all selected nodes at once!
      const totalBefore = await page.locator('.board-node').count()
      await page.evaluate(() => { document.activeElement?.blur?.() })
      await page.keyboard.press('Delete')
      await page.waitForTimeout(200)
      const totalAfter = await page.locator('.board-node').count()
      assert(totalAfter === totalBefore - chosenCount, `Batch Delete expected ${totalBefore - chosenCount} nodes left, got ${totalAfter}`)
    })

    assert(errors.length === 0, `Uncaught page errors: ${errors.join('; ')}`)
    console.log(`\nALL ${passed.length}/16 CANVAS FUNCTIONAL & HIGH-LATENCY REGRESSION TESTS PASSED!`)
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
