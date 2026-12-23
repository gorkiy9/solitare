// Turns the source card scans into game textures and prints rank indices on them,
// so cards stay readable when fanned. Needs: npm i --no-save sharp @resvg/resvg-js
// Usage: node tools/build-cards.mjs <source folder> <output folder> [part] [parts]
import sharp from 'sharp'
import { Resvg } from '@resvg/resvg-js'

const [, , src, out, part = 0, parts = 1] = process.argv
const W = 1050, H = 1500
const RED = '#d23f2b', INK = '#2a2728', PAPER = '#f6ead6'
const SUIT = { S: 'spade', H: 'heart', C: 'club', D: 'diamond' }
const RANK = { A: 1, J: 'jack', Q: 'queen', K: 'king' }

// small suit signs in a 100 x 100 box
const SHAPE = {
  H: 'M50 96C38 74 4 58 4 30C4 12 18 4 29 4C40 4 47 11 50 20C53 11 60 4 71 4C82 4 96 12 96 30C96 58 62 74 50 96Z',
  D: 'M50 2L90 50L50 98L10 50Z',
  S: 'M50 3C58 24 95 40 95 64C95 78 84 85 74 85C65 85 58 81 54 74L60 98H40L46 74C42 81 35 85 26 85C16 85 5 78 5 64C5 40 42 24 50 3Z',
  C: 'M50 3A22 22 0 0 1 68 38A23 23 0 1 1 55 69L60 98H40L45 69A23 23 0 1 1 32 38A22 22 0 0 1 50 3Z',
}

const svg = (body) => `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${body}</svg>`
const raster = (body) => new Resvg(svg(body), { font: { loadSystemFonts: true } }).render().asPng()

/** Text scaled to sit exactly inside a box. */
function fitted(text, cx, cy, maxW, h, fill) {
  const raw = `<text x="300" y="600" font-family="Superclarendon" font-weight="700" font-size="200" fill="${fill}">${text}</text>`
  const b = new Resvg(svg(raw), { font: { loadSystemFonts: true } }).getBBox()
  const sy = h / b.height, sx = Math.min(sy, maxW / b.width)
  return `<g transform="translate(${cx} ${cy}) scale(${sx} ${sy}) translate(${-(b.x + b.width / 2)} ${-(b.y + b.height / 2)})">${raw}</g>`
}
const twice = (body) => body + `<g transform="rotate(180 ${W / 2} ${H / 2})">${body}</g>`

/** Centre of mass of the large suit sign nearest the top left (or bottom right) corner. */
async function signCentre(img, suit, bottom) {
  const { data, info } = await img.clone().raw().toBuffer({ resolveWithObject: true })
  const at = (x, y) => (bottom ? (H - 1 - y) * W + (W - 1 - x) : y * W + x) * info.channels
  const inked = (x, y) => {
    const i = at(x, y), r = data[i], g = data[i + 1], b = data[i + 2]
    return 'HD'.includes(suit) ? r > 170 && g < 115 && b < 110 : r < 95 && g < 95 && b < 95
  }
  const seen = new Uint8Array(W * H)
  let best = { n: 0 }
  for (let sy = 110; sy < 300; sy += 10)
    for (let sx = 110; sx < 340; sx += 10) {
      if (seen[sy * W + sx] || !inked(sx, sy)) continue
      const stack = [[sx, sy]]
      let n = 0, mx = 0, my = 0
      seen[sy * W + sx] = 1
      while (stack.length) {
        const [x, y] = stack.pop()
        n++; mx += x; my += y
        for (const [a, b] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]])
          if (a > 40 && b > 60 && a < 420 && b < 380 && !seen[b * W + a] && inked(a, b)) {
            seen[b * W + a] = 1
            stack.push([a, b])
          }
      }
      // the sign is the big blob whose centre sits in the corner, not the clothes
      if (n > best.n && my / n < 270 && mx / n < 330) best = { n, x: mx / n, y: my / n }
    }
  if (best.n < 8000) throw new Error('suit sign not found')
  return [best.x, best.y]
}

