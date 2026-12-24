import * as THREE from 'three'

// The restart button: the near right corner of the cloth is a little raised.
// Pulled towards the middle of the table it folds over, and a restart arrow is
// embroidered on its underside.
//
// Local space: the origin is the corner of the window, one unit is the width of
// the DOM button. x runs along the fold (level for the sign), z points from
// the fold into the corner. `fold` is the distance from the corner to the line
// where the cloth leaves the table.
export const REST = 0.56, HOVER = 0.63
export const OPEN = 1.08 // the sign is in full view; let go from here on and the game restarts
const FAR = 1.25 // beyond this the cloth resists
const R = 0.105 // radius of the fold
const TURN = 3.03 // a bit less than half a turn: the flap stays springy
const RAISED = 2.45 // at rest the corner still stands up from the table
const STIFFNESS = 210, DAMPING = 23 // settles with one small overshoot, as cloth does

const ROWS = 72, COLS = 28
const RINGS = 20, SOFT = 0.56 // the shadow around the flap: steps and width of its fade
const WOOD = { w: 3, h: 1.5, px: 600 }
const TABLE = { w: 4, up: 2.1, down: 1.3, px: 400 } // the wood on a phone, measured from the corner
const BOARDS = 2 // the wood is laid this many times, mirrored, to reach across a tablet
const PRINT = { w: 1.5, h: 0.75, px: 800 } // measured from the tip of the cloth

/** How far the cloth is bent over at a given fold. */
const turn = (fold) => RAISED + (TURN - RAISED) * THREE.MathUtils.smoothstep(fold, REST, 0.9)

/** From the window corner to the tip of the cloth, seen from above. */
function tip(fold) {
  const t = turn(fold), angle = Math.min(t, fold / R)
  return fold - R * Math.sin(angle) - Math.cos(t) * Math.max(0, fold - R * t)
}

/** The fold that brings the tip to this distance. */
function foldFor(distance) {
  let lo = 0, hi = 4
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2
    if (tip(mid) < distance) lo = mid
    else hi = mid
  }
  return hi
}

/** Repeatable randomness, so the scratches are the same every time. */
function dice(seed) {
  return () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646
}

function texture(w, h, draw) {
  const c = document.createElement('canvas')
  c.width = Math.round(w)
  c.height = Math.round(h)
  draw(c.getContext('2d'), c.width, c.height)
  const map = new THREE.CanvasTexture(c)
  map.colorSpace = THREE.SRGBColorSpace
  return map
}

/** A restart arrow cut like a serif letter: a pointed tail swelling into a broad stroke, every corner sharp. */
function restartSign(x, y, r) {
  const START = 0.55, SWEEP = 5, STEPS = 80 // clockwise from the tail to the head, in radians
  const sign = new Path2D()
  const at = (angle, radius) => [x + Math.cos(angle) * radius, y + Math.sin(angle) * radius]
  const side = (i, out) => {
    const t = i / STEPS
    sign.lineTo(...at(START + SWEEP * t, r + out * r * 0.17 * Math.sin((t * Math.PI) / 2) ** 0.8))
  }
  for (let i = 0; i <= STEPS; i++) side(i, 1)
  const end = START + SWEEP
  sign.lineTo(...at(end, r * 1.52))
  sign.lineTo(...at(end + 0.78, r * 1.06))
  sign.lineTo(...at(end, r * 0.48))
  for (let i = STEPS; i >= 0; i--) side(i, -1)
  sign.closePath()
  return sign
}

/** Satin stitch: the sign is filled with slanted threads, a little raised above the cloth. */
function drawSign(g, w) {
  const { px } = PRINT, rnd = dice(23)
  const sign = restartSign(w / 2, 0.45 * px, 0.15 * px)
  g.lineJoin = 'miter'
  g.fillStyle = g.strokeStyle = '#f6e7bd'
  g.lineWidth = 0.007 * px
  g.fill(sign)
  g.stroke(sign)
  g.globalCompositeOperation = 'source-atop'
  for (let x = -w; x < w * 2; x += 4.6) {
    g.strokeStyle = `rgba(112,74,24,${0.22 + rnd() * 0.3})`
    g.lineWidth = 1 + rnd() * 0.8
    g.beginPath()
    g.moveTo(x, 0)
    g.lineTo(x + PRINT.h * px * 0.55, PRINT.h * px)
    g.stroke()
  }
  // the threads press into the cloth around them
  g.globalCompositeOperation = 'destination-over'
  g.shadowColor = 'rgba(0,26,12,.75)'
  g.shadowBlur = 7
  g.shadowOffsetY = 4
  g.fillStyle = '#3a4a26'
  g.fill(sign)
}

