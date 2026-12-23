import * as THREE from 'three'
import { W, H, RADIUS } from './card.js'
import { Corner } from './corner.js'
import { TOP, cardWidth } from './phone.js'

const CREAM = '#efe6c4'

function canvas(w, h, draw) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  draw(c.getContext('2d'), w, h)
  return c
}

function feltTexture() {
  return canvas(512, 512, (g, s) => {
    g.fillStyle = '#808080'
    g.fillRect(0, 0, s, s)
    // short crossed fibres, drawn wrapped so the tile has no seams
    for (let i = 0; i < 26000; i++) {
      const x = Math.random() * s, y = Math.random() * s
      const a = Math.random() * Math.PI, l = 2 + Math.random() * 7
      const dx = Math.cos(a) * l, dy = Math.sin(a) * l
      const v = Math.random() < 0.5 ? 0 : 255
      g.strokeStyle = `rgba(${v},${v},${v},${0.05 + Math.random() * 0.13})`
      g.lineWidth = 0.6 + Math.random() * 0.8
      g.beginPath()
      for (const ox of x < 8 ? [0, s] : x > s - 8 ? [0, -s] : [0])
        for (const oy of y < 8 ? [0, s] : y > s - 8 ? [0, -s] : [0]) {
          g.moveTo(x + ox, y + oy)
          g.lineTo(x + ox + dx, y + oy + dy)
        }
      g.stroke()
    }
  })
}

