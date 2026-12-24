// Paper confetti from two poppers in the lower corners, on its own canvas over the table.

const COLOURS = ['#e9b949', '#f3efe2', '#d03a28', '#3f7fc1', '#f08a5d']
// the suits of the restart card in index.html, in a 24 px box
const SUITS = [
  'M12 1.5C15 6 22 9.5 22 14.6A4.9 4.9 0 0 1 13.4 17.8L14.2 22.5H9.8L10.6 17.8A4.9 4.9 0 0 1 2 14.6C2 9.5 9 6 12 1.5Z',
  'M12 21.5C9 17 2 13.5 2 8A5.3 5.3 0 0 1 12 5.6A5.3 5.3 0 0 1 22 8C22 13.5 15 17 12 21.5Z',
  'M12 1.6A5 5 0 0 1 16.1 9.5A5 5 0 1 1 13.3 17.2L14.2 22.5H9.8L10.7 17.2A5 5 0 1 1 7.9 9.5A5 5 0 0 1 12 1.6Z',
  'M12 1.5C14 5.5 17 9 20 12C17 15 14 18.5 12 22.5C10 18.5 7 15 4 12C7 9 10 5.5 12 1.5Z',
]
const DRAG = 2 // of the air, per second
const FALL = 0.3 // how fast paper sinks, in screen heights per second
const STILL = 2.4 // seconds the confetti stays when motion is reduced

const between = (a, b) => a + Math.random() * (b - a)
const pick = (list) => list[Math.floor(Math.random() * list.length)]

export class Confetti {
  constructor(canvas) {
    this.canvas = canvas
    this.g = canvas.getContext('2d')
    this.pieces = []
  }

  fit() {
    const { canvas } = this
    const dpr = Math.min(devicePixelRatio, 2)
    this.width = canvas.clientWidth
    this.height = canvas.clientHeight
    const w = Math.round(this.width * dpr), h = Math.round(this.height * dpr)
    if (canvas.width !== w || canvas.height !== h) Object.assign(canvas, { width: w, height: h })
    this.g.setTransform(dpr, 0, 0, dpr, 0, 0)
  }

  piece() {
    return {
      size: between(8, 14) * (this.width < 600 ? 0.8 : 1),
      ratio: between(0.45, 0.8),
      suit: Math.random() < 0.3 ? new Path2D(pick(SUITS)) : null,
      colour: pick(COLOURS),
      angle: between(0, 6.28), spin: between(-4, 4),
      flip: between(0, 6.28), tumble: between(5, 12),
      sway: between(0, 6.28), swing: between(15, 45),
      fall: between(0.75, 1.3),
      vx: 0, vy: 0, age: 0,
    }
  }

  /** One pop from each side. */
  burst() {
    this.fit()
    const { width, height } = this
    const count = Math.max(45, Math.min(110, Math.round(width / 13)))
    for (const side of [0, 1])
      for (let i = 0; i < count; i++) {
        const inward = side ? -1 : 1
        this.pieces.push({
          ...this.piece(),
          x: side * width, y: height * 0.96,
          // air drag stops a piece after speed / DRAG
          vx: inward * width * between(0.02, 0.72) * DRAG,
          vy: -height * between(1.1, 2.7),
        })
      }
  }

  /** For reduced motion: confetti that lies in view and fades, without flying. */
  scatter() {
    this.fit()
    for (let i = 0; i < 70; i++)
      this.pieces.push({ ...this.piece(), x: between(0, this.width), y: between(0, this.height), flip: 0, still: true })
  }

  step(dt) {
    if (!this.pieces.length) return
    this.fit()
    const { g, width, height } = this
    g.clearRect(0, 0, width, height)
    const slow = Math.exp(-DRAG * dt)
    this.pieces = this.pieces.filter((p) => {
      p.age += dt
      if (p.still) return p.age < STILL
      const sink = FALL * p.fall * height
      p.vx *= slow
      p.vy = sink + (p.vy - sink) * slow
      p.sway += dt * 3
      p.x += (p.vx + Math.sin(p.sway) * p.swing) * dt
      p.y += p.vy * dt
      p.angle += p.spin * dt
      p.flip += p.tumble * dt
      return p.y < height + 20 || p.vy < 0
    })
    for (const p of this.pieces) this.draw(p)
    // nothing left: give the memory back
    if (!this.pieces.length) this.canvas.width = this.canvas.height = 0
  }

  draw(p) {
    const { g } = this
    const turn = Math.cos(p.flip)
    g.save()
    g.translate(p.x, p.y)
    g.rotate(p.angle)
    g.scale(1, turn)
    if (p.still) g.globalAlpha = Math.max(0, Math.min(1, p.age / 0.3, (STILL - p.age) / 0.5))
    g.fillStyle = p.colour
    const shape = () => {
      if (!p.suit) return g.fillRect(-p.size / 2, (-p.size * p.ratio) / 2, p.size, p.size * p.ratio)
      g.save()
      g.scale(p.size / 17, p.size / 17)
      g.translate(-12, -12)
      g.fill(p.suit)
      g.restore()
    }
    shape()
    // the side turned away from the lamp
    if (turn < 0) {
      g.fillStyle = 'rgba(0, 22, 11, 0.28)'
      shape()
    }
    g.restore()
  }
}
