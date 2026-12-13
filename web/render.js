import * as T from 'three/webgpu'
import { position, vec } from './engine.js'
const images = import.meta.glob('../Examples/*.{png,jpg}', {
  query: '?url',
  import: 'default',
  eager: true,
})
const rad = Math.PI / 180
function shade(o, dark, selected) {
  if (selected) return new T.Color(0xff3366)
  const rgba = (!o.active && o.inactive) || o.color
  if (rgba) return new T.Color().setRGB(...rgba.slice(0, 3).map((x) => x / 255), T.SRGBColorSpace)
  if (o.hue) {
    const [h, s, v] = o.hue
    const light = (v / 255) * (1 - s / 510)
    return new T.Color().setHSL(
      h / 360,
      light === 1 || light === 0 ? 0 : (v / 255 - light) / Math.min(light, 1 - light),
      light,
      T.SRGBColorSpace,
    )
  }
  return new T.Color({ cursor: 0xff501e, trigger: 0x00b9ff, curve: dark ? 0xffffff : 0x000000 }[o.type])
}
function makeLines(scene, points, colors, opacity = 1) {
  const g = new T.BufferGeometry().setFromPoints(points)
  g.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  const lines = new T.LineSegments(
    g,
    new T.LineBasicMaterial({ vertexColors: true, transparent: true, opacity, depthWrite: false }),
  )
  lines.frustumCulled = false
  scene.add(lines)
  return g.attributes.position
}
export async function createRenderer(canvas) {
  const renderer = new T.WebGPURenderer({
    canvas,
    antialias: true,
    forceWebGL: location.search.includes('webgl'),
  })
  await renderer.init()
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
  const camera = new T.OrthographicCamera(-5, 5, 5, -5, 0.1, 2000)
  camera.position.z = 1000
  const scene = new T.Scene(),
    root = new T.Group()
  scene.add(root)
  const settings = { dark: false, grid: true, labels: true }
  let score, w, h, unit, curveBuffer, cursorBuffer, selected, video
  const markers = new Map(),
    heads = new Map()
  function resize() {
    w = canvas.clientWidth
    h = canvas.clientHeight
    if (!w || !h) return
    renderer.setSize(w, h, false)
    if (score) transform()
  }
  function transform() {
    const { zoom, center, rotate } = score.view
    unit = (w * 10) / zoom
    camera.left = -w / (2 * unit)
    camera.right = -camera.left
    camera.top = h / (2 * unit)
    camera.bottom = -camera.top
    camera.updateProjectionMatrix()
    root.rotation.set(rotate[1] * rad, rotate[0] * rad, rotate[2] * rad, 'XYZ')
    root.position.copy(vec(center).negate().applyEuler(root.rotation))
    root.updateMatrixWorld(true)
  }
  function build(data, id) {
    score = data
    selected = id
    transform()
    root.traverse((o) => {
      if (o.material?.map && !o.material.map.isVideoTexture) o.material.map.dispose()
      o.material?.dispose()
      o.geometry?.dispose()
    })
    root.clear()
    markers.clear()
    heads.clear()
    const dark = settings.dark
    scene.background = new T.Color(dark ? 0x1b1b1b : 0xebebe9)
    if (settings.grid) {
      const p = [],
        colors = []
      const color = new T.Color(dark ? 0xffffff : 0)
      for (let i = -200; i <= 200; i++) {
        p.push(
          new T.Vector3(i, -200, 0),
          new T.Vector3(i, 200, 0),
          new T.Vector3(-200, i, 0),
          new T.Vector3(200, i, 0),
        )
        for (let j = 0; j < 4; j++) colors.push(...color.toArray())
      }
      makeLines(root, p, colors, dark ? 0.085 : 0.085)
    }
    if (score.background) {
      const [left, top, right, bottom] = score.background.box
      const url = images['../Examples/' + score.background.file]
      if (url) {
        const map = new T.TextureLoader().load(url)
        map.colorSpace = T.SRGBColorSpace
        const plane = new T.Mesh(
          new T.PlaneGeometry(right - left, top - bottom),
          new T.MeshBasicMaterial({ map, transparent: true, side: T.DoubleSide }),
        )
        plane.position.set((left + right) / 2, (top + bottom) / 2, -0.01)
        plane.renderOrder = -2
        root.add(plane)
      }
    }
    const p = [],
      colors = []
    for (const o of score.curves) {
      const color = shade(o, dark, id === o.id).toArray()
      for (let j = 1; j < o.path.length; j++) {
        p.push(o.path[j - 1], o.path[j])
        colors.push(...color, ...color)
      }
    }
    curveBuffer = p.length ? makeLines(root, p, colors, 0.82) : null
    for (const t of score.triggers) {
      const color = shade(t, dark, id === t.id)
      const group = new T.Group()
      if (video && t.texture === 'syphon') {
        group.add(
          new T.Mesh(
            new T.PlaneGeometry((2 * video.image.videoWidth) / video.image.videoHeight, 2),
            new T.MeshBasicMaterial({ map: video, side: T.DoubleSide }),
          ),
        )
      } else {
        for (const [a, b] of [
          [0, 0.42],
          [0.91, 1.12],
        ])
          group.add(
            new T.Mesh(
              new T.RingGeometry(a, b, 32),
              new T.MeshBasicMaterial({
                color,
                side: T.DoubleSide,
                transparent: true,
                opacity: t.active ? 1 : 0.3,
              }),
            ),
          )
      }
      group.position.copy(vec(t.pos))
      markers.set(t, group)
      root.add(group)
    }
    const segments = [],
      tints = []
    for (const c of score.cursors) {
      const color = shade(c, dark, id === c.id)
      const geo = new T.BufferGeometry()
      geo.setAttribute('position', new T.Float32BufferAttribute([0, -1, 0, 1, 0, 0, 0, 1, 0], 3))
      const mesh = new T.Mesh(geo, new T.MeshBasicMaterial({ color, side: T.DoubleSide }))
      heads.set(c, mesh)
      root.add(mesh)
      for (let i = 0; i < 8; i++) {
        segments.push(new T.Vector3())
        tints.push(...color.toArray())
      }
    }
    cursorBuffer = segments.length ? makeLines(root, segments, tints) : null
  }
  function updateGeometry() {
    let i = 0
    for (const o of score.curves) {
      for (let j = 1; j < o.path.length; j++)
        for (let k = j - 1; k <= j; k++) {
          const p = o.path[k]
          curveBuffer.setXYZ(i++, p.x, p.y, p.z)
        }
    }
    if (curveBuffer) curveBuffer.needsUpdate = true
    for (const [t, marker] of markers) marker.position.copy(vec(t.pos))
  }
  function draw(time) {
    if (!score || !w || !h) return
    transform()
    for (const [t, marker] of markers) {
      marker.scale.setScalar((t.size * (t.flash > time ? 12 : 8)) / unit)
      marker.quaternion.copy(root.quaternion).invert()
    }
    let i = 0
    for (const [c, mesh] of heads) {
      const { point, normal, reverse } = position(c, time)
      mesh.position.copy(point)
      mesh.rotation.z = Math.atan2(-normal.x, normal.y) + (reverse ? Math.PI : 0)
      mesh.scale.setScalar((7 * c.size) / unit)
      const a = point.clone().addScaledVector(normal, c.width / 2)
      const b = point.clone().addScaledVector(normal, -c.width / 2)
      const corners = [a.clone(), b.clone(), b, a]
      corners.forEach((p, j) => (p.z += ((j < 2 ? 1 : -1) * c.depth) / 2))
      for (const j of [0, 1, 1, 2, 2, 3, 3, 0]) {
        const p = corners[j]
        cursorBuffer.setXYZ(i++, p.x, p.y, p.z)
      }
    }
    if (cursorBuffer) cursorBuffer.needsUpdate = true
    renderer.render(scene, camera)
  }
  function mouse(x, y) {
    const box = canvas.getBoundingClientRect()
    return root.worldToLocal(
      new T.Vector3((x - box.left - w / 2) / unit, (box.top + h / 2 - y) / unit, 0),
    )
  }
  function pick(p, time, allowed) {
    let best = 10 / unit,
      found
    function check(o, d) {
      if (allowed[o.type] && d <= best) {
        best = d
        found = o
      }
    }
    const line = new T.Line3(),
      nearest = new T.Vector3()
    for (const o of score.curves)
      for (let i = 1; i < o.path.length; i++) {
        line.set(o.path[i - 1], o.path[i]).closestPointToPointParameter(p, true)
        line.closestPointToPoint(p, true, nearest)
        check(o, Math.hypot(p.x - nearest.x, p.y - nearest.y))
      }
    for (const [c] of heads) {
      const { point, normal } = position(c, time)
      line
        .set(
          point.clone().addScaledVector(normal, -c.width / 2),
          point.clone().addScaledVector(normal, c.width / 2),
        )
        .closestPointToPoint(p, true, nearest)
      check(c, Math.hypot(p.x - nearest.x, p.y - nearest.y))
    }
    for (const t of score.triggers) check(t, Math.hypot(p.x - t.pos[0], p.y - t.pos[1]))
    return found
  }
  new ResizeObserver(resize).observe(canvas)
  resize()
  return {
    build,
    updateGeometry,
    draw,
    mouse,
    pick,
    settings,
    backend: renderer.backend.isWebGPUBackend ? 'WebGPU' : 'WebGL 2',
    setInput(el) {
      video?.dispose()
      video = el ? new T.VideoTexture(el) : null
      if (video) video.colorSpace = T.SRGBColorSpace
      build(score, selected)
    },
  }
}
