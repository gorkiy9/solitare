// Packs what a phone needs of the card pictures into one small sheet, so the first
// start waits for one short download, and draws the home screen icon.
// Run it again after build-cards.mjs. Needs: npm i --no-save sharp
// Usage: node tools/build-phone.mjs   (from the project folder)
import sharp from 'sharp'
import { ART, BACK, COURTS, SHAPES, SHEET, artSpot } from '../src/faces.js'

const picture = (name) => sharp(`public/cards/${name}.webp`)
const { width: W, height: H } = await picture('back').metadata()

const parts = await Promise.all(COURTS.map(async (name) => {
  const { x, y } = artSpot(name)
  // from the hat to the chest, right of the printed index
  const width = Math.round(W * 0.59)
  const crop = { left: Math.round(W * 0.345), top: Math.round(H * 0.035), width, height: Math.round((width * ART.h) / ART.w) }
  return { left: x, top: y, input: await picture(name).extract(crop).resize(ART.w, ART.h, { fit: 'fill' }).png().toBuffer() }
}))
parts.push({ left: BACK.x, top: BACK.y, input: await picture('back').resize(BACK.w, BACK.h, { fit: 'fill' }).png().toBuffer() })
await sharp({ create: { width: SHEET.w, height: SHEET.h, channels: 3, background: '#f1e6cf' } })
  .composite(parts).webp({ quality: 84, effort: 6, smartSubsample: true }).toFile('public/cards/phone.webp')

// iOS rounds the corners itself and turns transparency black, so the icon is a full opaque square
const icon = `<svg xmlns="http://www.w3.org/2000/svg" width="180" height="180" viewBox="0 0 180 180">
  <defs><radialGradient id="g" cx=".35" cy=".3" r=".9"><stop offset="0" stop-color="#14804c"/><stop offset="1" stop-color="#065e32"/></radialGradient></defs>
  <rect width="180" height="180" fill="url(#g)"/>
  <path transform="translate(36 36) scale(4.5)" d="${SHAPES.spade}" fill="#f3efe2"/></svg>`
await sharp(Buffer.from(icon)).removeAlpha().png().toFile('public/apple-touch-icon.png')
