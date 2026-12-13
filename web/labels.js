import { CanvasTexture, Sprite, SpriteMaterial, SRGBColorSpace } from 'three/webgpu'
import { vec } from './engine.js'

// Score labels live on the video surface. Editing handles stay in the DOM overlay.
export function labelSprite(text, dark) {
  const bitmap = document.createElement('canvas')
  const context = bitmap.getContext('2d')
  const font = '500 22px -apple-system, BlinkMacSystemFont, sans-serif'
  context.font = font
  const label = text.toUpperCase()
  bitmap.width = Math.min(4096, Math.ceil(context.measureText(label).width) + 8)
  bitmap.height = 36
  context.font = font
  context.fillStyle = dark ? '#e9e8e5' : '#333'
  context.fillText(label, 4, 26)
  const map = new CanvasTexture(bitmap)
  map.colorSpace = SRGBColorSpace
  const sprite = new Sprite(
    new SpriteMaterial({ map, depthTest: false, depthWrite: false, transparent: true }),
  )
  sprite.renderOrder = 20
  sprite.center.set(-20 / bitmap.width, -14 / bitmap.height)
  return sprite
}
export function placeLabels(labels, heads, settings, unit) {
  for (const [o, sprite] of labels) {
    sprite.visible = settings.labels
    if (!sprite.visible) continue
    const img = sprite.material.map.image
    const scale = 2 * unit * (sprite.parent.scale.x || 1)
    sprite.scale.set(img.width / scale, img.height / scale, 1)
    sprite.position.copy(heads.get(o)?.position ?? vec(o.pos))
  }
}
