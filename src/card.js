import * as THREE from 'three'
import { isPhone } from './phone.js'

export const W = 1
export const H = 1.4286
export const THICK = 0.0075
export const GAP = 0.0092 // height each card adds to a pile
export const RADIUS = isPhone() ? 0.076 : 0.055
const R = RADIUS
const CORNER_START = 0.42
const DIAGONAL = Math.hypot(W, H)

export const reduced = matchMedia('(prefers-reduced-motion: reduce)')
const calm = () => (reduced.matches ? 0.2 : 1)
const rnd = (a, b) => a + Math.random() * (b - a)
const sign = () => (Math.random() < 0.5 ? -1 : 1)
const clamp = (v, a, b) => Math.min(b, Math.max(a, v))

// ---------- shared rounded grid: columns are squeezed in the corner rows ----------
const NX = 15
const ys = []
for (let i = 0; i <= 5; i++) ys.push(R * (1 - Math.cos((i / 5) * Math.PI * 0.5)))
for (let i = 1; i < 16; i++) ys.push(R + ((H - 2 * R) * i) / 16)
for (let i = 5; i >= 0; i--) ys.push(H - ys[i])
const NY = ys.length
const N = NX * NY
const gx = new Float32Array(N)
const gy = new Float32Array(N)
const uv = new Float32Array(N * 2)
for (let j = 0; j < NY; j++) {
  const d = Math.max(0, R - Math.min(ys[j], H - ys[j]))
  const half = W / 2 - R + Math.sqrt(Math.max(0, R * R - d * d))
  for (let i = 0; i < NX; i++) {
    const n = j * NX + i
    gx[n] = ((i / (NX - 1)) * 2 - 1) * half
    gy[n] = ys[j] - H / 2
    uv[n * 2] = gx[n] / W + 0.5
    uv[n * 2 + 1] = gy[n] / H + 0.5
  }
}
const rim = []
for (let i = 0; i < NX; i++) rim.push(i)
for (let j = 1; j < NY; j++) rim.push(j * NX + NX - 1)
for (let i = NX - 2; i >= 0; i--) rim.push((NY - 1) * NX + i)
for (let j = NY - 2; j > 0; j--) rim.push(j * NX)
const M = rim.length
const TOTAL = N * 2 + M * 2

const index = []
for (let j = 0; j < NY - 1; j++)
  for (let i = 0; i < NX - 1; i++) {
    const a = j * NX + i, b = a + 1, c = a + NX, d = c + 1
    index.push(a, b, d, a, d, c)
  }
const faceCount = index.length
for (let i = 0; i < faceCount; i += 3) index.push(index[i] + N, index[i + 2] + N, index[i + 1] + N)
for (let i = 0; i < M; i++) {
  const a = N * 2 + i, b = N * 2 + ((i + 1) % M)
  index.push(a, a + M, b, b, a + M, b + M)
}
const indexAttr = new THREE.BufferAttribute(new Uint16Array(index), 1)
const uvAll = new Float32Array(TOTAL * 2)
uvAll.set(uv, 0)
for (let n = 0; n < N; n++) {
  uvAll[(N + n) * 2] = 1 - uv[n * 2]
  uvAll[(N + n) * 2 + 1] = uv[n * 2 + 1]
}
const uvAttr = new THREE.BufferAttribute(uvAll, 2)

// scratch
const px = new Float32Array(N), py = new Float32Array(N), pz = new Float32Array(N)

// ---------- matte paper with one soft, pale light that drifts over a moving card ----------
function sheen(shader) {
  shader.uniforms.uShine = this.userData.shine
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nuniform float uShine;')
    .replace(
      '#include <opaque_fragment>',
      `{
        vec3 r = reflect( -normalize( vViewPosition ), normalize( normal ) );
        float flow = r.x * 2.6 + r.y * 2.0 + ( vMapUv.x - vMapUv.y ) * 0.9;
        float glow = 0.5 + 0.5 * sin( flow * 2.4 );
        outgoingLight = mix( outgoingLight, vec3( 1.0, 0.985, 0.955 ), uShine * ( 0.05 + 0.27 * glow * glow ) );
      }
      #include <opaque_fragment>`,
    )
}
const stock = (map) => {
  const m = new THREE.MeshStandardMaterial({ map, color: 0xf4f2ee, roughness: 0.78, envMapIntensity: 0.8 })
  m.userData.shine = { value: 0 }
  m.onBeforeCompile = sheen
  return m
}
/** Under the warm lamp the paper turns yellowish; phones cancel that to match the mock-up. */
const TINT = { true: new THREE.Color(0.93, 1, 1.13), false: new THREE.Color(0xf4f2ee) }
const edgeMaterial = new THREE.MeshStandardMaterial({ color: 0xcdbfa6, roughness: 0.8, side: THREE.DoubleSide })

