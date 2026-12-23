import * as THREE from 'three'

// The restart button: a torn scrap of paper lying on the felt.
export const RATIO = 0.32 // height to width
const PX = 1024, PAD = 26
const INK = '#2f2a29'

/** Repeatable randomness, so the scrap is torn the same way every time. */
function dice(seed) {
  return () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646
}

/** An outline that wanders like a tear: slow waves with fine fibres on top. */
function tear(g, w, h, inset, seed, rough) {
  const rnd = dice(seed)
  const x0 = inset, y0 = inset, x1 = w - inset, y1 = h - inset
  const corners = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]
  g.beginPath()
  corners.forEach(([ax, ay], side) => {
    const [bx, by] = corners[(side + 1) % 4]
    const length = Math.hypot(bx - ax, by - ay), steps = Math.round(length / 5)
    const nx = (by - ay) / length, ny = -(bx - ax) / length
    const p1 = rnd() * 6, p2 = rnd() * 6
    for (let i = 0; i < steps; i++) {
      const t = i / steps, s = t * length
      const calm = Math.min(1, Math.min(t, 1 - t) * 12) // corners stay in place
      const off = (Math.sin(s / 47 + p1) * 0.5 + Math.sin(s / 19 + p2) * 0.3) * rough * calm + (rnd() - 0.5) * rough * 0.7
      g.lineTo(ax + (bx - ax) * t + nx * off, ay + (by - ay) * t + ny * off)
    }
  })
  g.closePath()
}

function sheet(draw) {
  const c = document.createElement('canvas')
  c.width = PX
  c.height = Math.round(PX * RATIO)
  draw(c.getContext('2d'), c.width, c.height)
  const map = new THREE.CanvasTexture(c)
  map.colorSpace = THREE.SRGBColorSpace
  return map
}

function drawPaper(g, w, h) {
  // the torn rim shows the pale inside of the sheet
  tear(g, w, h, PAD, 11, 8)
  g.fillStyle = '#fffaf0'
  g.fill()
  g.save()
  g.clip()
  tear(g, w, h, PAD + 9, 29, 9)
  g.fillStyle = '#f1e2c6'
  g.fill()
  const rnd = dice(5)
  for (let i = 0; i < 5200; i++) {
    const x = rnd() * w, y = rnd() * h, a = rnd() * Math.PI, l = 2 + rnd() * 9
    g.strokeStyle = rnd() < 0.5 ? `rgba(255,252,240,${0.1 + rnd() * 0.2})` : `rgba(120,88,50,${0.04 + rnd() * 0.1})`
    g.lineWidth = 0.8 + rnd() * 1.2
    g.beginPath()
    g.moveTo(x, y)
    g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l)
    g.stroke()
  }
  g.restore()

  g.strokeStyle = g.fillStyle = INK
  g.lineCap = g.lineJoin = 'round'
  g.font = '600 104px Georgia, "Times New Roman", serif'
  g.textBaseline = 'middle'
  const text = 'Начать заново', r = 42, gap = 34
  const fit = Math.min(1, (w - 2 * PAD - 150) / (g.measureText(text).width + 2 * r + gap))
  const total = (g.measureText(text).width + 2 * r + gap) * fit
  g.translate((w - total) / 2, h / 2)
  g.scale(fit, fit)
  g.fillText(text, 2 * r + gap, 3)
  g.lineWidth = 12
  g.beginPath()
  const end = Math.PI * 1.55
  g.arc(r, 0, r, -0.35, end)
  g.stroke()
  const ex = r + r * Math.cos(end), ey = r * Math.sin(end), k = r * 0.5
  g.beginPath()
  g.moveTo(ex - k * 0.75, ey - k * 0.85)
  g.lineTo(ex + k * 0.15, ey + 1)
  g.lineTo(ex - k * 0.85, ey + k * 0.75)
  g.stroke()
}

function drawShadow(g, w, h) {
  // only the blurred shadow lands on the canvas, the shape itself is off it
  g.shadowColor = '#000'
  g.shadowBlur = 26
  g.shadowOffsetX = w * 2
  g.translate(-w * 2, 0)
  tear(g, w, h, PAD + 4, 11, 8)
  g.fill()
}

export class Paper {
  constructor(anisotropy) {
    this.group = new THREE.Group()
    this.group.rotation.y = 0.045
    const add = (map, geometry, settings) => {
      map.anisotropy = anisotropy
      const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({
        map, transparent: true, depthWrite: false, roughness: 1, envMapIntensity: 0.4, ...settings,
      }))
      this.group.add(mesh)
      return mesh
    }
    const flat = new THREE.PlaneGeometry(1, RATIO).rotateX(-Math.PI / 2)
    this.shadow = add(sheet(drawShadow), flat, { polygonOffset: true, polygonOffsetFactor: -2 })
    this.shadow.renderOrder = 1

    // not quite flat: a soft wave, and the near right corner has let go of the table
    const bent = new THREE.PlaneGeometry(1, RATIO, 32, 12).rotateX(-Math.PI / 2)
    const p = bent.attributes.position
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i) / RATIO
      const corner = Math.max(0, x + z - 0.55)
      p.setY(i, 0.008 + 0.005 * Math.sin(x * 7 + 1) + corner * corner * 0.3)
    }
    bent.computeVertexNormals()
    // the lamp barely reaches the corner; a little glow keeps the paper as warm as the cards
    const print = sheet(drawPaper)
    this.sheet = add(print, bent, { emissive: 0xffe9c8, emissiveMap: print, emissiveIntensity: 0.22 })
    this.sheet.renderOrder = 2
    this.sheet.receiveShadow = true

    this.lift = this.target = 0
    this.pose()
  }

  /** -1 pressed to the table, 0 lying, 1 raised by a hovering mouse. */
  pose() {
    const up = 1 + this.lift
    this.sheet.scale.setScalar(1 + this.lift * 0.025)
    this.shadow.position.set(0.004 + up * 0.007, 0.001, -0.002 - up * 0.004)
    this.shadow.material.opacity = 0.62 - up * 0.1
  }

  /** True while it is still moving. */
  step(dt, still) {
    if (this.lift === this.target) return false
    this.lift += (this.target - this.lift) * (still ? 1 : 1 - Math.exp(-dt * 26))
    if (Math.abs(this.target - this.lift) < 0.01) this.lift = this.target
    this.pose()
    return true
  }

  place(x, z, width) {
    this.group.position.set(x, 0, z)
    this.group.scale.setScalar(width)
  }

  /** Is this point of the table on the scrap? `reach` widens it for fingers. */
  contains(x, z, reach = 0) {
    const { position: p, rotation, scale } = this.group
    const dx = x - p.x, dz = z - p.z, cos = Math.cos(rotation.y), sin = Math.sin(rotation.y)
    return Math.abs(dx * cos - dz * sin) < scale.x / 2 + reach && Math.abs(dx * sin + dz * cos) < (scale.x * RATIO) / 2 + reach
  }
}