export class Scene {
  constructor(el) {
    const renderer = (this.renderer = new THREE.WebGLRenderer({ canvas: el, antialias: true, powerPreference: 'high-performance' }))
    renderer.toneMapping = THREE.NeutralToneMapping
    renderer.localClippingEnabled = true // the cloth is cut along the folded corner
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.VSMShadowMap // blurred as a whole, so wide soft edges stay smooth
    this.maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy())
    this.scene = new THREE.Scene()
    this.scene.background = new THREE.Color('#063420')
    this.camera = new THREE.PerspectiveCamera(20, 1, 4, 120)
    this.camera.up.set(0, 0, -1) // looking straight down, the far side of the table is up
    this.lights()
    this.felt()
    this.marks()
  }

  lights() {
    // Softboxes above the table. Flat cards mirror the dark gaps between them;
    // a tilted or bent card sweeps their reflections across its varnish.
    const studio = new THREE.Scene()
    studio.background = new THREE.Color(0.1, 0.1, 0.1)
    const box = (x, y, z, w, h, power, color = 0xffffff) => {
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(w, h),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide }),
      )
      m.position.set(x, y, z)
      m.lookAt(0, 0, 0)
      studio.add(m)
    }
    box(-4.6, 7, -4, 1.2, 7, 6.5, 0xfff1dc)
    box(4.8, 7, -3, 0.9, 7, 8, 0xe4efff)
    box(0, 6, -7.5, 8, 0.8, 7, 0xffffff)
    box(0, 8, 3.2, 7, 1, 6, 0xfff6e8)
    const pmrem = new THREE.PMREMGenerator(this.renderer)
    this.scene.environment = pmrem.fromScene(studio, 0.015).texture
    this.scene.environmentIntensity = 0.62
    pmrem.dispose()

    const key = new THREE.SpotLight(0xfff4e4, 690, 0, 0.62, 1, 2)
    key.position.set(-5.5, 13, 3.4)
    key.target.position.set(0, 0, 0.6)
    key.castShadow = true
    key.shadow.mapSize.set(1024, 1024)
    key.shadow.camera.near = 6
    key.shadow.camera.far = 24
    key.shadow.bias = -0.0008
    key.shadow.normalBias = 0.03
    key.shadow.radius = 15
    key.shadow.blurSamples = 25
    key.shadow.intensity = 0.95
    this.scene.add(key, key.target)
    this.key = key
  }

  felt() {
    const fibre = new THREE.CanvasTexture(feltTexture())
    fibre.wrapS = fibre.wrapT = THREE.RepeatWrapping
    fibre.repeat.set(18, 18)
    fibre.anisotropy = this.maxAniso
    const material = new THREE.MeshStandardMaterial({
      color: 0x1c9058, map: fibre, bumpMap: fibre, bumpScale: 1.2, roughness: 1, envMapIntensity: 0.4,
    })
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(50, 50), material)
    mesh.rotation.x = -Math.PI / 2
    mesh.receiveShadow = true
    this.scene.add(mesh)
    this.corner = new Corner(material, this.maxAniso)
    this.scene.add(this.corner.group)
  }

  decal(draw, w, h, px = 220) {
    const map = new THREE.CanvasTexture(canvas(Math.round(w * px), Math.round(h * px), (g) => {
      g.scale(px, px)
      g.strokeStyle = g.fillStyle = CREAM
      g.lineCap = g.lineJoin = 'round'
      draw(g)
    }))
    map.colorSpace = THREE.SRGBColorSpace
    map.anisotropy = this.maxAniso
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshStandardMaterial({ map, transparent: true, roughness: 1, opacity: 0.5, envMapIntensity: 0.4, polygonOffset: true, polygonOffsetFactor: -2, depthWrite: false }),
    )
    mesh.rotation.x = -Math.PI / 2
    mesh.position.y = 0.001
    mesh.receiveShadow = true
    this.scene.add(mesh)
    return mesh
  }

  marks() {
    const outline = (g) => {
      g.lineWidth = 0.018
      g.beginPath()
      g.roundRect(0.03, 0.03, W - 0.06, H - 0.06, 0.07)
      g.stroke()
    }
    this.stockMark = this.decal(outline, W, H)
    this.foundationMarks = Array.from({ length: 4 }, () => this.decal(outline, W, H))
    this.columnMarks = Array.from({ length: 7 }, () => this.decal(outline, W, H))
    for (const m of this.columnMarks) m.material.opacity = 0.28
  }

  /** Phone faces are drawn at the size they are shown: sharper and far lighter than scaled pictures. */
  phoneTexture(c) {
    const g = c.getContext('2d'), w = c.width, h = c.height
    g.setTransform(1, 0, 0, 1, 0, 0)
    g.strokeStyle = 'rgba(110,88,60,.5)'
    g.lineWidth = w * 0.012
    g.beginPath()
    g.roundRect(0, 0, w, h, w * RADIUS)
    g.stroke()
    const t = new THREE.CanvasTexture(c)
    t.colorSpace = THREE.SRGBColorSpace
    t.generateMipmaps = false
    t.minFilter = THREE.LinearFilter
    this.renderer.initTexture(t)
    return t
  }

  cardTexture(image) {
    const c = canvas(image.width, image.height, (g, w, h) => {
      g.drawImage(image, 0, 0)
      // hairline so white cards stay separate when they overlap
      g.strokeStyle = 'rgba(110,88,60,.5)'
      g.lineWidth = w * 0.009
      g.beginPath()
      g.roundRect(1, 1, w - 2, h - 2, w * 0.053)
      g.stroke()
    })
    const t = new THREE.CanvasTexture(c)
    t.colorSpace = THREE.SRGBColorSpace
    t.anisotropy = this.maxAniso
    this.renderer.initTexture(t)
    return t
  }

  /** Pull the camera back until the given table area fits the window. */
  fit(width, height, bounds) {
    const { camera } = this
    this.key.shadow.blurSamples = 25
    camera.aspect = width / height
    camera.updateProjectionMatrix()
    const dir = new THREE.Vector3(0, 1, 0)
    const mx = 1 - 28 / width, top = 1 - 60 / height, bottom = -1 + 32 / height
    const corners = [[bounds.x0, bounds.z0], [bounds.x1, bounds.z0], [bounds.x0, bounds.z1], [bounds.x1, bounds.z1]]
    const p = new THREE.Vector3()
    let zc = (bounds.z0 + bounds.z1) / 2, lo = 6, hi = 90
    const extents = (d) => {
      let r = 0
      // re-centre vertically, then measure
      for (let i = 0; i < 6; i++) {
        camera.position.copy(dir).multiplyScalar(d).add(p.set(0, 0, zc))
        camera.lookAt(0, 0, zc)
        camera.updateMatrixWorld()
        const pts = corners.map(([x, z]) => new THREE.Vector3(x, 0, z).project(camera))
        const y1 = Math.max(...pts.map((q) => q.y)), y0 = Math.min(...pts.map((q) => q.y))
        r = Math.max(Math.max(...pts.map((q) => Math.abs(q.x))) / mx, (y1 - y0) / (top - bottom))
        // spare height goes mostly below the cards, near the thumb
        const spare = Math.max(0, top - bottom - (y1 - y0))
        const off = y1 - (top - spare * 0.2)
        zc -= off * d * Math.tan((camera.fov * Math.PI) / 360) * 0.9
      }
      return r
    }
    for (let i = 0; i < 22; i++) {
      const mid = (lo + hi) / 2
      if (extents(mid) > 1) lo = mid
      else hi = mid
    }
    extents(hi)
    // keep the lamp over the middle of what is visible
    const tall = Math.max(0, 1 - camera.aspect)
    this.key.target.position.z = zc * (tall ? 0.8 : 0.3)
    this.key.angle = 0.62 + tall * 0.35
    return hi
  }

  /** On a phone the width decides everything: the cards fill it and hang from the top. */
  fitPhone({ width, height, top }) {
    const { camera } = this, unit = cardWidth(width) // pixels per card width
    camera.aspect = width / height
    camera.updateProjectionMatrix()
    const far = height / (2 * unit * Math.tan((camera.fov * Math.PI) / 360))
    const z = (height / 2 - top - TOP) / unit - H / 2
    camera.position.set(0, far, z)
    camera.lookAt(0, 0, z)
    camera.updateMatrixWorld()
    this.key.target.position.z = z * 0.8
    this.key.angle = 0.62 + (1 - camera.aspect) * 0.35
    this.key.shadow.blurSamples = 11 // looks the same as 25 at this size
  }

  arrange(colX, columnsZ) {
    this.stockMark.position.x = colX(0)
    this.foundationMarks.forEach((m, i) => (m.position.x = colX(3 + i)))
    this.columnMarks.forEach((m, i) => { m.position.x = colX(i); m.position.z = columnsZ })
  }

  resize(width, height, sharpest = 2) {
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, sharpest))
    this.renderer.setSize(width, height, false)
  }

  render() {
    this.renderer.render(this.scene, this.camera)
  }
}