// ---------- springs ----------
const KEYS = ['x', 'y', 'z', 'yaw', 'tx', 'tz', 'phi', 'a', 'b', 'c', 'k0', 'k1', 'k2', 'k3']
const BEND = KEYS.slice(7)
const FORM = KEYS.slice(3) // what the shape of the sheet depends on; the rest only moves it
// parts of the mesh: a card at rest shows one side, one deep in a pile only its edge
const PARTS = {
  all: [[0, 0], [1, 1], [2, 2]],
  face: [[0, 0], [2, 2]],
  back: [[1, 1], [2, 2]],
  edge: [[2, 2]],
}
for (const k in PARTS) PARTS[k] = PARTS[k].map(([part, materialIndex]) =>
  ({ start: faceCount * part, count: part === 2 ? M * 6 : faceCount, materialIndex }))
const ARC = 0.085 // how much rising or sinking bends a card
const ARC_MAX = 0.3

export class Card {
  constructor(id, face, back, phone) {
    this.id = id
    this.v = Object.fromEntries(KEYS.map((k) => [k, 0])) // value
    this.s = Object.fromEntries(KEYS.map((k) => [k, 0])) // speed
    this.t = Object.fromEntries(KEYS.map((k) => [k, 0])) // target
    this.v.phi = this.t.phi = Math.PI
    this.home = { x: 0, z: 0, layer: 0, faceUp: false }
    this.from = this.home
    this.pack = [this]
    this.packOff = 0
    this.packMid = 0
    this.block = null // packet it travels in, see block.js
    this.led = false // moved by the packet's lead, not by its own springs
    this.mode = 'rest' // rest | held | fly | land
    this.wait = 0
    this.lift = 0 // how far the card is drawn above its spring height
    this.push = 0 // the part of that owed to cards underneath
    this.points = new Float32Array(35 * 3)
    this.sampled = -1
    this.shine = 0
    this.hover = 0
    this.launch = { x: 0, z: 0, y: 0 }
    this.glide = 0 // thrown: how quickly the throw dies down
    this.arc = null
    this.awake = true

    const g = new THREE.BufferGeometry()
    this.pos = new THREE.BufferAttribute(new Float32Array(TOTAL * 3), 3).setUsage(THREE.DynamicDrawUsage)
    this.nor = new THREE.BufferAttribute(new Float32Array(TOTAL * 3), 3).setUsage(THREE.DynamicDrawUsage)
    g.setAttribute('position', this.pos)
    g.setAttribute('normal', this.nor)
    g.setAttribute('uv', uvAttr)
    g.setIndex(indexAttr)
    g.groups = PARTS.all
    this.formed = null // the shape now in the buffers, see shape()
    this.low = 0
    this.materials = [stock(face), stock(back)]
    this.dress(face, back, phone)
    this.mesh = new THREE.Mesh(g, [...this.materials, edgeMaterial])
    this.mesh.castShadow = this.mesh.receiveShadow = true
    this.mesh.frustumCulled = false
  }

  dress(face, back, phone) {
    this.materials.forEach((m, i) => {
      m.map = i ? back : face
      m.color.copy(TINT[phone])
    })
  }

  /** Where it belongs right now: until its turn comes, still the old place. */
  get spot() {
    return this.wait > 0 ? this.from : this.home
  }

  get restY() {
    return THICK / 2 + 0.002 + this.spot.layer * GAP
  }

  /** Set by the game: called when a card sets off across the table */
  static onMove = () => {}

