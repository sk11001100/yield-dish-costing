// Makes a compressed WebP copy of every photo in /images (at most 1600 px on the long side) and puts it in
// src/assets/images, where the app picks it up by file name. The originals in /images are not committed.
//   bun run images        (or: npm run images)
// It drives the Chrome (or Edge) already installed on the computer, so nothing else is downloaded.
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { extname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'

const sourceDir = fileURLToPath(new URL('../images/', import.meta.url))
const outDir = fileURLToPath(new URL('../src/assets/images/', import.meta.url))
const MAX_SIDE = 1600
const QUALITY = 0.82
const TYPES = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg' }

mkdirSync(sourceDir, { recursive: true })
mkdirSync(outDir, { recursive: true })
const sources = readdirSync(sourceDir).filter((f) => TYPES[extname(f).toLowerCase()])
const outFor = (f) => join(outDir, f.replace(/\.[^.]+$/, '.webp'))
const todo = sources.filter((f) => {
  try {
    return statSync(outFor(f)).mtimeMs < statSync(join(sourceDir, f)).mtimeMs
  } catch {
    return true
  }
})
if (!todo.length) {
  console.log(sources.length ? 'All photos already have up-to-date WebP copies.' : 'No photos in /images yet. See docs/image-prompts.md.')
  process.exit(0)
}

let browser
for (const channel of ['chrome', 'msedge']) {
  try {
    browser = await chromium.launch({ channel, headless: true })
    break
  } catch {
    // try the next installed browser
  }
}
if (!browser) throw new Error('Chrome or Edge is needed to convert the photos.')
const page = await browser.newPage()

let before = 0
let after = 0
for (const file of todo) {
  const source = readFileSync(join(sourceDir, file))
  const dataUrl = `data:${TYPES[extname(file).toLowerCase()]};base64,${source.toString('base64')}`
  const result = await page.evaluate(
    async ({ dataUrl, maxSide, quality }) => {
      const img = new Image()
      img.src = dataUrl
      await img.decode()
      const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight))
      const canvas = document.createElement('canvas')
      canvas.width = Math.round(img.naturalWidth * scale)
      canvas.height = Math.round(img.naturalHeight * scale)
      const ctx = canvas.getContext('2d')
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
      return { data: canvas.toDataURL('image/webp', quality), width: canvas.width, height: canvas.height }
    },
    { dataUrl, maxSide: MAX_SIDE, quality: QUALITY },
  )
  const webp = Buffer.from(result.data.split(',')[1], 'base64')
  writeFileSync(outFor(file), webp)
  before += source.length
  after += webp.length
  console.log(`${file.padEnd(32)} ${(source.length / 1024).toFixed(0).padStart(6)} KB → ${(webp.length / 1024).toFixed(0).padStart(5)} KB  (${result.width}×${result.height})`)
}
await browser.close()
console.log(`\nTotal ${(before / 1048576).toFixed(1)} MB → ${(after / 1048576).toFixed(1)} MB`)
