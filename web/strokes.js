import { Line2NodeMaterial, Color, SRGBColorSpace } from 'three/webgpu'
import { LineSegments2 } from 'three/addons/lines/webgpu/LineSegments2.js'
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js'
import { rgba } from './colors.js'

export function tint([r, g, b]) {
  return new Color().setRGB(r / 255, g / 255, b / 255, SRGBColorSpace)
}

// Batch paths sharing a width and alpha, retaining the segment ranges for live edits.
export function strokes(root, score, selection, dark) {
  const batches = new Map()
  for (const o of score.curves) {
    const shade = rgba(o, score.colors, dark, selection.has(o.id))
    const width = Math.min(128, Math.max(0, o.size))
    if (!width || !shade[3] || o.path.length < 2) continue
    const key = width + '-' + shade[3] + '-' + (o.group || '')
    if (!batches.has(key)) batches.set(key, { width, opacity: shade[3] / 255, paths: [], count: 0 })
    const batch = batches.get(key)
    batch.paths.push({ o, color: tint(shade), length: o.path.length })
    batch.count += o.path.length - 1
  }
  function fill(batch) {
    let i = 0
    for (const { o, length } of batch.paths) {
      if (o.path.length !== length) return false
      for (let j = 1; j < length; j++) {
        o.path[j - 1].toArray(batch.positions, i)
        o.path[j].toArray(batch.positions, i + 3)
        i += 6
      }
    }
    return true
  }
  for (const batch of batches.values()) {
    const { count, width, opacity } = batch
    const colors = new Float32Array(count * 6)
    batch.positions = new Float32Array(count * 6)
    fill(batch)
    let i = 0
    for (const { length, color } of batch.paths) {
      for (let j = 0; j < 2 * (length - 1); j++, i += 3) color.toArray(colors, i)
    }
    const geometry = new LineSegmentsGeometry()
    geometry.setPositions(batch.positions).setColors(colors)
    const material = new Line2NodeMaterial({
      linewidth: width,
      vertexColors: true,
      transparent: opacity < 1,
      opacity,
      depthWrite: false,
    })
    const line = new LineSegments2(geometry, material)
    line.frustumCulled = false
    batch.buffer = geometry.attributes.instanceStart.data
    root(batch.paths[0].o).add(line)
  }
  return () => {
    for (const batch of batches.values()) {
      if (!fill(batch)) return false
      batch.buffer.needsUpdate = true
    }
    return true
  }
}

// Native cursor Width and Depth describe a plane in the score. Size is
// instead the screen-space stroke weight of its outline.
export function cursorStrokes(root, cursors, shade) {
  const groups = new Map()
  for (const c of cursors) {
    const color = shade(c)
    if (!(c.size > 0) || !color[3]) continue
    const key = [c.size, color[3]].join('/')
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push({ c, color: tint(color), opacity: color[3] / 255 })
  }
  const locations = new Map(),
    buffers = []
  for (const entries of groups.values()) {
    const positions = new Float32Array(entries.length * 24),
      colors = new Float32Array(positions.length)
    entries.forEach(({ c, color }, i) => {
      locations.set(c, { positions, offset: i * 24 })
      for (let j = 0; j < 8; j++) color.toArray(colors, i * 24 + j * 3)
    })
    const geometry = new LineSegmentsGeometry()
    geometry.setPositions(positions).setColors(colors)
    const { c, opacity } = entries[0]
    const material = new Line2NodeMaterial({
      linewidth: Math.min(128, c.size),
      vertexColors: true,
      transparent: opacity < 1,
      opacity,
      depthWrite: false,
    })
    const line = new LineSegments2(geometry, material)
    line.frustumCulled = false
    line.renderOrder = 2
    root.add(line)
    buffers.push(geometry.attributes.instanceStart.data)
  }
  return {
    set(c, corners) {
      const location = locations.get(c)
      if (!location) return
      const { positions, offset } = location
      for (let i = 0; i < 4; i++) {
        corners[i].toArray(positions, offset + i * 6)
        corners[(i + 1) % 4].toArray(positions, offset + i * 6 + 3)
      }
    },
    update() {
      for (const buffer of buffers) buffer.needsUpdate = true
    },
  }
}