  /** A fresh, never repeating way for fingers to flex the card. */
  static randomFlex(packSize = 1) {
    const amp = calm() / (packSize > 1 ? 1 + packSize * 0.35 : 1)
    const angle = rnd(0, Math.PI)
    const k = -rnd(0.05, 0.12) * amp // held by the middle, the edges hang a little
    const flex = {
      a: k * Math.cos(angle) ** 2,
      b: k * Math.cos(angle) * Math.sin(angle),
      c: k * Math.sin(angle) ** 2,
      k0: 0, k1: 0, k2: 0, k3: 0,
      tx: rnd(0.02, 0.07) * sign() * amp,
      tz: rnd(0.02, 0.09) * sign() * amp,
      yaw: rnd(-0.045, 0.045) * amp,
    }
    // the way it bows while going up or down: mostly along its length, never quite straight
    const lean = Math.PI / 2 + rnd(-0.55, 0.55), bow = rnd(0.75, 1.15) * amp
    flex.arc = { a: bow * Math.cos(lean) ** 2, b: bow * Math.cos(lean) * Math.sin(lean), c: bow * Math.sin(lean) ** 2 }
    if (packSize === 1) flex['k' + Math.floor(rnd(0, 4))] = rnd(0.2, 0.55) * amp
    return flex
  }

  flex({ arc = null, ...f }) {
    this.arc = arc
    Object.assign(this.t, f)
  }

  /**
   * Go to a place on the table. Interruptible: speed carries over.
   * With `glide` the card is thrown: fastest at first, then slowing down all the way.
   */
  send(home, { wait = 0, flex = Card.randomFlex(), slide = false, glide = 0 } = {}) {
    this.from = this.spot
    this.home = home
    this.wait = wait
    this.pending = { flex, slide, glide }
    this.awake = true
    if (!wait) this.depart()
  }

  depart() {
    const { flex, slide, glide } = this.pending
    this.pending = null
    this.mode = slide ? 'land' : 'fly'
    this.launch = { x: this.v.x, z: this.v.z, y: this.v.y }
    this.t.x = this.home.x + rnd(-0.008, 0.008)
    this.t.z = this.home.z + rnd(-0.008, 0.008)
    // on a long way the card is turned over above its own place, clear of the others
    const way = Math.hypot(this.t.x - this.v.x, this.t.z - this.v.z)
    if ((this.block && !this.block.ribbon) || way < 1.3) this.t.phi = this.home.faceUp ? 0 : Math.PI
    if (slide) this.t.y = this.restY
    else {
      this.flex(flex)
      Card.onMove(this)
    }
    this.glide = glide
    if (glide) for (const k of ['x', 'z', 'yaw']) this.s[k] = (this.t[k] - this.v[k]) * glide
  }

  step(dt) {
    if (this.wait > 0 && !this.led) {
      this.wait -= dt
      if (this.wait <= 0) {
        this.wait = 0
        this.depart()
      }
    }
    const { v, s, t } = this
    if (this.mode === 'fly') {
      const dist = Math.hypot(t.x - v.x, t.z - v.z)
      t.y = this.restY + Math.min(0.85, dist * 0.42)
      if (dist < 0.25) t.phi = this.spot.faceUp ? 0 : Math.PI
      const turning = Math.abs(t.phi - v.phi) > 0.5
      if (dist < 0.12 && v.y - this.restY < 0.12 && !turning) this.mode = 'land'
    }
    if (this.mode === 'land' || this.mode === 'rest') {
      for (const k of BEND) t[k] = 0
      t.tx = t.tz = 0
      if (this.mode === 'land') {
        t.y = this.restY
        this.restYaw = this.restYaw ?? this.home.yaw ?? rnd(-0.012, 0.012)
        t.yaw = this.restYaw
      }
      if (this.hover) t['k' + this.hoverCorner] = 0.15 * calm()
    } else this.restYaw = null

    const landing = this.mode === 'land' || this.mode === 'rest'
    // edges trail behind the hand: they hang on the way up and stay up on the way down
    const bow = this.arc && !this.block?.ribbon ? clamp(-s.y * ARC, -ARC_MAX, ARC_MAX) : 0
    const steps = Math.ceil(dt / 0.005)
    const h = dt / steps
    for (let i = 0; i < steps; i++)
      for (const k of KEYS) {
        if (this.mode === 'held' && (k === 'x' || k === 'z')) continue
        let w = 15, z = 1
        if (k === 'phi') w = this.block ? 20 : 14
        else if (k === 'y') w = 17
        else if (k === 'tx' || k === 'tz') { w = landing ? 15 : 12; z = landing ? 0.95 : 0.85 }
        else if (k === 'yaw') w = 12
        else if (k !== 'x' && k !== 'z') { w = landing ? 15 : 17; z = landing ? 0.7 : 0.85 }
        if (landing && (k === 'a' || k === 'b' || k === 'c')) { w = 13; z = 0.85 }
        if (this.glide && (k === 'x' || k === 'z' || k === 'yaw')) w = this.glide
        if (reduced.matches) z = 1
        const goal = bow && k in this.arc ? t[k] + bow * this.arc[k] : t[k]
        s[k] += (w * w * (goal - v[k]) - 2 * z * w * s[k]) * h
        v[k] += s[k] * h
      }

    const flexed = Math.abs(v.a) + Math.abs(v.c) + Math.abs(v.b)
    const want = clamp((v.y - this.restY) * 2.2 + flexed * 5 + this.hover * 0.55, 0, 1)
    this.shine += (want - this.shine) * (1 - Math.exp(-dt * (want > this.shine ? 14 : 5)))

    if (landing && !this.hover) {
      let still = this.shine < 0.004 && this.push === 0 && !this.wait
      for (const k of KEYS) if (Math.abs(t[k] - v[k]) > 0.0006 || Math.abs(s[k]) > 0.004) still = false
      if (still) {
        for (const k of KEYS) { v[k] = t[k]; s[k] = 0 }
        this.shine = this.lift = 0
        this.mode = 'rest'
        if (!this.block) {
          this.pack = [this]
          this.packOff = this.packMid = 0
        }
        this.awake = false
      }
    }
  }

