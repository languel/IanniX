import { defaultColors } from './resources.js'
import { objectSize, readerSize, triggerMetrics } from './marks.js'
import { labelSprite, placeLabels } from './labels.js'
import { strokes, tint, cursorStrokes } from './strokes.js'
import { rgba, hex } from './colors.js'
import * as T from 'three/webgpu'
import { position, vec } from './engine.js'
const images = import.meta.glob('../Examples/*.{png,jpg}', {
  query: '?url',
  import: 'default',
  eager: true,
})
const rad = Math.PI / 180
function makeLines(scene, points, colors, opacity = 1, channels = 3) {
  const g = new T.BufferGeometry().setFromPoints(points)
  g.setAttribute('color', new T.Float32BufferAttribute(colors, channels))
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
  const assets = new Map()
  const labels = new Map()
  const settings = { dark: false, grid: true, labels: true, autosize: 0 }
  let score, w, h, unit, curveBuffer, cursorBuffer, selected, video
  const layers = new Map()
  function layer(o) {
    if (!o.group) return root
    if (!layers.has(o.group)) {
      const group = new T.Group()
      layers.set(o.group, group)
      root.add(group)
    }
    return layers.get(o.group)
  }
  const markers = new Map(),
    heads = new Map()
  let referenceWidth, originX
  function resize() {
    w = canvas.clientWidth
    h = canvas.clientHeight
    if (!w || !h) return
    renderer.setSize(w, h, false)
    referenceWidth ||= w
    originX ??= w / 2
  }
  function transform() {
    const { zoom, center, rotate } = score.view
    unit = (referenceWidth * 10) / (1.3 * Math.max(1, zoom))
    camera.left = -originX / unit
    camera.right = (w - originX) / unit
    camera.top = h / (2 * unit)
    camera.bottom = -camera.top
    camera.updateProjectionMatrix()
    root.rotation.set(rotate[1] * rad, rotate[0] * rad, rotate[2] * rad, 'XYZ')
    root.position.copy(vec(center).negate().applyEuler(root.rotation))
    for (const [name, group] of layers) {
      const params = score.groups.get(name)
      if (!params) continue
      const [yaw, pitch, roll] = params.rotate ?? [0, 0, 0]
      group.rotation.x += (pitch * rad - group.rotation.x) / 6
      group.rotation.y += (yaw * rad - group.rotation.y) / 6
      group.rotation.z += (roll * rad - group.rotation.z) / 6
      group.position.lerp(vec(params.center ?? [0, 0, 0]), 1 / 3)
      group.scale.setScalar(group.scale.x + ((params.zoom ?? 1) - group.scale.x) / 3)
    }
    root.updateMatrixWorld(true)
    // Keep viewport mapping in score coordinates as the user pans and zooms.
    for (const cursor of score.cursors) {
      if (cursor.boundssourcemode?.[0] !== 2) continue
      const bounds = (cursor.bounds ??= [])
      bounds[0] = center[0] + camera.left
      bounds[1] = center[0] + camera.right
      bounds[2] = center[1] + camera.bottom
      bounds[3] = center[1] + camera.top
    }
  }
  function textureUrl(name) {
    return assets.get(name) ?? images['../Examples/' + name]
  }
  function build(data, id, newView = false) {
    // A new view starts at the native score scale. Resizing only changes the visible extent.
    if (!score || newView) {
      referenceWidth = canvas.clientWidth || w
      originX = referenceWidth / 2
    }
    score = data
    selected = id
    transform()
    root.traverse((o) => {
      if (o.material?.map && !o.material.map.isVideoTexture) o.material.map.dispose()
      o.material?.dispose()
      if (!o.isSprite) o.geometry?.dispose()
    })
    root.clear()
    layers.clear()
    markers.clear()
    labels.clear()
    heads.clear()
    const dark = settings.dark
    const theme = dark ? 'darktheme_' : 'lighttheme_'
    const resource = (key) => score.colors.get(key) ?? defaultColors.get(key)
    scene.background = tint(resource(theme + 'background'))
    if (settings.grid) {
      for (const axis of [false, true]) {
        const points = [],
          colors = []
        const shade = resource(theme + (axis ? 'axis' : 'grid'))
        const color = tint(shade).toArray()
        for (let i = -200; i <= 200; i++) {
          if ((i === 0) !== axis) continue
          points.push(
            new T.Vector3(i, -200, 0),
            new T.Vector3(i, 200, 0),
            new T.Vector3(-200, i, 0),
            new T.Vector3(200, i, 0),
          )
          for (let j = 0; j < 4; j++) colors.push(...color)
        }
        makeLines(root, points, colors, (shade[3] ?? 255) / 255)
      }
    }
    if (score.background) {
      const [left, top, right, bottom] = score.background.box
      const url = textureUrl(score.background.file)
      if (url) {
        const map = new T.TextureLoader().load(url)
        map.colorSpace = T.SRGBColorSpace
        const plane = new T.Mesh(
          new T.PlaneGeometry(right - left, top - bottom),
          new T.MeshBasicMaterial({ map, transparent: true, side: T.DoubleSide, depthWrite: false }),
        )
        plane.position.set((left + right) / 2, (top + bottom) / 2, -0.01)
        const backgroundTint = resource('background_texture_tint')
        plane.material.color.copy(tint(backgroundTint))
        plane.material.opacity = (backgroundTint[3] ?? 255) / 255
        plane.material.transparent = plane.material.opacity < 1
        plane.material.alphaTest = 0.01
        plane.renderOrder = -2
        root.add(plane)
      }
    }
    curveBuffer = strokes(layer, score, id, dark)
    for (const t of score.triggers) {
      const shade = rgba(t, score.colors, dark, id.has(t.id)),
        color = tint(shade),
        opacity = shade[3] / 255
      const group = new T.Group()
      const name = t.active ? (t.texture ?? 'trigger_active') : (t.inactiveTexture ?? 'trigger_inactive')
      const texture = score.textures.get(name)
      const url = texture && textureUrl(texture.file)
      if (url) {
        const map = new T.TextureLoader().load(url)
        map.colorSpace = T.SRGBColorSpace
        const [left, top, right, bottom] = texture.box
        const plane = new T.Mesh(
          new T.PlaneGeometry(right - left, top - bottom),
          new T.MeshBasicMaterial({ map, side: T.DoubleSide, transparent: true }),
        )
        plane.position.set((left + right) / 2, (top + bottom) / 2, 0)
        group.userData.texture = map
        group.add(plane)
      } else if (video && name === 'syphon') {
        group.userData.live = true
        group.add(
          new T.Mesh(
            new T.PlaneGeometry(2, 2),
            new T.MeshBasicMaterial({ map: video, side: T.DoubleSide }),
          ),
        )
      } else {
        const material = new T.MeshBasicMaterial({
          color,
          side: T.DoubleSide,
          transparent: true,
          opacity,
          depthWrite: false,
        })
        const dot = new T.Mesh(new T.CircleGeometry(1, 64), material)
        const ring = new T.Mesh(new T.RingGeometry(1, 1.2, 64), material)
        group.add(dot, ring)
        group.userData = { dot, ring, base: color.clone(), material }
      }
      group.position.copy(vec(t.pos))
      markers.set(t, group)
      layer(t).add(group)
    }

    for (const c of score.cursors) {
      const shade = rgba(c, score.colors, dark, id.has(c.id)),
        color = tint(shade),
        opacity = shade[3] / 255
      const geo = new T.BufferGeometry()
      geo.setAttribute('position', new T.Float32BufferAttribute([0, -1, 0, 1, 0, 0, 0, 1, 0], 3))
      const mesh = new T.Mesh(
        geo,
        new T.MeshBasicMaterial({ color, opacity, transparent: true, side: T.DoubleSide }),
      )
      const slot = c.active ? (c.texture ?? 'cursor_active') : (c.inactiveTexture ?? 'cursor_inactive')
      const texture = score.textures.get(slot)
      const url = texture?.file && textureUrl(texture.file)
      const map = url ? new T.TextureLoader().load(url) : slot === 'syphon' ? video : null
      if (map) {
        const [left, top, right, bottom] = texture?.box ?? [-1, 1, 1, -1]
        map.colorSpace = T.SRGBColorSpace
        mesh.geometry.dispose()
        mesh.geometry = new T.PlaneGeometry(right - left, top - bottom)
        mesh.geometry.translate((left + right) / 2, (top + bottom) / 2, 0)
        mesh.material.map = map
        mesh.material.color.set(0xffffff)
        mesh.material.opacity = 1
      }
      heads.set(c, mesh)
      layer(c).add(mesh)
      if (c.depth && c.width) {
        const face = new T.Mesh(
          new T.PlaneGeometry(1, 1),
          new T.MeshBasicMaterial({
            color,
            side: T.DoubleSide,
            transparent: true,
            opacity: opacity / 5,
            depthWrite: false,
          }),
        )
        layer(c).add(face)
        mesh.userData.face = face
      }
    }
    if (score.hasLabels)
      for (const o of score.objects.values()) {
        if (!o.label) continue
        const sprite = labelSprite(o.label, dark)
        labels.set(o, sprite)
        layer(o).add(sprite)
      }
    cursorBuffer = cursorStrokes(root, score.cursors, (c) => rgba(c, score.colors, dark, id.has(c.id)))
  }
  function updateGeometry() {
    if (curveBuffer && !curveBuffer()) return build(score, selected)
    for (const [t, marker] of markers) marker.position.copy(vec(t.pos))
  }
  function draw(time) {
    // setSize clears the drawing buffer. Resize before drawing, never after it in ResizeObserver.
    if (canvas.clientWidth !== w || canvas.clientHeight !== h) resize()
    if (!score || !w || !h) return
    transform()
    for (const [t, marker] of markers) {
      const scale = objectSize(score.view.zoom, settings.autosize) * t.size
      marker.visible = scale > 0
      if (!marker.visible) continue
      marker.scale.setScalar(scale)
      const { ring, material, base, texture, live } = marker.userData
      if (ring) {
        const { dot, ring: radius, stroke } = triggerMetrics(t.size, score.view.zoom, settings.autosize)
        const half = stroke / (2 * unit * Math.abs(marker.parent.scale.x || 1))
        if (half !== marker.userData.half || radius !== marker.userData.radius) {
          marker.userData.dot.scale.setScalar(dot / scale)
          const attribute = ring.geometry.attributes.position
          for (let i = 0; i < attribute.count; i++) {
            const angle = ((i % 65) * Math.PI) / 32
            const r = Math.max(0, radius + (i < 65 ? -half : half)) / scale
            attribute.setXYZ(i, r * Math.cos(angle), r * Math.sin(angle), 0)
          }
          attribute.needsUpdate = true
          ring.frustumCulled = false
          marker.userData.half = half
          marker.userData.radius = radius
        }
        const cursor = t.flash > performance.now() && score.objects.get(t.flashCursor)
        material.color.copy(
          cursor && !selected.has(t.id) ? tint(rgba(cursor, score.colors, settings.dark)) : base,
        )
      }
      if (texture?.image?.height) marker.scale.x *= texture.image.width / texture.image.height
      if (live && video?.image.videoHeight)
        marker.scale.x *= video.image.videoWidth / video.image.videoHeight
      marker.quaternion.copy(root.quaternion).invert()
    }
    const basis = new T.Matrix4()
    for (const [c, mesh] of heads) {
      const {
        point,
        normal,
        reverse,
        stopped,
        binormal = new T.Vector3(0, 0, 1),
        tangent = new T.Vector3(1, 0, 0),
      } = position(c, time)
      mesh.position.copy(point)
      mesh.visible = c.width > 0 && (c.active ? !stopped : !!mesh.material.map)
      mesh.quaternion.setFromRotationMatrix(basis.makeBasis(tangent, normal, binormal))
      const reader = readerSize(c.width, score.view.zoom, settings.autosize)
      mesh.scale.set(reverse ? -reader : reader, reader, reader)
      const face = mesh.userData.face
      if (face) {
        face.position.copy(point)
        face.quaternion.setFromRotationMatrix(basis.makeBasis(normal, binormal, tangent))
        face.scale.set(c.width, c.depth, 1)
      }
      const a = point.clone().addScaledVector(normal, c.width / 2)
      const b = point.clone().addScaledVector(normal, -c.width / 2)
      const corners = [a.clone(), b.clone(), b, a]
      corners.forEach((p, j) => {
        p.addScaledVector(binormal, ((j < 2 ? 1 : -1) * c.depth) / 2)
        if (mesh.parent !== root) p.applyMatrix4(mesh.parent.matrix)
      })
      cursorBuffer.set(c, corners)
    }
    cursorBuffer.update()
    placeLabels(labels, heads, settings, unit)
    renderer.render(scene, camera)
  }
  function mouse(x, y) {
    const box = canvas.getBoundingClientRect()
    return root.worldToLocal(
      new T.Vector3((x - box.left - originX) / unit, (box.top + h / 2 - y) / unit, 0),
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
  resize()
  return {
    build,
    updateGeometry,
    topView() {
      originX = w / 2
      score.view.rotate = [0, 0, 0]
      score.view.center = [0, 0, 0]
    },
    fit(time, selection) {
      const bounds = new T.Box3()
      for (const o of score.objects.values()) {
        if (selection.size && !selection.has(o.id)) continue
        const matrix = layer(o).matrixWorld
        const points = o.path ?? [o.type === 'cursor' ? position(o, time).point : vec(o.pos)]
        for (const p of points) bounds.expandByPoint(p.clone().applyMatrix4(matrix))
      }
      if (bounds.isEmpty()) return
      originX = w / 2
      score.view.center = root.worldToLocal(bounds.getCenter(new T.Vector3())).toArray()
      const extent = bounds.getSize(new T.Vector3())
      const span = Math.max(extent.x, (extent.y * w) / h)
      if (span > 0)
        score.view.zoom = Math.min(2500, Math.max(2, (span * referenceWidth * 10) / (w * 1.3 * 0.84)))
      transform()
    },
    snapshot(time, scale) {
      if (
        !Number.isFinite(scale) ||
        scale < 0.1 ||
        scale > 8 ||
        Math.max(w, h) * scale > 8192 ||
        w * h * scale * scale > 32000000
      )
        throw Error('Choose a scale between 0.1 and 8, up to 8192 pixels per side and 32 megapixels.')
      const ratio = renderer.getPixelRatio(),
        selectionBeforeCapture = selected
      try {
        renderer.setPixelRatio(scale)
        resize()
        build(score, new Set())
        draw(time)
        return new Promise((resolve, reject) =>
          canvas.toBlob(
            (blob) => (blob ? resolve(blob) : reject(Error('Snapshot failed'))),
            'image/png',
          ),
        )
      } finally {
        renderer.setPixelRatio(ratio)
        resize()
        build(score, selectionBeforeCapture)
        draw(time)
      }
    },
    textureUrl,
    images(files = []) {
      for (const url of assets.values()) URL.revokeObjectURL(url)
      assets.clear()
      for (const file of files) this.addImage(file)
    },
    addImage(file) {
      if (assets.has(file.name)) URL.revokeObjectURL(assets.get(file.name))
      assets.set(file.name, URL.createObjectURL(file))
    },
    color: (o) => hex(rgba(o, score.colors, settings.dark)).slice(1),
    get unit() {
      return unit
    },
    screen(p, o) {
      const q = p.clone().applyMatrix4((o ? layer(o) : root).matrixWorld)
      return [originX + q.x * unit, h / 2 - q.y * unit]
    },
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