const median = (list) => list.toSorted((a, b) => a - b)[list.length >> 1]

/**
 * Paints the thin blue frame over with paper from the margin right beside it. The line is
 * hand-drawn, so it is followed along each side by its outer edge, which always borders
 * clean paper; whatever the figure draws inside the frame stays.
 */
async function withoutFrame(img) {
  const { data, info } = await img.clone().raw().toBuffer({ resolveWithObject: true })
  const c = info.channels, from = Buffer.from(data)
  const sides = [
    [H, (d, k) => k * W + d], [H, (d, k) => k * W + W - 1 - d],
    [W, (d, k) => d * W + k], [W, (d, k) => (H - 1 - d) * W + k],
  ]
  for (const [length, at] of sides) {
    const blue = (d, k) => {
      const i = at(d, k) * c
      return from[i] < 190 && from[i + 2] > from[i] - 5
    }
    const edge = [], widths = []
    for (let k = 0; k < length; k++) {
      let d = 30
      while (d < 130 && !(blue(d, k) && blue(d + 1, k) && blue(d + 2, k))) d++
      edge[k] = d < 130 ? d : null
      if (d === 130) continue
      let w = 0
      while (blue(d + w, k)) w++
      widths.push(w)
    }
    if (widths.length < length * 0.8) throw new Error('frame not found')
    const width = median(widths), usual = median(edge.filter((d) => d !== null))
    for (let k = 0; k < length; k++) {
      const near = edge.slice(Math.max(0, k - 6), k + 7).filter((d) => d !== null && Math.abs(d - usual) < 12)
      if (!near.length) continue
      const start = Math.min(...near) - 4, end = median(near) + width + 3
      const step = end - start + 1
      for (let d = start; d <= end; d++) {
        const mix = Math.min(1, (d - start + 1) / 3, (end - d + 1) / 2)
        const to = at(d, k) * c, paper = at(Math.max(4, d - step), k) * c
        for (let n = 0; n < 3; n++) data[to + n] = data[to + n] * (1 - mix) + from[paper + n] * mix
      }
    }
  }
  return sharp(data, { raw: { width: W, height: H, channels: c } })
}

async function corner(img, rank, suit) {
  const color = 'HD'.includes(suit) ? RED : INK
  if ('JQK'.includes(rank)) {
    // letter left unprinted inside the suit sign; each sign is centred on its own
    const [a, b] = await Promise.all([signCentre(img, suit, false), signCentre(img, suit, true)])
    const letter = ([x, y]) => fitted(rank, x, y, 100, 104, PAPER)
    return [{ input: raster(letter(a) + `<g transform="rotate(180 ${W / 2} ${H / 2})">${letter(b)}</g>`) }]
  }
  const mark = fitted(rank, 97, 152, 114, 122, color) +
    `<g transform="translate(61 236) scale(.72)"><path d="${SHAPE[suit]}" fill="${color}"/></g>`
  return [{ input: raster(twice(mark)), blend: 'multiply' }]
}

const jobs = ['back']
for (const s of 'SHCD') for (const r of ['A', 2, 3, 4, 5, 6, 7, 8, 9, 10, 'J', 'Q', 'K']) jobs.push(`${r}${s}`)
for (let i = +part; i < jobs.length; i += +parts) {
  const name = jobs[i]
  const img = sharp(`${src}/${name}.png`).removeAlpha()
  const suit = name.slice(-1), rank = name.slice(0, -1)
  const full = name === 'back'
    ? await img.extract({ left: 0, top: 0, width: W, height: 1456 }).png().toBuffer() // even margins
    : await (await withoutFrame(img)).composite(await corner(img, rank, suit)).png().toBuffer()
  const file = name === 'back' ? 'back' : `${SUIT[suit]}_${RANK[rank] ?? rank}`
  await sharp(full).resize(512, 731, { fit: 'fill' }).webp({ quality: 88 }).toFile(`${out}/${file}.webp`)
}