  /** Height of the bent sheet at a point of the card, on top of v.y. */
  bend(gx, y) {
    const { v } = this
    const x = gx * Math.cos(v.phi), Y = y - this.packOff + this.packMid
    const p = (x * W + y * H) / DIAGONAL, q = (x * W - y * H) / DIAGONAL
    let corner = 0
    if (p > CORNER_START) corner = v.k0 * (p - CORNER_START) ** 2
    else if (p < -CORNER_START) corner = v.k3 * (p + CORNER_START) ** 2
    if (q > CORNER_START) corner += v.k2 * (q - CORNER_START) ** 2
    else if (q < -CORNER_START) corner += v.k1 * (q + CORNER_START) ** 2
    return v.a * x * x + 2 * v.b * x * Y + v.c * Y * Y + corner + gx * Math.sin(v.phi) + x * v.tz + (y - this.packOff) * v.tx
  }

  /** Height of the card over a point of the table, or null beside it. */
  heightAt(X, Z) {
    const { v } = this
    const dx = X - v.x, dz = v.z - Z, cy = Math.cos(v.yaw), sy = Math.sin(v.yaw)
    const y = dz * cy - dx * sy
    if (Math.abs(y) > H / 2) return null
    const gx = (dx * cy + dz * sy) / Math.cos(v.phi)
    return Math.abs(gx) > W / 2 ? null : v.y + this.bend(gx, y)
  }

  /** Points of the card as x, z, height; worked out once a frame. */
  samples(frame) {
    if (this.sampled === frame) return this.points
    this.sampled = frame
    const { v, points } = this
    const cf = Math.cos(v.phi), cy = Math.cos(v.yaw), sy = Math.sin(v.yaw)
    let n = 0
    for (let j = 0; j < 7; j++)
      for (let i = 0; i < 5; i++) {
        const gx = (i / 4 - 0.5) * W * 0.98, y = (j / 6 - 0.5) * H * 0.98, x = gx * cf
        points[n++] = v.x + x * cy - y * sy
        points[n++] = v.z - (x * sy + y * cy)
        points[n++] = v.y + this.bend(gx, y)
      }
    return points
  }

  /** Bend the sheet; returns how far it must rise so nothing sinks below what's under it. */
  shape() {
    if (!this.isFormed()) this.form()
    return this.sink()
  }

  /** Most frames only move a card; then its mesh can stay as it is. */
  isFormed() {
    const { v, formed } = this
    let same = !!formed && formed.off === this.packOff && formed.mid === this.packMid
    if (same) for (const k of FORM) if (Math.abs(v[k] - formed[k]) > 1e-5) { same = false; break }
    if (!same) {
      this.formed = { off: this.packOff, mid: this.packMid }
      for (const k of FORM) this.formed[k] = v[k]
    }
    return same
  }