/** Boards at `angle` to the sheet, so that on the table they always run straight across. */
function drawWood(g, w, h, angle) {
  const rnd = dice(17)
  g.fillStyle = '#6d4022'
  g.fillRect(0, 0, w, h)
  g.save()
  g.translate(w / 2, h / 2)
  g.rotate(angle)
  const reach = w * 0.8
  const bend = (x, y) => Math.sin(x / 210 + y / 260) * 13 + Math.sin(x / 83 + y / 90) * 3
  const line = (y, x0, x1) => {
    g.beginPath()
    for (let x = x0; x <= x1 + 12; x += 12) g.lineTo(x, y + bend(x, y))
    g.stroke()
  }
  for (let y = -reach; y < reach; y += 4 + rnd() * 15) {
    g.strokeStyle = rnd() < 0.6 ? `rgba(44,20,7,${0.08 + rnd() * 0.26})` : `rgba(214,148,88,${0.05 + rnd() * 0.15})`
    g.lineWidth = 1.5 + rnd() * 8
    line(y, -reach, reach)
  }
  for (let i = 0; i < 1500; i++) { // pores
    const x = (rnd() * 2 - 1) * reach, y = (rnd() * 2 - 1) * reach
    g.strokeStyle = `rgba(34,14,4,${0.12 + rnd() * 0.32})`
    g.lineWidth = 0.8 + rnd() * 1.5
    line(y, x, x + 10 + rnd() * 50)
  }
  g.restore()
}

function drawRollShade(g, w, h) {
  const fade = g.createLinearGradient(0, 0, 0, h)
  for (const [t, a] of [[0, 0.85], [0.4, 0.7], [0.6, 0.3], [0.8, 0.09], [1, 0]]) fade.addColorStop(t, `rgba(14,5,0,${a})`)
  g.fillStyle = fade
  g.fillRect(0, 0, w, h)
}

const woodMaterial = (print) =>
  new THREE.MeshStandardMaterial({ map: print, roughness: 0.75, envMapIntensity: 0.4, emissive: 0xffe2c0, emissiveMap: print, emissiveIntensity: 0.2 })

