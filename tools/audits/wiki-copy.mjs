// Functional clipboard regression; no screenshots or player saves.
// node tools/audits/wiki-copy.mjs <Vite URL>
import assert from 'node:assert/strict'
import { chromium } from 'playwright'

const base = process.argv[2] ?? 'http://127.0.0.1:5173'
const browser = await chromium.launch({ channel: 'msedge', headless: true })
const context = await browser.newContext({ viewport: { width: 1440, height: 960 }, permissions: ['clipboard-read', 'clipboard-write'] })
const page = await context.newPage(), checks = [], errors = []
context.setDefaultTimeout(12_000)
page.on('pageerror', error => errors.push(error.message))
const check = (name, result) => { assert.ok(result, name); checks.push(name) }
const normal = value => value.replaceAll('\r\n', '\n')
const menu = label => page.getByRole('menuitem', { name: label })
async function openMenu(locator) { await locator.click({ button: 'right' }); await page.getByRole('menu').waitFor() }
async function selected() { return page.evaluate(() => window.getSelection()?.toString() ?? '') }
async function clipboardText() { return page.evaluate(() => navigator.clipboard.readText()) }
async function entry(id, target = page) {
  const link = target.locator(`[data-wiki-entry="${id}"]`)
  if (!await link.isVisible()) await target.locator('.wiki-catalog-toggle').click()
  await link.click(); await target.locator(`#calculation-${id}`).waitFor()
}
try {
  await page.goto(`${base}/tests/fixtures/font-size.html`)
  await page.locator('[data-guide="nav-library"]').click()
  await page.locator('.wiki-article').waitFor()
  // Preserve the host clipboard in page memory, without logging its contents.
  await page.evaluate(async () => {
    window.__wikiClipboardBackup = await Promise.all((await navigator.clipboard.read()).filter(item => item.types.length).map(async item =>
      new ClipboardItem(Object.fromEntries(await Promise.all(item.types.map(async type => [type, await item.getType(type)]))))))
  })
  const paragraph = page.locator('.wiki-article-head > p')
  check('desktop prose is selectable', await paragraph.evaluate(el => getComputedStyle(el).userSelect === 'text'))
  const endpoints = await paragraph.evaluate(el => {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), nodes = []
    for (let node = walker.nextNode(); node; node = walker.nextNode()) if (node.textContent.trim()) nodes.push(node)
    const point = (node, end) => {
      const range = document.createRange(), offset = end ? node.length - 1 : 0
      range.setStart(node, offset); range.setEnd(node, offset + 1)
      const rect = range.getBoundingClientRect()
      return { x: end ? rect.right - .1 : rect.left + .1, y: rect.top + rect.height / 2 }
    }
    return [point(nodes[0], false), point(nodes.at(-1), true)]
  })
  await page.mouse.move(endpoints[0].x, endpoints[0].y); await page.mouse.down()
  await page.mouse.move(endpoints[1].x, endpoints[1].y, { steps: 16 }); await page.mouse.up()
  const selection = await selected()
  check('native mouse drag selects prose across glossary terms', selection.length > 15 && await page.locator('#calculation-orientation').count() === 1)
  await page.keyboard.press('Control+c')
  check('native Ctrl+C copies selected prose', normal(await clipboardText()) === normal(selection))
  await page.mouse.click(endpoints[0].x + 3, endpoints[0].y, { button: 'right' })
  await page.getByRole('menu').waitFor()
  check('WIKI uses the app menu', await page.locator('.ctx-menu.panel').count() === 1)
  const menuSelection = await selected()
  await menu('复制所选文字').click()
  check('menu retains its selection snapshot', normal(await clipboardText()) === normal(menuSelection))
  await openMenu(page.locator('.wiki-article-head h1'))
  const article = await page.locator('.wiki-article').innerText()
  await menu('复制本篇文字').click()
  check('copy article is scoped to its reading pane', normal(await clipboardText()) === normal(article.trim()))
  await openMenu(page.locator('.wiki-article-head h1')); await menu('全选').click()
  check('select all stays within the article', await page.evaluate(() => window.getSelection().getRangeAt(0).commonAncestorContainer === document.querySelector('.wiki-article')))

  const search = page.locator('.wiki-search input')
  const fieldMenu = async () => { await search.press('Shift+F10'); await page.getByRole('menu').waitFor() }
  await search.fill('ABCDEF')
  await search.evaluate(el => el.setSelectionRange(1, 4))
  await fieldMenu(); await menu('剪切').click()
  await page.waitForFunction(() => document.querySelector('.wiki-search input').value === 'AEF')
  check('search cut updates React and the clipboard', await search.inputValue() === 'AEF' && await clipboardText() === 'BCD')
  await page.evaluate(() => navigator.clipboard.writeText('XYZ'))
  await search.evaluate(el => el.setSelectionRange(1, 1))
  await fieldMenu(); await menu('粘贴').click()
  await page.waitForFunction(() => document.querySelector('.wiki-search input').value === 'AXYZEF')
  check('search paste updates the controlled field', await search.inputValue() === 'AXYZEF')
  await fieldMenu(); await menu('全选').click()
  check('search select all targets the field', await search.evaluate(el => document.activeElement === el && el.selectionStart === 0 && el.selectionEnd === el.value.length))
  await search.fill('')

  await entry('law-reference')
  const image = page.locator('svg[data-wiki-diagram]').first()
  await page.evaluate(() => navigator.clipboard.writeText('wiki-image-pending'))
  await image.scrollIntoViewIfNeeded(); await openMenu(image)
  await menu('复制图片').click()
  let png
  for (let attempt = 0; attempt < 30 && !png; attempt++) {
    png = await page.evaluate(async () => {
      const item = (await navigator.clipboard.read()).find(item => item.types.includes('image/png'))
      if (!item) return null
      const blob = await item.getType('image/png')
      const bitmap = await createImageBitmap(blob)
      const canvas = document.createElement('canvas'); canvas.width = bitmap.width; canvas.height = bitmap.height
      const context = canvas.getContext('2d'); context.drawImage(bitmap, 0, 0)
      const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data
      let gold = 0, opaque = true
      for (let i = 0; i < pixels.length; i += 4) { if (pixels[i] > 140 && pixels[i + 1] > 80 && pixels[i + 2] < pixels[i + 1]) gold++; if (pixels[i + 3] !== 255) opaque = false }
      const result = { width: bitmap.width, height: bitmap.height, gold, opaque, bytes: blob.size }
      bitmap.close(); return result
    })
    if (!png) await page.waitForTimeout(100)
  }
  check('real PNG clipboard image keeps geometry colours and dark paper', png && png.width >= 240 && png.height >= 240 && png.gold > 30 && png.opaque && png.bytes > 100)
  await openMenu(image)
  const downloaded = page.waitForEvent('download')
  await menu('保存图片').click()
  const download = await downloaded, stream = await download.createReadStream(), chunks = []
  for await (const chunk of stream) chunks.push(chunk)
  check('save image produces an actual PNG', download.suggestedFilename().endsWith('.png') && Buffer.concat(chunks).subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])))
  await download.delete()
  await page.evaluate(() => { window.__wikiClipboardWrite = navigator.clipboard.write; navigator.clipboard.write = async () => { throw new Error('Simulated clipboard denial') } })
  await openMenu(image); await menu('复制图片').click()
  await page.getByText('请用 Ctrl+C 复制选区；图片可通过“保存图片”导出。', { exact: true }).waitFor()
  check('denied image writes offer a usable copy/save fallback', true)
  await page.evaluate(() => { navigator.clipboard.write = window.__wikiClipboardWrite })

  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
  try {
    const mobile = await phone.newPage()
    await mobile.goto(`${base}/tests/fixtures/font-size.html`)
    await mobile.locator('[data-guide="nav-library"]').last().click()
    await mobile.locator('.wiki-article').waitFor()
    await mobile.evaluate(async () => { (await import('/src/ui/kit/touch.ts')).installLongPress() })
    check('touch prose and glossary terms stay selectable', await mobile.locator('.wiki-article-head p').evaluate(el => getComputedStyle(el).userSelect === 'text' && [...el.querySelectorAll('.glossary-term')].every(term => getComputedStyle(term).userSelect === 'text')))
    await mobile.locator('.wiki-article-head p').dispatchEvent('pointerdown', { pointerType: 'touch', pointerId: 1, isPrimary: true })
    await mobile.waitForTimeout(500)
    check('text long press is left to native word selection', await mobile.getByRole('menu').count() === 0)
    await entry('law-reference', mobile)
    const mobileImage = mobile.locator('svg[data-wiki-diagram]').first()
    await mobileImage.scrollIntoViewIfNeeded()
    await mobileImage.dispatchEvent('pointerdown', { pointerType: 'touch', pointerId: 2, isPrimary: true, clientX: 120, clientY: 300 })
    await mobile.getByRole('menuitem', { name: '复制图片', exact: true }).waitFor()
    check('image long press opens the dedicated image menu', true)
  } finally { await phone.close() }
  check('no page errors', errors.length === 0)
  process.stdout.write(JSON.stringify({ passed: checks.length, checks, image: png }) + '\n')
} catch (error) {
  process.stderr.write(JSON.stringify({ passed: checks, menu: await page.locator('.ctx-menu').allTextContents(), errors }) + '\n')
  throw error
} finally {
  await page.bringToFront().catch(() => {})
  await page.evaluate(async () => {
    if (window.__wikiClipboardWrite) navigator.clipboard.write = window.__wikiClipboardWrite
    if (window.__wikiClipboardBackup?.length) await navigator.clipboard.write(window.__wikiClipboardBackup)
    else if (window.__wikiClipboardBackup) await navigator.clipboard.writeText('')
  }).catch(error => process.stderr.write(`Clipboard restore: ${error.message}\n`))
  await browser.close()
}