  form() {
    const { v } = this
    const cf = Math.cos(v.phi), sf = Math.sin(v.phi)
    const cy = Math.cos(v.yaw), sy = Math.sin(v.yaw)
    const corners = [[1, 1, v.k0], [-1, 1, v.k1], [1, -1, v.k2], [-1, -1, v.k3]]
    const len = Math.hypot(W, H)
    let min = Infinity
    for (let n = 0; n < N; n++) {
      const x = gx[n] * cf
      const y = gy[n]
      const Y = y - this.packOff + this.packMid
      let h = v.a * x * x + 2 * v.b * x * Y + v.c * Y * Y
      for (const [ux, uy, k] of corners) {
        if (k === 0) continue
        const d = (ux * x * W + uy * y * H) / len - CORNER_START
        if (d > 0) h += k * d * d
      }
      h += gx[n] * sf + x * v.tz + (y - this.packOff) * v.tx
      if (h < min) min = h
      px[n] = x * cy - y * sy
      pz[n] = -(x * sy + y * cy)
      py[n] = h
    }
    const P = this.pos.array, Q = this.nor.array
    for (let j = 0; j < NY; j++)
      for (let i = 0; i < NX; i++) {
        const n = j * NX + i
        const l = i ? n - 1 : n, r = i < NX - 1 ? n + 1 : n
        const d = j ? n - NX : n, u = j < NY - 1 ? n + NX : n
        const ax = px[r] - px[l], ay = py[r] - py[l], az = pz[r] - pz[l]
        const bx = px[u] - px[d], by = py[u] - py[d], bz = pz[u] - pz[d]
        let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx
        const m = 1 / (Math.hypot(nx, ny, nz) || 1)
        nx *= m; ny *= m; nz *= m
        const e = THICK / 2, f = n * 3, b = (n + N) * 3
        P[f] = px[n] + nx * e; P[f + 1] = py[n] + ny * e; P[f + 2] = pz[n] + nz * e
        P[b] = px[n] - nx * e; P[b + 1] = py[n] - ny * e; P[b + 2] = pz[n] - nz * e
        Q[f] = nx; Q[f + 1] = ny; Q[f + 2] = nz
        Q[b] = -nx; Q[b + 1] = -ny; Q[b + 2] = -nz
      }
    for (let i = 0; i < M; i++) {
      const n = rim[i], a = (N * 2 + i) * 3, b = a + M * 3
      const m = 1 / (Math.hypot(px[n], pz[n]) || 1)
      for (let c = 0; c < 3; c++) {
        P[a + c] = P[n * 3 + c]
        P[b + c] = P[(n + N) * 3 + c]
        Q[a + c] = Q[b + c] = c === 1 ? 0 : (c ? pz[n] : px[n]) * m
      }
    }
    this.pos.needsUpdate = this.nor.needsUpdate = true
    this.low = min
  }

  /** How far the sheet as it is now would sink below what it lies on. */
  sink() {
    const { v } = this
    if (this.led && !this.wait) return 0
    let floor = THICK / 2 + 0.002
    if (this.mode !== 'held') {
      if (Math.hypot(v.x - this.t.x, v.z - this.t.z) < 0.5) floor = this.restY
      else if (Math.hypot(v.x - this.launch.x, v.z - this.launch.z) < 0.8) floor = this.launch.y
    }
    return Math.max(0, floor - (v.y + this.low))
  }

  /** Leave out what can't be seen. */
  trim(buried) {
    this.mesh.geometry.groups = this.awake ? PARTS.all : buried ? PARTS.edge : this.v.phi < 1 ? PARTS.face : PARTS.back
    // the cards above it already cast the pile's shadow; soft shadows draw receivers too
    this.mesh.castShadow = this.mesh.receiveShadow = this.awake || !buried
  }

  place() {
    this.mesh.position.set(this.v.x, this.v.y + this.lift, this.v.z)
    for (const m of this.materials) m.userData.shine.value = this.shine
  }

  /** Is the table-plane point (at this card's height) inside the card? */
  contains(x, z, slop = 0) {
    const dx = x - this.v.x, dz = -(z - this.v.z)
    const c = Math.cos(this.v.yaw), s = Math.sin(this.v.yaw)
    this.localX = dx * c + dz * s
    this.localY = -dx * s + dz * c
    return Math.abs(this.localX) < W / 2 + slop && Math.abs(this.localY) < H / 2 + slop
  }
}
