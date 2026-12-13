// UiRender::getAutoScale. The fixed-size slider blends score units with
// zoom compensation. A trigger's Size scales its radii, never its stroke.
export function objectSize(zoom, autosize = 0) {
  return 0.15 * (1 + ((Math.max(0.01, zoom / 100) - 1) * autosize) / 100)
}
export function triggerMetrics(size, zoom, autosize = 0) {
  const radius = Math.max(0, size) * objectSize(zoom, autosize)
  return { dot: 0.5 * radius, ring: 1.2 * radius, stroke: 1.5 }
}
export function readerSize(width, zoom, autosize = 0) {
  return objectSize(zoom, autosize) * 0.5 * Math.min(1, Math.max(0, width))
}