export class Corner {
  constructor(felt, anisotropy) {
    this.felt = felt
    this.group = new THREE.Group()
    this.group.rotation.y = Math.PI / 4
    // the flat cloth ends where the fold begins
    this.cut = new THREE.Plane(new THREE.Vector3(-1, 0, -1).normalize(), 1e3)
    // on a phone it also ends in a straight hem above the address bar
    this.hem = new THREE.Plane(new THREE.Vector3(0, 0, -1), 1e3)
    felt.clippingPlanes = [this.cut, this.hem]
    this.anisotropy = anisotropy
    // cards lying on the peeled cloth disappear inside the fold with it
    this.cardCut = new THREE.Plane(this.cut.normal.clone(), 1e3)

    const print = texture(WOOD.w * WOOD.px, WOOD.h * WOOD.px, (g, w, h) => drawWood(g, w, h, Math.PI / 4))
    print.anisotropy = anisotropy
    // the lamp barely reaches the corner, so the wood glows a little
    const wood = this.wood = new THREE.Mesh(
      new THREE.PlaneGeometry(WOOD.w, WOOD.h).rotateX(-Math.PI / 2).translate(0, -0.012, -WOOD.h / 2),
      woodMaterial(print),
    )
    wood.receiveShadow = true
    // the wood goes on past the window, for the moment a card is dragged there
    this.group.add(wood)

    const shade = (map, geometry, order) => {
      const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, toneMapped: false }))
      mesh.renderOrder = order
      this.group.add(mesh)
      return mesh
    }
    // under the roll the wood goes dark
    this.woodShade = shade(texture(8, 256, drawRollShade), new THREE.PlaneGeometry(3.4, R * 2.5).rotateX(-Math.PI / 2).translate(0, -0.008, R * 1.25), 1)
    // and the flap darkens the cloth right along its edge; the shape follows the flap
    this.feltShade = shade(null, new THREE.BufferGeometry(), 1)
    this.feltShade.material.color.set(0x00140a)
    this.feltShade.material.vertexColors = true
    this.feltShade.frustumCulled = false
    const edge = 2 * ROWS + COLS + 1, spots = edge * (RINGS + 1)
    this.feltShade.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(spots * 3), 3))
    this.feltShade.geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(spots * 4).fill(1), 4))
    const strip = []
    for (let i = 0; i < edge - 1; i++)
      for (let k = 0; k < RINGS; k++) {
        const a = i * (RINGS + 1) + k, b = a + RINGS + 1
        strip.push(a, b, a + 1, b, b + 1, a + 1)
      }
    this.feltShade.geometry.setIndex(strip)
    this.feltShade.material.side = THREE.DoubleSide

    this.cloth = new THREE.BufferGeometry()
    const count = (ROWS + 1) * (COLS + 1)
    this.cloth.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3))
    this.cloth.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2))
    const index = []
    for (let i = 0; i < ROWS; i++)
      for (let j = 0; j < COLS; j++) {
        const a = i * (COLS + 1) + j, b = a + COLS + 1
        index.push(a, b, a + 1, b, b + 1, a + 1)
      }
    this.cloth.setAttribute('uv1', new THREE.BufferAttribute(new Float32Array(count * 2), 2))
    this.cloth.setIndex(index)
    const face = felt.clone()
    face.clippingPlanes = null
    const back = face.clone()
    back.side = THREE.BackSide
    back.color.set(0x55b184) // the underside never saw the sun or the cards
    for (const material of [face, back]) {
      const mesh = new THREE.Mesh(this.cloth, material)
      mesh.frustumCulled = false
      mesh.castShadow = material === back
      mesh.receiveShadow = true
      this.group.add(mesh)
    }

    const threads = texture(PRINT.w * PRINT.px, PRINT.h * PRINT.px, drawSign)
    threads.anisotropy = anisotropy
    threads.channel = 1
    this.sign = new THREE.Mesh(this.cloth, new THREE.MeshStandardMaterial({
      map: threads, transparent: true, depthWrite: false, side: THREE.BackSide, roughness: 0.8, envMapIntensity: 0.4,
      emissive: 0xffe9b8, emissiveMap: threads, emissiveIntensity: 0,
      polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
    }))
    this.sign.frustumCulled = false
    this.sign.receiveShadow = true
    this.sign.renderOrder = 2
    this.group.add(this.sign)

    this.fold = this.target = REST
    this.speed = this.glow = 0
    this.grip = null // while held: from the finger to the tip of the cloth
  }

  /** Letting go now restarts the game. */
  get armed() {
    return this.grip !== null && this.fold >= OPEN
  }

  /** Height of the flap above the table, where the finger holds it. */
  get height() {
    return 2 * R * this.group.scale.x
  }

  /** Distance from the window corner along the diagonal, in local units. */
  along(x, z) {
    const { position: p, scale } = this.group
    return (p.x - x + p.z - z) / Math.SQRT2 / scale.x
  }

  grab(x, z) {
    this.grip = tip(this.fold) - this.along(x, z)
    this.target = this.fold
  }

  /** The tip stays under the finger, whatever part of the corner it holds. */
  pull(x, z) {
    const fold = foldFor(this.along(x, z) + this.grip)
    this.target = fold > FAR ? FAR + (fold - FAR) * 0.25 : Math.max(REST * 0.85, fold)
  }

  letGo(target) {
    this.grip = null
    this.target = target
  }

  /** A tap is not enough: the corner flutters to show that it can be pulled. */
  flutter() {
    this.speed = 5
  }

  pose() {
    const T = this.fold, bend = turn(T), { x: cx, z: cz } = this.group.position, size = this.group.scale.x
    // a hair of overlap, or the wood glints through the seam
    this.cut.constant = (cx + cz) / Math.SQRT2 - (T - 0.012) * size
    this.cardCut.constant = T > HOVER + 0.02 ? this.cut.constant : 1e3
    const p = this.cloth.attributes.position, { uv, uv1 } = this.cloth.attributes
    const last = T - 0.012 // scissors never leave a perfect point
    for (let i = 0, n = 0; i <= ROWS; i++) {
      const s = (i / ROWS) * last, half = T - s
      for (let j = 0; j <= COLS; j++, n++) {
        const u = ((j / COLS) * 2 - 1) * half
        const r = R * (1 + 0.1 * Math.sin(u * 4.2 + 0.7)) // cloth never rolls evenly
        const angle = Math.min(bend, s / r), rest = Math.max(0, s - r * bend)
        const z = r * Math.sin(angle) + Math.cos(bend) * rest
        const y = r * (1 - Math.cos(angle)) + Math.sin(bend) * rest + 0.012 * Math.sin(u * 9 + rest * 7) * Math.min(1, rest * 6)
        p.setXYZ(n, u, y, z - T)
        // the weave continues from the flat cloth, a 50 × 50 sheet around the origin
        const fz = s - T
        const x0 = cx + ((u + fz) / Math.SQRT2) * size, z0 = cz + ((fz - u) / Math.SQRT2) * size
        uv.setXY(n, x0 / 50 + 0.5, 0.5 - z0 / 50)
        uv1.setXY(n, u / PRINT.w + 0.5, 1 - half / PRINT.h)
      }
    }
    p.needsUpdate = uv.needsUpdate = uv1.needsUpdate = true
    this.cloth.computeVertexNormals()
    this.woodShade.position.z = -T
    if (this.hemShade) this.hemShade.position.x = 0.12 - T * Math.SQRT2
    this.woodShade.scale.x = this.table?.visible ? (T + 0.06) / 1.7 : 1 // 1.7 is half its length
    this.shadeFelt(T)
    // no scrap of the sign peeks out of the closed corner
    this.sign.material.opacity = THREE.MathUtils.smoothstep(T, HOVER, 0.85)
  }

  /** The shadow starts exactly where the eye sees the edge of the raised flap. */
  shadeFelt(T) {
    const { position: at, scale } = this.group, cloth = this.cloth.attributes.position
    const { position: p, color } = this.feltShade.geometry.attributes
    const dx = (this.eye.x - at.x) / scale.x, dz = (this.eye.z - at.z) / scale.x
    const ex = (dx - dz) / Math.SQRT2, ez = (dx + dz) / Math.SQRT2, ey = this.eye.y / scale.x
    // the lifted part, from the fold to the tip: a small flap throws a small shadow
    const mid = ROWS * (COLS + 1) + COLS / 2
    const lift = Math.max(0.001, -T - (ez + (cloth.getZ(mid) - ez) * (ey / (ey - cloth.getY(mid)))))
    const widest = SOFT * Math.min(1, 0.1 + lift)
    let n = 0
    const spot = (i, j, angle) => {
      const v = i * (COLS + 1) + j, far = ey / (ey - cloth.getY(v))
      const x = ex + (cloth.getX(v) - ex) * far, z = ez + (cloth.getZ(v) - ez) * far
      // it hugs the whole edge and narrows to nothing where the edge runs into the fold
      const along = THREE.MathUtils.clamp((-T - z) / lift, 0, 1), width = widest * along * (2 - along)
      const dark = 0.42 * THREE.MathUtils.smoothstep(-T - z, 0, 0.12)
      for (let k = 0; k <= RINGS; k++, n++) {
        const t = k / RINGS, out = width * (t - 0.55) // the darker half stays hidden under the flap
        const px = x + Math.sin(angle) * out, pz = z - Math.cos(angle) * out
        p.setXYZ(n, px, 0.004, pz)
        color.setW(n, dark * (1 - t) ** 2 * (1 + 2 * t))
      }
    }
    const side = Math.PI / 4
    for (let i = 0; i < ROWS; i++) spot(i, 0, -side)
    for (let j = 0; j <= COLS; j++) spot(ROWS, j, ((j / COLS) * 2 - 1) * side)
    for (let i = ROWS - 1; i >= 0; i--) spot(i, COLS, side)
    p.needsUpdate = color.needsUpdate = true
  }

  /** True while it is still moving. */
  step(dt, still) {
    const glow = this.armed ? 1 : 0
    if (this.fold === this.target && !this.speed && this.glow === glow) return false
    if (dt <= 0) return true
    if (this.grip !== null) {
      // held: exactly where the finger is, remembering the speed for the release
      const speed = THREE.MathUtils.clamp((this.target - this.fold) / dt, -9, 9)
      this.speed += (speed - this.speed) * (1 - Math.exp(-dt * 25))
      if (Math.abs(this.speed) < 0.01) this.speed = 0
      this.fold = this.target
    } else if (still) {
      this.fold = this.target
      this.speed = 0
    } else {
      this.speed += ((this.target - this.fold) * STIFFNESS - this.speed * DAMPING) * dt
      this.fold = Math.max(REST * 0.7, this.fold + this.speed * dt)
      if (Math.abs(this.target - this.fold) < 0.001 && Math.abs(this.speed) < 0.02) {
        this.fold = this.target
        this.speed = 0
      }
    }
    // the sign lights up at the moment the pull becomes enough
    this.glow += (glow - this.glow) * (1 - Math.exp(-dt * 22))
    if (Math.abs(glow - this.glow) < 0.01) this.glow = glow
    this.sign.material.emissiveIntensity = 0.05 + 0.5 * this.glow
    this.pose()
    return true
  }

  /** The table under the hem: one sheet of wood behind the corner and below the cloth. */
  makeTable() {
    const { up, down, px } = TABLE, h = up + down, w = TABLE.w * BOARDS
    const print = texture(TABLE.w * px, h * px, (g, cw, ch) => {
      g.scale(px / WOOD.px, px / WOOD.px)
      drawWood(g, (cw * WOOD.px) / px, (ch * WOOD.px) / px, 0)
    })
    print.anisotropy = this.anisotropy
    print.wrapS = THREE.MirroredRepeatWrapping
    print.repeat.x = BOARDS
    print.offset.x = 1 - (BOARDS % 2) // the piece at the corner is the unmirrored one
    const board = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h).rotateX(-Math.PI / 2).translate(-w / 2, -0.012, down - h / 2), woodMaterial(print))
    board.receiveShadow = true
    // the cloth lies on the wood: a narrow shadow along the hem, dying away where the fold begins
    const fade = texture(512, 64, (g, cw, ch) => {
      const ramp = g.createLinearGradient(0, 0, 0, ch)
      for (const [t, a] of [[0, 0.8], [0.12, 0.5], [0.4, 0.2], [0.7, 0.06], [1, 0]]) ramp.addColorStop(t, `rgba(14,5,0,${a})`)
      g.fillStyle = ramp
      g.fillRect(0, 0, cw, ch)
      g.globalCompositeOperation = 'destination-in'
      const end = g.createLinearGradient(cw * (1 - 0.28 / w), 0, cw, 0)
      for (const [t, a] of [[0, 1], [0.25, 0.85], [0.5, 0.5], [0.75, 0.15], [1, 0]]) end.addColorStop(t, `rgba(0,0,0,${a})`)
      g.fillStyle = end
      g.fillRect(0, 0, cw, ch)
    })
    const shade = this.hemShade = new THREE.Mesh(
      new THREE.PlaneGeometry(w, 0.12).rotateX(-Math.PI / 2).translate(-w / 2, -0.01, 0.06),
      new THREE.MeshBasicMaterial({ map: fade, transparent: true, depthWrite: false, toneMapped: false }))
    shade.renderOrder = 1
    // above a hem the shadow of the roll ends with the roll
    this.shortShade = texture(256, 256, (g, cw, ch) => {
      drawRollShade(g, cw, ch)
      g.globalCompositeOperation = 'destination-in'
      const end = g.createLinearGradient(0, 0, cw * 0.2, 0)
      for (const [t, a] of [[0, 0], [0.25, 0.1], [0.5, 0.45], [0.75, 0.85], [1, 1]]) end.addColorStop(t, `rgba(0,0,0,${a})`)
      g.fillStyle = end
      g.fillRect(0, 0, cw, ch)
    })
    this.longShade = this.woodShade.material.map
    this.table = new THREE.Group()
    this.table.add(board, shade)
    this.group.parent.add(this.table)
  }

  /** With a hem the cloth ends at the corner's height and the wood goes on below. */
  setHem(on) {
    if (on && !this.table) this.makeTable()
    if (this.table) this.table.visible = on
    this.wood.visible = !on
    if (this.table) this.woodShade.material.map = on ? this.shortShade : this.longShade
    this.hem.constant = on ? this.group.position.z : 1e3
    this.pose()
    if (!on) return
    this.table.position.copy(this.group.position)
    this.table.scale.copy(this.group.scale)
  }

  /** Puts it into the corner of the window, `size` long per unit and seen from `eye`. */
  place(x, z, size, eye) {
    this.eye = eye
    this.group.position.set(x, 0, z)
    this.group.scale.setScalar(size)
    this.pose()
  }

  /** Is this point of the table on the bare wood or the flap? `reach` widens it for fingers. */
  contains(x, z, reach = 0) {
    const { position: p, scale } = this.group
    const dx = p.x - x, dz = p.z - z
    return dx + dz < Math.SQRT2 * (this.fold * scale.x + reach) || Math.max(dx, dz) < (tip(this.fold) / Math.SQRT2) * scale.x + reach
  }

  /** How far down the table a card may reach if its right side is at x. */
  floor(x) {
    const { position: p, scale } = this.group
    const dx = p.x - x, flap = (tip(HOVER) / Math.SQRT2) * scale.x
    return p.z - (dx < flap ? flap : Math.max(0, Math.SQRT2 * HOVER * scale.x - dx))
  }
}
